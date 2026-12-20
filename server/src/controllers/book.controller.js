
import pool from "../config/db.js";
import { randomUUID } from "node:crypto";

async function getLibrarianBranch(client, userId) {
    const result = await client.query(
        `SELECT u.branch_id, b.code AS branch_code
         FROM users u
         JOIN branches b ON b.id = u.branch_id AND b.is_active = TRUE
         WHERE u.id = $1 AND u.is_verified = TRUE AND u.is_active = TRUE`,
        [userId]
    );
    return result.rows[0] || null;
}

async function hasPageCountColumn(client) {
    const result = await client.query(
        `SELECT EXISTS (
             SELECT 1 FROM information_schema.columns
             WHERE table_schema = current_schema()
               AND table_name = 'books'
               AND column_name = 'page_count'
         ) AS available`
    );
    return result.rows[0].available;
}

export const getBooks = async (req, res) => {
    try {
        const { search, category, availability, branchId } = req.query;

        const values = [];
        let conditions = ["b.approval_status = 'approved'"];

        if (search) {
            values.push(`%${search}%`);
            conditions.push(
                `(b.title ILIKE $${values.length}
                OR b.author ILIKE $${values.length}
                OR b.isbn ILIKE $${values.length})`
            );
        }

        if (category && category !== "All") {
            values.push(category);
            conditions.push(`b.category = $${values.length}`);
        }

        if (branchId) {
            values.push(branchId);
            conditions.push(
                `EXISTS (
                    SELECT 1
                    FROM book_copies bc2
                    WHERE bc2.book_id = b.id
                    AND bc2.branch_id = $${values.length}
                )`
            );
        }

        let query = `
            SELECT
                b.id,
                b.book_code,
                b.title,
                b.author,
                b.publisher,
                b.isbn,
                b.category,
                b.edition,
                b.publication_year,
                b.description,
                b.cover_image,
                NULLIF(to_jsonb(b)->>'page_count', '')::INTEGER AS page_count,
                STRING_AGG(DISTINCT CONCAT_WS(' / ', NULLIF(bc.shelf_number,''), NULLIF(bc.rack_number,'')), ', ')
                    FILTER (WHERE bc.shelf_number IS NOT NULL OR bc.rack_number IS NOT NULL) AS shelf_location,
                b.book_type,
                COUNT(bc.id) FILTER (
                    WHERE bc.status = 'available'
                ) AS available_copies,
                COUNT(bc.id) AS total_copies,
                MAX(b.created_at) AS created_at
            FROM books b
            LEFT JOIN book_copies bc
                ON bc.book_id = b.id
                ${branchId ? `AND bc.branch_id = $${values.indexOf(branchId) + 1}` : ""}
            WHERE ${conditions.join(" AND ")}
            GROUP BY b.id
            ORDER BY b.title ASC
        `;

        const result = await pool.query(query, values);

        let books = result.rows;

        if (availability === "Available") {
            books = books.filter(book =>
                Number(book.available_copies) > 0 ||
                ["digital", "both"].includes(book.book_type)
            );
        }

        if (availability === "Unavailable") {
            books = books.filter(book =>
                Number(book.available_copies) === 0 &&
                !["digital", "both"].includes(book.book_type)
            );
        }

        res.json({
            success: true,
            count: books.length,
            books
        });

    } catch (error) {
        console.error("Get books error:", error.message);

        res.status(500).json({
            success: false,
            message: "Unable to retrieve books."
        });
    }
};

export async function getManagedBooks(req, res) {
    try {
        const branch = await getLibrarianBranch(pool, req.user.id);
        if (!branch) {
            return res.status(403).json({ success: false, message: "Your librarian account needs an active branch." });
        }

        const result = await pool.query(
            `SELECT b.id, b.book_code, b.title, b.author, b.publisher, b.isbn,
                    b.category, b.edition, b.publication_year, b.description,
                    b.cover_image, NULLIF(to_jsonb(b)->>'page_count', '')::INTEGER AS page_count,
                    b.book_type, b.approval_status,
                    STRING_AGG(DISTINCT CONCAT_WS(' / ', NULLIF(bc.shelf_number,''), NULLIF(bc.rack_number,'')), ', ')
                        FILTER (WHERE bc.shelf_number IS NOT NULL OR bc.rack_number IS NOT NULL) AS shelf_location,
                    MAX(bc.shelf_number) AS shelf_number,
                    MAX(bc.rack_number) AS rack_number,
                    COUNT(bc.id)::int AS total_copies,
                    COUNT(bc.id) FILTER (WHERE bc.status = 'available')::int AS available_copies
             FROM books b
             LEFT JOIN book_copies bc ON bc.book_id = b.id AND bc.branch_id = $1
             WHERE EXISTS (
                 SELECT 1 FROM book_copies branch_copy
                 WHERE branch_copy.book_id = b.id AND branch_copy.branch_id = $1
             )
             GROUP BY b.id
             ORDER BY b.title ASC`,
            [branch.branch_id]
        );

        return res.json({ success: true, books: result.rows, count: result.rows.length });
    } catch (error) {
        console.error("Get managed books error:", error.message);
        return res.status(500).json({ success: false, message: "Unable to retrieve book records." });
    }
}

export async function createBook(req, res) {
    const { title, author, publisher, isbn, category, edition, publicationYear, description, coverImage, bookType, copies, pageCount, shelfNumber, rackNumber } = req.body;
    const type = bookType || "physical";
    const copyCount = copies === undefined ? 1 : Number(copies);

    if (typeof title !== "string" || !title.trim() || title.trim().length > 250 ||
        typeof author !== "string" || !author.trim() || author.trim().length > 200) {
        return res.status(400).json({ success: false, message: "A title and author are required (maximum 250 and 200 characters)." });
    }
    if (!['physical', 'both'].includes(type)) {
        return res.status(400).json({ success: false, message: "New records must include physical copies; choose Physical or Both." });
    }
    if (!Number.isInteger(copyCount) || copyCount < 1 || copyCount > 250) {
        return res.status(400).json({ success: false, message: "Copies must be a whole number from 1 to 250." });
    }
    if (publicationYear !== undefined && publicationYear !== null && publicationYear !== "" &&
        (!Number.isInteger(Number(publicationYear)) || Number(publicationYear) < 1000 || Number(publicationYear) > new Date().getFullYear() + 1)) {
        return res.status(400).json({ success: false, message: "Enter a valid publication year." });
    }
    if (pageCount !== undefined && pageCount !== null && pageCount !== "" && (!Number.isInteger(Number(pageCount)) || Number(pageCount) < 1 || Number(pageCount) > 100000)) {
        return res.status(400).json({ success: false, message: "Page count must be a whole number above zero." });
    }

    let client;
    let transactionStarted = false;
    try {
        client = await pool.connect();
        await client.query("BEGIN");
        transactionStarted = true;
        const branch = await getLibrarianBranch(client, req.user.id);
        if (!branch) {
            await client.query("ROLLBACK"); transactionStarted = false;
            return res.status(403).json({ success: false, message: "Your librarian account needs an active branch." });
        }

        const bookCode = `SL-${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`;
        const hasPageCount = await hasPageCountColumn(client);
        const result = await client.query(
            `INSERT INTO books
             (book_code, title, author, publisher, isbn, category, edition, publication_year,
              description, cover_image, book_type, approval_status, created_by, approved_by)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'approved',$12,$12)
             RETURNING id, book_code, title, approval_status`,
            [bookCode, title.trim(), author.trim(), publisher?.trim() || null,
                isbn?.trim() || null, category?.trim() || null, edition?.trim() || null,
                publicationYear ? Number(publicationYear) : null,
                description?.trim() || null, coverImage?.trim() || null,
                type, req.user.id]
        );

        const book = result.rows[0];
        if (hasPageCount) {
            const pages = await client.query(
                "UPDATE books SET page_count = $1 WHERE id = $2 RETURNING page_count",
                [pageCount ? Number(pageCount) : null, book.id]
            );
            book.page_count = pages.rows[0].page_count;
        } else {
            book.page_count = null;
        }

        for (let index = 0; index < copyCount; index += 1) {
            const copyCode = `${bookCode}-${branch.branch_code}-${randomUUID().slice(0, 10).toUpperCase()}`;
            await client.query(
                `INSERT INTO book_copies (book_id, branch_id, copy_code, shelf_number, rack_number, status)
                 VALUES ($1, $2, $3, $4, $5, 'available')`,
                [result.rows[0].id, branch.branch_id, copyCode, shelfNumber?.trim() || null, rackNumber?.trim() || null]
            );
        }

        await client.query("COMMIT");
        transactionStarted = false;
        const message = hasPageCount
            ? "Book and copies added to your branch."
            : "Book and copies added. Page-count storage will be available after the database update.";
        return res.status(201).json({ success: true, message, book });
    } catch (error) {
        if (transactionStarted && client) await client.query("ROLLBACK").catch(() => {});
        console.error("Create book error:", error.message);
        return res.status(500).json({ success: false, message: "Unable to add this book." });
    } finally {
        client?.release();
    }
}

export async function updateBook(req, res) {
    const { bookId } = req.params;
    const { title, author, publisher, isbn, category, edition, publicationYear, description, coverImage, pageCount, shelfNumber, rackNumber } = req.body;
    const additionalCopies = req.body.additionalCopies === undefined ? 0 : Number(req.body.additionalCopies);
    if (!/^[1-9]\d*$/.test(String(bookId))) {
        return res.status(400).json({ success: false, message: "Invalid book ID." });
    }
    if (!Number.isInteger(additionalCopies) || additionalCopies < 0 || additionalCopies > 250) {
        return res.status(400).json({ success: false, message: "Additional copies must be a whole number from 0 to 250." });
    }
    if (typeof title !== "string" || !title.trim() || title.trim().length > 250 ||
        typeof author !== "string" || !author.trim() || author.trim().length > 200) {
        return res.status(400).json({ success: false, message: "A title and author are required (maximum 250 and 200 characters)." });
    }
    if (publicationYear !== undefined && publicationYear !== null && publicationYear !== "" &&
        (!Number.isInteger(Number(publicationYear)) || Number(publicationYear) < 1000 || Number(publicationYear) > new Date().getFullYear() + 1)) {
        return res.status(400).json({ success: false, message: "Enter a valid publication year." });
    }
    if (pageCount !== undefined && pageCount !== null && pageCount !== "" && (!Number.isInteger(Number(pageCount)) || Number(pageCount) < 1 || Number(pageCount) > 100000)) {
        return res.status(400).json({ success: false, message: "Page count must be a whole number above zero." });
    }
    try {
        const branch = await getLibrarianBranch(pool, req.user.id);
        if (!branch) return res.status(403).json({ success: false, message: "Your librarian account needs an active branch." });
        const client = await pool.connect();
        try {
        await client.query("BEGIN");
        const bookResult = await client.query(
            `SELECT b.id, b.book_code, b.book_type
             FROM books b WHERE b.id=$1 AND EXISTS (
                 SELECT 1 FROM book_copies bc WHERE bc.book_id=b.id AND bc.branch_id=$2
             ) FOR UPDATE`,
            [bookId, branch.branch_id]
        );
        if (!bookResult.rows.length) {
            await client.query("ROLLBACK");
            return res.status(404).json({ success: false, message: "Book not found in your branch." });
        }
        if (additionalCopies > 0 && !["physical", "both"].includes(bookResult.rows[0].book_type)) {
            await client.query("ROLLBACK");
            return res.status(400).json({ success: false, message: "Copies can only be added to books with a physical format." });
        }
        const result = await client.query(
            `UPDATE books b SET title=$1, author=$2, publisher=$3, isbn=$4,
             category=$5, edition=$6, publication_year=$7, description=$8, cover_image=$9
             WHERE b.id=$10 RETURNING b.id, b.book_code, b.title, b.author, b.approval_status`,
            [title.trim(), author.trim(), publisher?.trim() || null, isbn?.trim() || null,
                category?.trim() || null, edition?.trim() || null,
                publicationYear ? Number(publicationYear) : null,
                description?.trim() || null, coverImage?.trim() || null,
                bookId]
        );
        const hasPageCount = await hasPageCountColumn(client);
        if (hasPageCount) {
            const pages = await client.query(
                "UPDATE books SET page_count = $1 WHERE id = $2 RETURNING page_count",
                [pageCount ? Number(pageCount) : null, bookId]
            );
            result.rows[0].page_count = pages.rows[0].page_count;
        } else {
            result.rows[0].page_count = null;
        }
        await client.query(
            `UPDATE book_copies SET shelf_number=$1,rack_number=$2
             WHERE book_id=$3 AND branch_id=$4`,
            [shelfNumber?.trim() || null, rackNumber?.trim() || null, bookId, branch.branch_id]
        );
        for (let index = 0; index < additionalCopies; index += 1) {
            const copyCode = `${bookResult.rows[0].book_code}-${branch.branch_code}-${randomUUID().slice(0, 10).toUpperCase()}`;
            await client.query(
                `INSERT INTO book_copies (book_id, branch_id, copy_code, shelf_number, rack_number, status)
                 VALUES ($1, $2, $3, $4, $5, 'available')`,
                [bookId, branch.branch_id, copyCode, shelfNumber?.trim() || null, rackNumber?.trim() || null]
            );
        }
        await client.query("COMMIT");
        const message = additionalCopies
            ? `Book updated and ${additionalCopies} copy/copies added.`
            : "Book details updated.";
        return res.json({
            success: true,
            message: hasPageCount ? message : `${message} Page-count storage will be available after the database update.`,
            book: result.rows[0]
        });
        } catch (error) {
            await client.query("ROLLBACK").catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    } catch (error) {
        console.error("Update book error:", error.message);
        return res.status(500).json({ success: false, message: "Unable to update this book." });
    }
}

export async function setBookApproval(req, res) {
    const { bookId } = req.params;
    const { approvalStatus } = req.body;
    if (!/^[1-9]\d*$/.test(String(bookId)) || !["approved", "rejected"].includes(approvalStatus)) {
        return res.status(400).json({ success: false, message: "Provide a valid book ID and approved or rejected status." });
    }
    try {
        const branch = await getLibrarianBranch(pool, req.user.id);
        if (!branch) return res.status(403).json({ success: false, message: "Your librarian account needs an active branch." });
        const result = await pool.query(
            `UPDATE books b SET approval_status=$1, approved_by=$2
             WHERE b.id=$3 AND EXISTS (
                 SELECT 1 FROM book_copies bc WHERE bc.book_id=b.id AND bc.branch_id=$4
             ) RETURNING b.id, b.approval_status`,
            [approvalStatus, req.user.id, bookId, branch.branch_id]
        );
        if (!result.rows.length) return res.status(404).json({ success: false, message: "Book not found in your branch." });
        return res.json({ success: true, message: approvalStatus === "approved" ? "Book is visible in the catalogue." : "Book has been hidden from the catalogue.", book: result.rows[0] });
    } catch (error) {
        console.error("Update book status error:", error.message);
        return res.status(500).json({ success: false, message: "Unable to update the book status." });
    }
}
