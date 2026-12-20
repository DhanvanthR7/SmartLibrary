
import bcrypt from "bcrypt";
import pool from "./config/db.js";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";

async function createLibrarian() {
    const rl = createInterface({
        input: stdin,
        output: stdout
    });

    try {
        console.log("\n===== SMARTLIB LIBRARIAN SETUP =====\n");

        const fullName = (
            await rl.question("Librarian full name: ")
        ).trim();

        const email = (
            await rl.question("Librarian email: ")
        ).trim().toLowerCase();

        const password = await rl.question(
            "Choose a password (minimum 8 characters): "
        );

        if (!fullName || !email || password.length < 8) {
            throw new Error("Please enter valid details and an 8+ character password.");
        }

        // Find an active library branch
        const branchResult = await pool.query(
            `SELECT id, name
             FROM branches
             WHERE is_active = TRUE
             ORDER BY id
             LIMIT 1`
        );

        if (branchResult.rows.length === 0) {
            throw new Error("No active library branch found.");
        }

        const branch = branchResult.rows[0];

        // Check whether the email already exists
        const existing = await pool.query(
            `SELECT id
             FROM users
             WHERE LOWER(email) = $1`,
            [email]
        );

        if (existing.rows.length > 0) {
            throw new Error("This email is already registered.");
        }

        // Hash the password
        const passwordHash = await bcrypt.hash(password, 12);

        // Create librarian account
        const result = await pool.query(
            `INSERT INTO users
            (
                branch_id,
                full_name,
                email,
                password_hash,
                role,
                is_verified,
                is_active
            )
            VALUES ($1, $2, $3, $4, 'librarian', TRUE, TRUE)
            RETURNING id, full_name, email, role, branch_id`,
            [
                branch.id,
                fullName,
                email,
                passwordHash
            ]
        );

        const librarian = result.rows[0];

        console.log("\n================================");
        console.log("LIBRARIAN ACCOUNT CREATED!");
        console.log("================================");
        console.log("ID:", librarian.id);
        console.log("Name:", librarian.full_name);
        console.log("Email:", librarian.email);
        console.log("Role:", librarian.role);
        console.log("Branch:", branch.name);
        console.log("================================");

    } finally {
        rl.close();
        await pool.end();
    }
}

createLibrarian().catch(error => {
    console.error("\nLibrarian creation failed:", error.message);
    process.exitCode = 1;
});
