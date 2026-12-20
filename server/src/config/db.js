
import dotenv from "dotenv";
import pg from "pg";

dotenv.config();

const { Pool } = pg;

const pool = new Pool({
    connectionString: process.env.DATABASE_URL
});

pool.on("connect", () => {
    console.log("PostgreSQL connection established!");
});

pool.on("error", (error) => {
    console.error("Unexpected database error:", error);
});

export default pool;
