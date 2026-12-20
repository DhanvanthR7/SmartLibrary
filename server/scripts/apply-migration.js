import fs from "node:fs/promises";
import path from "node:path";
import pg from "pg";

const { Pool } = pg;
const migrationNames = process.argv.slice(2);

if (!migrationNames.length || migrationNames.some(name => !/^\d{3}_[a-z0-9_]+\.sql$/.test(name))) {
    console.error("Pass one or more migration filenames, for example 004_discovery_and_activity.sql.");
    process.exit(1);
}

if (!process.env.DATABASE_URL || process.env.DATABASE_URL.includes("[SENSITIVE]")) {
    console.error("DATABASE_URL is missing or redacted.");
    process.exit(1);
}

const migrations = await Promise.all(migrationNames.map(async name => ({
    name,
    sql: await fs.readFile(path.resolve("database", "migrations", name), "utf8")
})));
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

try {
    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        for (const migration of migrations) await client.query(migration.sql);
        await client.query("COMMIT");
        console.log(`Applied ${migrationNames.join(", ")}.`);
    } catch (error) {
        await client.query("ROLLBACK");
        throw error;
    } finally {
        client.release();
    }
} catch (error) {
    console.error(`Migration failed: ${error.message}`);
    process.exitCode = 1;
} finally {
    await pool.end();
}
