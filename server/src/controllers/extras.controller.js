import jwt from "jsonwebtoken";
import pool from "../config/db.js";

const librarianRoles = ["librarian", "admin", "super_admin"];

async function getBranchId(userId) {
    const result = await pool.query(
        `SELECT branch_id FROM users
         WHERE id = $1 AND is_active = TRUE AND is_verified = TRUE`,
        [userId]
    );
    return result.rows[0]?.branch_id || null;
}

export async function getFeaturedBooks(req, res) {
    try {
        const [trending, newest] = await Promise.all([
            pool.query(
                `SELECT b.id, b.book_code, b.title, b.author, b.category,
                        b.cover_image, b.description,
                        NULLIF(to_jsonb(b)->>'page_count', '')::INTEGER AS page_count, b.created_at,
                        COUNT(l.id)::int AS month_borrows,
                        COUNT(bc.id) FILTER (WHERE bc.status='available')::int AS available_copies,
                        COUNT(bc.id)::int AS total_copies
                 FROM books b
                 JOIN book_copies bc ON bc.book_id = b.id
                 LEFT JOIN loans l ON l.copy_id = bc.id
                      AND l.request_date >= date_trunc('month', NOW())
                      AND l.status IN ('issued', 'returned', 'overdue')
                 WHERE b.approval_status = 'approved'
                 GROUP BY b.id
                 ORDER BY month_borrows DESC, b.title ASC
                 LIMIT 8`
            ),
            pool.query(
                `SELECT b.id, b.book_code, b.title, b.author, b.category,
                        b.cover_image, b.description,
                        NULLIF(to_jsonb(b)->>'page_count', '')::INTEGER AS page_count, b.created_at,
                        0::int AS month_borrows,
                        COUNT(bc.id) FILTER (WHERE bc.status='available')::int AS available_copies,
                        COUNT(bc.id)::int AS total_copies
                 FROM books b
                 LEFT JOIN book_copies bc ON bc.book_id = b.id
                 WHERE b.approval_status = 'approved'
                 GROUP BY b.id
                 ORDER BY b.created_at DESC, b.id DESC
                 LIMIT 8`
            )
        ]);
        return res.json({ success: true, trending: trending.rows, justAdded: newest.rows });
    } catch (error) {
        console.error("Featured books error:", error.message);
        return res.status(500).json({ success: false, message: "Unable to load featured books." });
    }
}

export async function joinWaitlist(req, res) {
    const bookId = String(req.body.bookId || "");
    if (!/^[1-9]\d*$/.test(bookId)) return res.status(400).json({ success: false, message: "A valid book ID is required." });

    let client;
    try {
        client = await pool.connect();
        await client.query("BEGIN");
        const book = await client.query(
            `SELECT id, title FROM books WHERE id=$1 AND approval_status='approved' FOR SHARE`,
            [bookId]
        );
        if (!book.rows.length) {
            await client.query("ROLLBACK");
            return res.status(404).json({ success: false, message: "Book not found." });
        }

        const existing = await client.query(
            `SELECT queue_position FROM reservations
             WHERE user_id=$1 AND book_id=$2 AND status IN ('waiting','available')`,
            [req.user.id, bookId]
        );
        if (existing.rows.length) {
            await client.query("COMMIT");
            return res.json({ success: true, queuePosition: existing.rows[0].queue_position, message: "You are already on this book's waitlist." });
        }

        const branch = await client.query(
            `SELECT br.id FROM branches br
             WHERE br.is_active=TRUE AND EXISTS (
                 SELECT 1 FROM book_copies bc WHERE bc.book_id=$1 AND bc.branch_id=br.id
             ) AND NOT EXISTS (
                 SELECT 1 FROM book_copies available
                 WHERE available.book_id=$1 AND available.branch_id=br.id AND available.status='available'
             ) ORDER BY br.id LIMIT 1`,
            [bookId]
        );
        if (!branch.rows.length) {
            await client.query("ROLLBACK");
            return res.status(409).json({ success: false, message: "A copy is available at another library branch, or this title is not stocked yet. Try Request to Borrow or ask at the desk." });
        }

        const availability = await client.query(
            `SELECT COUNT(*)::int AS available FROM book_copies
             WHERE book_id=$1 AND branch_id=$2 AND status='available'`,
            [bookId, branch.rows[0].id]
        );
        if (availability.rows[0].available > 0) {
            await client.query("ROLLBACK");
            return res.status(409).json({ success: false, message: "A copy is available now. Use Request to Borrow instead." });
        }

        const position = await client.query(
            `SELECT COALESCE(MAX(queue_position),0)::int + 1 AS next_position
             FROM reservations WHERE book_id=$1 AND branch_id=$2 AND status='waiting'`,
            [bookId, branch.rows[0].id]
        );
        const reservation = await client.query(
            `INSERT INTO reservations (user_id,book_id,branch_id,queue_position,status)
             VALUES ($1,$2,$3,$4,'waiting') RETURNING id,queue_position`,
            [req.user.id, bookId, branch.rows[0].id, position.rows[0].next_position]
        );
        await client.query("COMMIT");
        return res.status(201).json({ success: true, reservation: reservation.rows[0], message: `You joined the waitlist at position ${reservation.rows[0].queue_position}.` });
    } catch (error) {
        if (client) await client.query("ROLLBACK").catch(() => {});
        if (error.code === "23505") return res.status(409).json({ success: false, message: "You are already on this book's waitlist." });
        console.error("Join waitlist error:", error.message);
        return res.status(500).json({ success: false, message: "Unable to join the waitlist." });
    } finally {
        client?.release();
    }
}

export async function getMyWaitlist(req, res) {
    try {
        const result = await pool.query(
            `SELECT r.id, r.book_id, r.queue_position, r.status, r.reserved_at,
                    b.title, b.author, b.cover_image
             FROM reservations r JOIN books b ON b.id=r.book_id
             WHERE r.user_id=$1 AND r.status IN ('waiting','available')
             ORDER BY r.reserved_at DESC`,
            [req.user.id]
        );
        return res.json({ success: true, reservations: result.rows });
    } catch (error) {
        console.error("Waitlist lookup error:", error.message);
        return res.status(500).json({ success: false, message: "Unable to load your waitlist." });
    }
}

export async function getNotifications(req, res) {
    try {
        const result = await pool.query(
            `SELECT id, title, message, notification_type, is_read, created_at
             FROM notifications WHERE user_id=$1
             UNION ALL
             SELECT -l.id AS id, 'Due soon' AS title,
                    '“' || b.title || '” is due within two days.' AS message,
                    'due' AS notification_type, FALSE AS is_read, l.due_date AS created_at
             FROM loans l JOIN book_copies bc ON bc.id=l.copy_id
             JOIN books b ON b.id=bc.book_id
             WHERE l.user_id=$1 AND l.status='issued'
               AND l.due_date BETWEEN NOW() AND NOW()+INTERVAL '2 days'
               AND NOT EXISTS (
                   SELECT 1 FROM notifications n WHERE n.user_id=l.user_id
                     AND n.notification_type='due' AND n.message LIKE '%' || b.title || '%'
                     AND n.created_at::date = CURRENT_DATE
               )
             ORDER BY created_at DESC LIMIT 40`,
            [req.user.id]
        );
        return res.json({ success: true, notifications: result.rows, unread: result.rows.filter(item => !item.is_read).length });
    } catch (error) {
        console.error("Notifications error:", error.message);
        return res.status(500).json({ success: false, message: "Unable to load notifications." });
    }
}

export async function markNotificationRead(req, res) {
    if (!/^[1-9]\d*$/.test(String(req.params.id))) return res.status(400).json({ success: false, message: "Invalid notification." });
    try {
        const result = await pool.query(
            `UPDATE notifications SET is_read=TRUE WHERE id=$1 AND user_id=$2 RETURNING id`,
            [req.params.id, req.user.id]
        );
        if (!result.rows.length) return res.status(404).json({ success: false, message: "Notification not found." });
        return res.json({ success: true });
    } catch (error) {
        console.error("Mark notification read error:", error.message);
        return res.status(500).json({ success: false, message: "Unable to update notification." });
    }
}

export async function getPaymentConfig(req, res) {
    return res.json({ success: true, configured: Boolean(process.env.LIBRARY_UPI_ID), upiId: process.env.LIBRARY_UPI_ID || null });
}

export async function getMyFinePayments(req, res) {
    try {
        const result = await pool.query(
            `SELECT id, amount, provider_payment_id AS transaction_id, status, created_at
             FROM payments WHERE user_id=$1 AND payment_type='fine'
             ORDER BY created_at DESC LIMIT 20`,
            [req.user.id]
        );
        return res.json({ success: true, payments: result.rows });
    } catch (error) {
        console.error("Fine payments lookup error:", error.message);
        return res.status(500).json({ success: false, message: "Unable to load payment submissions." });
    }
}

export async function submitFinePayment(req, res) {
    const transactionId = String(req.body.transactionId || "").trim();
    if (!/^[A-Za-z0-9-]{8,64}$/.test(transactionId)) return res.status(400).json({ success: false, message: "Enter a valid UPI transaction reference (8–64 letters or numbers)." });
    if (!process.env.LIBRARY_UPI_ID) return res.status(503).json({ success: false, message: "Fine payments are not set up yet. Ask the library to add its UPI ID." });
    try {
        const fineResult = await pool.query(
            `SELECT COALESCE(SUM(GREATEST(f.amount-COALESCE(f.paid_amount,0),0)),0) AS outstanding
             FROM fines f WHERE f.user_id=$1 AND f.status IN ('unpaid','partially_paid')`,
            [req.user.id]
        );
        const amount = Number(fineResult.rows[0].outstanding);
        if (amount <= 0) return res.status(409).json({ success: false, message: "There is no outstanding fine to pay." });
        const result = await pool.query(
            `INSERT INTO payments (user_id,amount,payment_type,provider,provider_payment_id,status)
             VALUES ($1,$2,'fine','upi',$3,'pending') RETURNING id,amount,status,created_at`,
            [req.user.id, amount, transactionId]
        );
        return res.status(201).json({ success: true, payment: result.rows[0], message: "Payment reference submitted for librarian verification." });
    } catch (error) {
        if (error.code === "23505") return res.status(409).json({ success: false, message: "This UPI transaction reference has already been submitted." });
        console.error("Submit fine payment error:", error.message);
        return res.status(500).json({ success: false, message: "Unable to submit this payment reference." });
    }
}

export async function getPendingFinePayments(req, res) {
    try {
        const branchId = await getBranchId(req.user.id);
        if (!branchId || !librarianRoles.includes(req.user.role)) return res.status(403).json({ success: false, message: "Your account needs an active library branch." });
        const result = await pool.query(
            `SELECT p.id,p.user_id,p.amount,p.provider_payment_id AS transaction_id,p.created_at,
                    u.full_name AS student_name,u.email AS student_email
             FROM payments p JOIN users u ON u.id=p.user_id
             WHERE p.payment_type='fine' AND p.provider='upi' AND p.status='pending'
               AND EXISTS (SELECT 1 FROM fines f JOIN loans l ON l.id=f.loan_id
                           JOIN book_copies bc ON bc.id=l.copy_id
                           WHERE f.user_id=p.user_id AND bc.branch_id=$1)
             ORDER BY p.created_at ASC`,
            [branchId]
        );
        return res.json({ success: true, payments: result.rows });
    } catch (error) {
        console.error("Pending fine payments error:", error.message);
        return res.status(500).json({ success: false, message: "Unable to load payment submissions." });
    }
}

export async function reviewFinePayment(req, res) {
    const paymentId = String(req.params.id || "");
    const action = req.body.action;
    if (!/^[1-9]\d*$/.test(paymentId) || !["approve", "reject"].includes(action)) return res.status(400).json({ success: false, message: "Choose a valid payment and review action." });
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const branchId = await getBranchId(req.user.id);
        if (!branchId || !librarianRoles.includes(req.user.role)) {
            await client.query("ROLLBACK");
            return res.status(403).json({ success: false, message: "Your account needs an active library branch." });
        }
        const payment = await client.query(
            `SELECT p.id,p.user_id,p.amount,p.status FROM payments p
             WHERE p.id=$1 AND p.payment_type='fine' AND p.provider='upi'
               AND EXISTS (SELECT 1 FROM fines f JOIN loans l ON l.id=f.loan_id
                           JOIN book_copies bc ON bc.id=l.copy_id
                           WHERE f.user_id=p.user_id AND bc.branch_id=$2)
             FOR UPDATE`,
            [paymentId, branchId]
        );
        if (!payment.rows.length || payment.rows[0].status !== "pending") {
            await client.query("ROLLBACK");
            return res.status(404).json({ success: false, message: "Pending payment not found in your branch." });
        }
        const record = payment.rows[0];
        if (action === "approve") {
            let remaining = Number(record.amount);
            const fines = await client.query(
                `SELECT id,amount,paid_amount FROM fines
                 WHERE user_id=$1 AND status IN ('unpaid','partially_paid')
                 ORDER BY created_at,id FOR UPDATE`,
                [record.user_id]
            );
            for (const fine of fines.rows) {
                if (remaining <= 0) break;
                const due = Math.max(0, Number(fine.amount) - Number(fine.paid_amount || 0));
                const paid = Math.min(remaining, due);
                await client.query(
                    `UPDATE fines SET paid_amount=COALESCE(paid_amount,0)+$1,
                         status=CASE WHEN COALESCE(paid_amount,0)+$1 >= amount THEN 'paid' ELSE 'partially_paid' END
                     WHERE id=$2`,
                    [paid, fine.id]
                );
                remaining -= paid;
            }
            await client.query("UPDATE payments SET status='successful' WHERE id=$1", [paymentId]);
            await client.query(
                `INSERT INTO notifications (user_id,title,message,notification_type)
                 VALUES ($1,'Fine payment confirmed','Your fine payment has been verified.','payment')`,
                [record.user_id]
            );
        } else {
            await client.query("UPDATE payments SET status='failed' WHERE id=$1", [paymentId]);
            await client.query(
                `INSERT INTO notifications (user_id,title,message,notification_type)
                 VALUES ($1,'Fine payment needs attention','Your UPI payment reference was not approved. Please contact the library desk.','payment')`,
                [record.user_id]
            );
        }
        await client.query("COMMIT");
        return res.json({ success: true, message: action === "approve" ? "Payment verified and fine balance updated." : "Payment submission rejected." });
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        console.error("Review fine payment error:", error.message);
        return res.status(500).json({ success: false, message: "Unable to review this payment." });
    } finally {
        client.release();
    }
}

export async function getLibraryCard(req, res) {
    if (req.user.role !== "student") return res.status(403).json({ success: false, message: "Library cards are for student accounts." });
    if (!process.env.JWT_SECRET) return res.status(503).json({ success: false, message: "Library cards are not configured." });
    const result = await pool.query(
        `SELECT id,full_name,email FROM users WHERE id=$1 AND is_verified=TRUE AND is_active=TRUE`,
        [req.user.id]
    );
    if (!result.rows.length) return res.status(404).json({ success: false, message: "Student account not found." });
    const student = result.rows[0];
    const cardToken = jwt.sign(
        { userId: student.id, scope: "library-card" },
        process.env.JWT_SECRET,
        { subject: String(student.id), audience: "smartlib-library-card", expiresIn: "365d" }
    );
    return res.json({ success: true, card: { id: student.id, fullName: student.full_name, email: student.email, token: cardToken } });
}

export async function scanLibraryCard(req, res) {
    const cardToken = String(req.body.cardToken || "");
    if (!cardToken || !process.env.JWT_SECRET) return res.status(400).json({ success: false, message: "A valid library card is required." });
    let payload;
    try {
        payload = jwt.verify(cardToken, process.env.JWT_SECRET, { audience: "smartlib-library-card" });
        if (payload.scope !== "library-card") throw new Error("Invalid card scope.");
    } catch {
        return res.status(400).json({ success: false, message: "This library card is invalid or expired." });
    }
    if (!librarianRoles.includes(req.user.role)) return res.status(403).json({ success: false, message: "Only library staff can scan cards." });
    try {
        const branchId = await getBranchId(req.user.id);
        if (!branchId) return res.status(403).json({ success: false, message: "Your account needs an active library branch." });
        const student = await pool.query(
            `SELECT id,full_name,email FROM users WHERE id=$1 AND role='student' AND is_verified=TRUE AND is_active=TRUE`,
            [payload.userId]
        );
        if (!student.rows.length) return res.status(404).json({ success: false, message: "Student account not found." });
        const loans = await pool.query(
            `SELECT l.id AS loan_id,l.status,l.due_date,b.title AS book_title,
                    bc.copy_code,bc.shelf_number,bc.rack_number
             FROM loans l JOIN book_copies bc ON bc.id=l.copy_id JOIN books b ON b.id=bc.book_id
             WHERE l.user_id=$1 AND bc.branch_id=$2 AND l.status IN ('approved','issued','overdue')
             ORDER BY l.request_date`,
            [payload.userId, branchId]
        );
        return res.json({ success: true, student: student.rows[0], loans: loans.rows });
    } catch (error) {
        console.error("Scan library card error:", error.message);
        return res.status(500).json({ success: false, message: "Unable to look up this library card." });
    }
}
