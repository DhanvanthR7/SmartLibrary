import pg from "pg";

if (process.env.SMARTLIB_CLEAR_ALL_USERS_KEEP_CATALOG !== "true") {
    process.exit(0);
}

if (!process.env.DATABASE_URL) {
    console.error("Account cleanup requested, but DATABASE_URL is unavailable.");
    process.exit(1);
}

if (!process.env.LIBRARIAN_ADMIN_EMAIL || !process.env.LIBRARIAN_INVITE_CODE) {
    console.error("Account cleanup stopped: the configured super-admin bootstrap is unavailable.");
    process.exit(1);
}

const { Pool } = pg;
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
let client;

const cleanupOrder = [
    "fines",
    "digital_purchases",
    "payments",
    "reservations",
    "subscriptions",
    "notifications",
    "auth_sessions",
    "otp_verifications",
    "audit_logs",
    "book_reviews",
    "librarian_invitations",
    "loans"
];

const expectedUserReferenceTables = new Set([
    "audit_logs",
    "auth_sessions",
    "book_reviews",
    "books",
    "digital_purchases",
    "fines",
    "loans",
    "librarian_invitations",
    "notifications",
    "otp_verifications",
    "payments",
    "reservations",
    "subscriptions"
]);

try {
    client = await pool.connect();
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout = '10s'");
    await client.query("SET LOCAL statement_timeout = '120s'");

    const references = await client.query(`
        SELECT table_name, column_name
        FROM (
            SELECT child.relname AS table_name,
                   child_column.attname AS column_name
            FROM pg_constraint fk
            JOIN pg_class child ON child.oid = fk.conrelid
            JOIN pg_namespace child_schema ON child_schema.oid = child.relnamespace
            JOIN LATERAL unnest(fk.conkey) WITH ORDINALITY AS child_key(attnum, position) ON TRUE
            JOIN pg_attribute child_column
              ON child_column.attrelid = child.oid AND child_column.attnum = child_key.attnum
            WHERE fk.contype = 'f'
              AND fk.confrelid = 'public.users'::regclass
              AND child_schema.nspname = 'public'
        ) user_references
        ORDER BY table_name, column_name
    `);

    const unexpected = [...new Set(references.rows
        .map(row => row.table_name)
        .filter(tableName => !expectedUserReferenceTables.has(tableName)))];
    if (unexpected.length) {
        throw new Error(`Cleanup stopped safely because unreviewed tables reference users: ${unexpected.join(", ")}.`);
    }

    const tables = new Set((await client.query(`
        SELECT tablename FROM pg_tables WHERE schemaname = 'public'
    `)).rows.map(row => row.tablename));

    const before = await client.query(`
        SELECT (SELECT COUNT(*) FROM public.users) AS users,
               (SELECT COUNT(*) FROM public.books) AS books,
               (SELECT COUNT(*) FROM public.book_copies) AS copies
    `);
    const catalogBefore = {
        books: Number(before.rows[0].books),
        copies: Number(before.rows[0].copies)
    };
    const deleted = {};

    // Keep book records, but remove creator/approver links to accounts being deleted.
    const bookUserColumns = references.rows
        .filter(row => row.table_name === "books")
        .map(row => row.column_name);
    if (bookUserColumns.length) {
        const assignments = bookUserColumns
            .map(column => `"${column.replaceAll('"', '""')}" = NULL`)
            .join(", ");
        await client.query(`UPDATE public.books SET ${assignments}`);
    }

    for (const tableName of cleanupOrder) {
        if (!tables.has(tableName)) continue;
        const result = await client.query(`DELETE FROM public."${tableName}"`);
        deleted[tableName] = result.rowCount;
    }

    // Once all loans and reservations are cleared, make checked-out/held copies available again.
    const resetCopies = await client.query(
        "UPDATE public.book_copies SET status = 'available' WHERE status IN ('issued', 'reserved')"
    );
    deleted.book_copies_reset_to_available = resetCopies.rowCount;

    const users = await client.query("DELETE FROM public.users");
    deleted.users = users.rowCount;

    const after = await client.query(`
        SELECT (SELECT COUNT(*) FROM public.users) AS users,
               (SELECT COUNT(*) FROM public.books) AS books,
               (SELECT COUNT(*) FROM public.book_copies) AS copies
    `);
    if (Number(after.rows[0].users) !== 0 ||
        Number(after.rows[0].books) !== catalogBefore.books ||
        Number(after.rows[0].copies) !== catalogBefore.copies) {
        throw new Error("Post-cleanup verification failed; the transaction will be rolled back.");
    }

    await client.query("COMMIT");
    console.log(JSON.stringify({
        result: "all accounts and account activity removed",
        preservedBooks: catalogBefore.books,
        preservedBookCopies: catalogBefore.copies,
        remainingUsers: 0,
        deleted
    }));
} catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    console.error(`Account cleanup was not committed: ${error.message}`);
    process.exitCode = 1;
} finally {
    client?.release();
    await pool.end();
}
