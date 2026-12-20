
import pool from "../config/db.js";

async function notifyUser(client, userId, title, message, type) {
    await client.query(
        `INSERT INTO notifications (user_id,title,message,notification_type)
         VALUES ($1,$2,$3,$4)`,
        [userId, title, message, type]
    );
}

// ==========================================
// 1. STUDENT REQUESTS TO BORROW A BOOK
// ==========================================

export async function requestLoan(req, res) {
    const { bookId } = req.body;
    const userId = req.user.id;

    if (!bookId || !/^[1-9]\d*$/.test(String(bookId))) {
        return res.status(400).json({
            success: false,
            message: "A valid book ID is required."
        });
    }

    let client;
    let transactionStarted = false;

    try {
        client = await pool.connect();

        await client.query("BEGIN");
        transactionStarted = true;

        // Lock the student's row to prevent duplicate
        // simultaneous requests from the same student.
        const userResult = await client.query(
            `SELECT id
             FROM users
             WHERE id = $1 AND role = 'student' AND is_verified = TRUE AND is_active = TRUE
             FOR UPDATE`,
            [userId]
        );

        if (userResult.rows.length === 0) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            return res.status(403).json({
                success: false,
                message: "Your account is not active."
            });
        }

        // Check whether the book exists and is approved.
        const bookResult = await client.query(
            `SELECT id, title, book_type
             FROM books
             WHERE id = $1
             AND approval_status = 'approved'
             FOR SHARE`,
            [bookId]
        );

        if (bookResult.rows.length === 0) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            return res.status(404).json({
                success: false,
                message: "Book not found or not approved."
            });
        }

        const book = bookResult.rows[0];

        // Physical copies are required by the current loans table.
        if (!["physical", "both"].includes(book.book_type)) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            return res.status(400).json({
                success: false,
                message: "This book does not have borrowable physical copies."
            });
        }

        // Prevent the same student from requesting or borrowing
        // the same book more than once at the same time.
        const existingLoan = await client.query(
            `SELECT l.id
             FROM loans l
             JOIN book_copies bc ON bc.id = l.copy_id
             WHERE l.user_id = $1
             AND bc.book_id = $2
             AND l.status IN (
                 'requested',
                 'approved',
                 'issued',
                 'overdue'
             )
             LIMIT 1`,
            [userId, bookId]
        );

        if (existingLoan.rows.length > 0) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            return res.status(409).json({
                success: false,
                message: "You already have an active request or loan for this book."
            });
        }

        // Find one available physical copy.
        // Row locking prevents two students from getting the same copy.
        const copyResult = await client.query(
            `SELECT bc.id, bc.branch_id
             FROM book_copies bc
             JOIN branches br ON br.id = bc.branch_id
             WHERE bc.book_id = $1
             AND bc.status = 'available'
             AND br.is_active = TRUE
             ORDER BY bc.branch_id, bc.id
             LIMIT 1
             FOR UPDATE OF bc SKIP LOCKED`,
            [bookId]
        );

        if (copyResult.rows.length === 0) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            return res.status(409).json({
                success: false,
                message: "No physical copies are currently available."
            });
        }

        const copy = copyResult.rows[0];

        // Temporarily reserve this copy until librarian action.
        await client.query(
            `UPDATE book_copies
             SET status = 'reserved'
             WHERE id = $1`,
            [copy.id]
        );

        // Save the borrowing request.
        const loanResult = await client.query(
            `INSERT INTO loans (user_id, copy_id, status)
             VALUES ($1, $2, 'requested')
             RETURNING id, request_date, status`,
            [userId, copy.id]
        );

        const loan = loanResult.rows[0];

        await client.query(
            `INSERT INTO notifications (user_id,title,message,notification_type)
             SELECT id,'New borrowing request',$2,'request'
             FROM users WHERE branch_id=$1 AND role IN ('librarian','admin','super_admin')
               AND is_active=TRUE AND is_verified=TRUE`,
            [copy.branch_id, `A student requested “${book.title}”.`]
        );

        await client.query("COMMIT");
        transactionStarted = false;

        return res.status(201).json({
            success: true,
            message: "Your borrowing request has been submitted!",
            loan: {
                id: loan.id,
                bookId: book.id,
                bookTitle: book.title,
                copyId: copy.id,
                branchId: copy.branch_id,
                status: loan.status,
                requestDate: loan.request_date
            }
        });

    } catch (error) {
        if (transactionStarted && client) {
            await client.query("ROLLBACK").catch(() => {});
        }

        console.error("Borrow request error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to submit your borrowing request."
        });

    } finally {
        client?.release();
    }
}


// ==========================================
// 2. GET THE LOGGED-IN STUDENT'S LOANS
// ==========================================

export async function getMyLoans(req, res) {
    try {
        const result = await pool.query(
            `SELECT
                l.id,
                l.request_date,
                l.issue_date,
                l.due_date,
                l.return_date,
                CASE WHEN l.status = 'issued' AND l.due_date IS NOT NULL
                          AND (NOW() AT TIME ZONE 'Asia/Kolkata')::date > (l.due_date AT TIME ZONE 'Asia/Kolkata')::date
                     THEN 'overdue' ELSE l.status END AS status,
                b.id AS book_id,
                b.title,
                b.author,
                b.isbn,
                bc.copy_code,
                bc.barcode,
                br.name AS branch_name
             FROM loans l
             JOIN book_copies bc ON bc.id = l.copy_id
             JOIN books b ON b.id = bc.book_id
             JOIN branches br ON br.id = bc.branch_id
             WHERE l.user_id = $1
             ORDER BY l.request_date DESC`,
            [req.user.id]
        );

        return res.json({
            success: true,
            count: result.rows.length,
            loans: result.rows
        });

    } catch (error) {
        console.error("Get student loans error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to retrieve your borrowing history."
        });
    }
}

export async function getMyFines(req, res) {
    try {
        const result = await pool.query(
            `SELECT f.id, f.loan_id, f.amount, f.paid_amount, f.status, f.created_at,
                    b.title AS book_title,
                    COALESCE(GREATEST(f.amount - COALESCE(f.paid_amount, 0), 0), 0) AS outstanding_amount
             FROM fines f
             LEFT JOIN loans l ON l.id=f.loan_id
             LEFT JOIN book_copies bc ON bc.id=l.copy_id
             LEFT JOIN books b ON b.id=bc.book_id
             WHERE f.user_id=$1
             ORDER BY f.created_at DESC`,
            [req.user.id]
        );
        const outstanding = result.rows.reduce((sum, fine) => sum + Number(fine.outstanding_amount || 0), 0);
        return res.json({ success: true, outstanding, fines: result.rows });
    } catch (error) {
        console.error("Get student fines error:", error.message);
        return res.status(500).json({ success: false, message: "Unable to retrieve fine information." });
    }
}

// ==========================================
// 3. GET PENDING REQUESTS FOR LIBRARIAN
// ==========================================

export async function getPendingRequests(req, res) {
    try {
        const branchResult = await pool.query(
            `SELECT branch_id
             FROM users
             WHERE id = $1
             AND role IN ('librarian', 'admin', 'super_admin')
             AND is_active = TRUE`,
            [req.user.id]
        );

        if (
            branchResult.rows.length === 0 ||
            !branchResult.rows[0].branch_id
        ) {
            return res.status(403).json({
                success: false,
                message: "No active library branch is assigned to your account."
            });
        }

        const branchId = branchResult.rows[0].branch_id;

        const result = await pool.query(
            `SELECT
                l.id AS loan_id,
                l.request_date,
                l.status,
                u.id AS student_id,
                u.full_name AS student_name,
                u.email AS student_email,
                b.id AS book_id,
                b.title AS book_title,
                b.author,
                b.isbn,
                bc.id AS copy_id,
                bc.copy_code,
                bc.barcode,
                bc.shelf_number,
                bc.rack_number,
                br.name AS branch_name
             FROM loans l
             JOIN users u ON u.id = l.user_id
             JOIN book_copies bc ON bc.id = l.copy_id
             JOIN books b ON b.id = bc.book_id
             JOIN branches br ON br.id = bc.branch_id
             WHERE bc.branch_id = $1
             AND u.is_active = TRUE
             AND u.is_verified = TRUE
             AND l.status = 'requested'
             ORDER BY l.request_date ASC`,
            [branchId]
        );

        return res.json({
            success: true,
            count: result.rows.length,
            requests: result.rows
        });

    } catch (error) {
        console.error("Get pending requests error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to retrieve pending requests."
        });
    }
}


// ==========================================
// 4. APPROVE OR REJECT A BORROW REQUEST
// ==========================================

export async function reviewLoanRequest(req, res) {
    const { loanId } = req.params;
    const { action } = req.body;

    if (!/^[1-9]\d*$/.test(String(loanId))) {
        return res.status(400).json({
            success: false,
            message: "Invalid loan ID."
        });
    }

    if (!["approve", "reject"].includes(action)) {
        return res.status(400).json({
            success: false,
            message: "Action must be approve or reject."
        });
    }

    let client;
    let transactionStarted = false;

    try {
        client = await pool.connect();

        await client.query("BEGIN");
        transactionStarted = true;

        // Find the librarian's assigned branch.
        const branchResult = await client.query(
            `SELECT branch_id
             FROM users
             WHERE id = $1
             AND role IN ('librarian', 'admin', 'super_admin')
             AND is_active = TRUE
             AND is_verified = TRUE
             FOR SHARE`,
            [req.user.id]
        );

        if (
            branchResult.rows.length === 0 ||
            !branchResult.rows[0].branch_id
        ) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            return res.status(403).json({
                success: false,
                message: "You do not have an active library branch."
            });
        }

        const branchId = branchResult.rows[0].branch_id;

        // Lock the loan and its physical copy.
        const requestResult = await client.query(
            `SELECT
                l.id,
                l.status,
                l.copy_id,
                bc.status AS copy_status,
                u.is_active AS student_active,
                u.is_verified AS student_verified,
                u.id AS student_id,
                b.title AS book_title
             FROM loans l
             JOIN book_copies bc ON bc.id = l.copy_id
             JOIN users u ON u.id = l.user_id
             JOIN books b ON b.id = bc.book_id
             WHERE l.id = $1
             AND bc.branch_id = $2
             FOR UPDATE OF l, bc, u`,
            [loanId, branchId]
        );

        if (requestResult.rows.length === 0) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            return res.status(404).json({
                success: false,
                message: "Borrow request not found in your branch."
            });
        }

        const request = requestResult.rows[0];

        if (!request.student_active || !request.student_verified) {
            await client.query("ROLLBACK");
            transactionStarted = false;
            return res.status(409).json({ success: false, message: "The student account is inactive or unverified." });
        }

        if (request.status !== "requested") {
            await client.query("ROLLBACK");
            transactionStarted = false;

            return res.status(409).json({
                success: false,
                message: "This request has already been processed."
            });
        }

        if (request.copy_status !== "reserved") {
            await client.query("ROLLBACK");
            transactionStarted = false;

            return res.status(409).json({
                success: false,
                message: "The physical book copy is not reserved."
            });
        }

        if (action === "approve") {
            await client.query(
                `UPDATE loans
                 SET status = 'approved'
                 WHERE id = $1`,
                [loanId]
            );

        } else {
            await client.query(
                `UPDATE loans
                 SET status = 'rejected'
                 WHERE id = $1`,
                [loanId]
            );

            await client.query(
                `UPDATE book_copies
                 SET status = 'available'
                 WHERE id = $1
                 AND status = 'reserved'`,
                [request.copy_id]
            );
        }

        await notifyUser(
            client,
            request.student_id,
            action === "approve" ? "Borrow request approved" : "Borrow request declined",
            action === "approve"
                ? `Your request for “${request.book_title}” was approved.`
                : `Your request for “${request.book_title}” was declined.`,
            "request"
        );

        await client.query("COMMIT");
        transactionStarted = false;

        return res.json({
            success: true,
            message: action === "approve"
                ? "Borrow request approved successfully."
                : "Borrow request rejected. The book copy is now available.",
            loanId: Number(loanId),
            status: action === "approve" ? "approved" : "rejected"
        });

    } catch (error) {
        if (transactionStarted && client) {
            await client.query("ROLLBACK").catch(() => {});
        }

        console.error("Review loan request error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to process this borrowing request."
        });

    } finally {
        client?.release();
    }
}

async function getLibrarianBranch(client, userId) {
    const result = await client.query(
        `SELECT u.branch_id
         FROM users u
         JOIN branches b ON b.id = u.branch_id AND b.is_active = TRUE
         WHERE u.id = $1 AND u.is_verified = TRUE AND u.is_active = TRUE`,
        [userId]
    );
    return result.rows[0]?.branch_id || null;
}

export async function getBranchLoans(req, res) {
    try {
        const branchId = await getLibrarianBranch(pool, req.user.id);
        if (!branchId) return res.status(403).json({ success: false, message: "Your librarian account needs an active branch." });
        const result = await pool.query(
            `SELECT l.id AS loan_id,
                    CASE WHEN l.status = 'issued' AND l.due_date IS NOT NULL
                              AND (NOW() AT TIME ZONE 'Asia/Kolkata')::date > (l.due_date AT TIME ZONE 'Asia/Kolkata')::date
                         THEN 'overdue' ELSE l.status END AS status,
                    l.request_date, l.issue_date, l.due_date, l.return_date,
                    u.id AS student_id, u.full_name AS student_name, u.email AS student_email,
                    b.id AS book_id, b.title AS book_title, b.author,
                    bc.id AS copy_id, bc.copy_code, bc.barcode, bc.shelf_number, bc.rack_number,
                    br.name AS branch_name
             FROM loans l
             JOIN users u ON u.id=l.user_id
             JOIN book_copies bc ON bc.id=l.copy_id
             JOIN books b ON b.id=bc.book_id
             JOIN branches br ON br.id=bc.branch_id
             WHERE bc.branch_id=$1
             ORDER BY CASE l.status WHEN 'approved' THEN 0 WHEN 'issued' THEN 1 WHEN 'overdue' THEN 2 ELSE 3 END,
                      l.request_date DESC`,
            [branchId]
        );
        return res.json({ success: true, loans: result.rows, count: result.rows.length });
    } catch (error) {
        console.error("Get branch loans error:", error.message);
        return res.status(500).json({ success: false, message: "Unable to retrieve borrowing records." });
    }
}

export async function issueLoan(req, res) {
    const { loanId } = req.params;
    if (!/^[1-9]\d*$/.test(String(loanId))) return res.status(400).json({ success: false, message: "Invalid loan ID." });
    const configuredDays = Number(process.env.DEFAULT_LOAN_DAYS || 14);
    if (!Number.isInteger(configuredDays) || configuredDays < 1 || configuredDays > 365) {
        return res.status(500).json({ success: false, message: "DEFAULT_LOAN_DAYS must be a whole number between 1 and 365." });
    }

    let client;
    let transactionStarted = false;
    try {
        client = await pool.connect();
        await client.query("BEGIN"); transactionStarted = true;
        const branchId = await getLibrarianBranch(client, req.user.id);
        if (!branchId) {
            await client.query("ROLLBACK"); transactionStarted = false;
            return res.status(403).json({ success: false, message: "Your librarian account needs an active branch." });
        }
        const result = await client.query(
            `SELECT l.id,l.status,l.copy_id,l.due_date,l.user_id,b.title,bc.status AS copy_status
             FROM loans l JOIN book_copies bc ON bc.id=l.copy_id
             JOIN books b ON b.id=bc.book_id
             WHERE l.id=$1 AND bc.branch_id=$2 FOR UPDATE OF l,bc`,
            [loanId, branchId]
        );
        if (!result.rows.length) {
            await client.query("ROLLBACK"); transactionStarted = false;
            return res.status(404).json({ success: false, message: "Borrowing record not found in your branch." });
        }
        const loan = result.rows[0];
        if (loan.status !== "approved" || loan.copy_status !== "reserved") {
            await client.query("ROLLBACK"); transactionStarted = false;
            return res.status(409).json({ success: false, message: "Only an approved request with a reserved copy can be issued." });
        }
        const issued = await client.query(
            `UPDATE loans SET status='issued', issue_date=NOW(), due_date=NOW()+($2::int * INTERVAL '1 day'), issued_by=$3
             WHERE id=$1 AND status='approved' RETURNING due_date`,
            [loanId, configuredDays, req.user.id]
        );
        await client.query("UPDATE book_copies SET status='issued' WHERE id=$1 AND status='reserved'", [loan.copy_id]);
        await client.query(
            `INSERT INTO audit_logs (user_id,action,entity_type,entity_id,details)
             VALUES ($1,'loan.issued','loan',$2,jsonb_build_object('dueDate',$3::text))`,
            [req.user.id, loanId, issued.rows[0].due_date]
        );
        await notifyUser(client, loan.user_id, "Book issued", `“${loan.title}” is checked out and due ${new Date(issued.rows[0].due_date).toLocaleDateString("en-IN")}.`, "loan");
        await client.query("COMMIT"); transactionStarted = false;
        return res.json({ success: true, message: "Book issued successfully.", dueDate: issued.rows[0].due_date });
    } catch (error) {
        if (transactionStarted && client) await client.query("ROLLBACK").catch(() => {});
        console.error("Issue loan error:", error.message);
        return res.status(500).json({ success: false, message: "Unable to issue this book." });
    } finally { client?.release(); }
}

export async function returnLoan(req, res) {
    const { loanId } = req.params;
    if (!/^[1-9]\d*$/.test(String(loanId))) return res.status(400).json({ success: false, message: "Invalid loan ID." });
    let client;
    let transactionStarted = false;
    try {
        client = await pool.connect();
        await client.query("BEGIN"); transactionStarted = true;
        const branchId = await getLibrarianBranch(client, req.user.id);
        if (!branchId) {
            await client.query("ROLLBACK"); transactionStarted = false;
            return res.status(403).json({ success: false, message: "Your librarian account needs an active branch." });
        }
        const result = await client.query(
            `SELECT l.id,l.status,l.copy_id,l.user_id,l.due_date,bc.book_id,b.title,bc.status AS copy_status
             FROM loans l JOIN book_copies bc ON bc.id=l.copy_id
             JOIN books b ON b.id=bc.book_id
             WHERE l.id=$1 AND bc.branch_id=$2 FOR UPDATE OF l,bc`,
            [loanId, branchId]
        );
        if (!result.rows.length) {
            await client.query("ROLLBACK"); transactionStarted = false;
            return res.status(404).json({ success: false, message: "Borrowing record not found in your branch." });
        }
        const loan = result.rows[0];
        if (!["issued", "overdue"].includes(loan.status) || loan.copy_status !== "issued") {
            await client.query("ROLLBACK"); transactionStarted = false;
            return res.status(409).json({ success: false, message: "Only an issued or overdue book can be returned." });
        }
        const fineRate = Number(process.env.OVERDUE_FINE_PER_DAY ?? 5);
        if (!Number.isFinite(fineRate) || fineRate < 0 || fineRate > 100000) {
            throw new Error("OVERDUE_FINE_PER_DAY must be a number between 0 and 100000.");
        }
        const lateResult = await client.query(
            `SELECT CASE WHEN $1::timestamptz IS NULL THEN 0
                         ELSE GREATEST(
                             (NOW() AT TIME ZONE 'Asia/Kolkata')::date -
                             ($1::timestamptz AT TIME ZONE 'Asia/Kolkata')::date,
                             0
                         )::int
                    END AS late_days`,
            [loan.due_date]
        );
        const lateDays = lateResult.rows[0].late_days;
        const fineAmount = Number((lateDays * fineRate).toFixed(2));
        await client.query(
            `UPDATE loans SET status='returned', return_date=NOW(), returned_to=$2 WHERE id=$1`,
            [loanId, req.user.id]
        );
        await client.query("UPDATE book_copies SET status='available' WHERE id=$1 AND status='issued'", [loan.copy_id]);
        if (fineAmount > 0) {
            await client.query(
                `INSERT INTO fines (loan_id,user_id,amount)
                 SELECT $1,l.user_id,$2 FROM loans l WHERE l.id=$1`,
                [loanId, fineAmount]
            );
        }
        await notifyUser(client, loan.user_id, "Book returned", `You returned “${loan.title}”.${fineAmount > 0 ? ` A ₹${fineAmount.toFixed(2)} fine was recorded.` : " Thank you for returning it on time."}`, "loan");
        const nextReservation = await client.query(
            `UPDATE reservations SET status='available',expires_at=NOW()+INTERVAL '3 days'
             WHERE id=(SELECT id FROM reservations WHERE book_id=$1 AND branch_id=$2
                       AND status='waiting' ORDER BY queue_position,reserved_at
                       LIMIT 1 FOR UPDATE SKIP LOCKED)
             RETURNING user_id`,
            [loan.book_id, branchId]
        );
        if (nextReservation.rows.length) {
            await notifyUser(client, nextReservation.rows[0].user_id, "Waitlisted book available", `“${loan.title}” is now ready for you at the library desk.`, "waitlist");
        }
        await client.query(
            `INSERT INTO audit_logs (user_id,action,entity_type,entity_id,details)
             VALUES ($1,'loan.returned','loan',$2,jsonb_build_object('lateDays',$3::int,'fineAmount',$4::numeric))`,
            [req.user.id, loanId, lateDays, fineAmount]
        );
        await client.query("COMMIT"); transactionStarted = false;
        const fineMessage = fineAmount > 0 ? ` A fine of ₹${fineAmount.toFixed(2)} was recorded for ${lateDays} late day(s).` : "";
        return res.json({ success: true, message: `Book returned and marked available.${fineMessage}`, fineAmount, lateDays });
    } catch (error) {
        if (transactionStarted && client) await client.query("ROLLBACK").catch(() => {});
        console.error("Return loan error:", error.message);
        return res.status(500).json({ success: false, message: "Unable to process this return." });
    } finally { client?.release(); }
}
