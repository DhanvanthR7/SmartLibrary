import fs from "node:fs/promises";
import path from "node:path";
import pg from "pg";

if (process.env.SMARTLIB_RUN_PRODUCTION_MIGRATIONS !== "true") {
    process.exit(0);
}

if (!process.env.DATABASE_URL) {
    console.error("Production migration requested, but DATABASE_URL is unavailable.");
    process.exit(1);
}

const { Pool } = pg;
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
let client;

try {
    client = await pool.connect();
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout = '10s'");
    await client.query("SET LOCAL statement_timeout = '60s'");

    const duplicates = await client.query(`
        SELECT
            (SELECT COUNT(*) FROM (
                SELECT user_id, book_id
                FROM reservations
                WHERE status IN ('waiting', 'available')
                GROUP BY user_id, book_id
                HAVING COUNT(*) > 1
            ) active_reservation_duplicates) AS reservations,
            (SELECT COUNT(*) FROM (
                SELECT provider_payment_id
                FROM payments
                WHERE provider = 'upi' AND provider_payment_id IS NOT NULL
                GROUP BY provider_payment_id
                HAVING COUNT(*) > 1
            ) upi_reference_duplicates) AS payment_references
    `);

    const reservationDuplicates = Number(duplicates.rows[0].reservations);
    const paymentDuplicates = Number(duplicates.rows[0].payment_references);
    if (reservationDuplicates || paymentDuplicates) {
        throw new Error(
            `Migration stopped safely: found ${reservationDuplicates} duplicate active reservation groups and ${paymentDuplicates} duplicate UPI reference groups.`
        );
    }

    const migrationPath = path.resolve("database", "migrations", "004_discovery_and_activity.sql");
    const migrationSql = await fs.readFile(migrationPath, "utf8");
    await client.query(migrationSql);
    await client.query("COMMIT");
    console.log("SmartLib migration 004 applied successfully.");
} catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    console.error(`SmartLib migration 004 was not applied: ${error.message}`);
    process.exitCode = 1;
} finally {
    client?.release();
    await pool.end();
}
