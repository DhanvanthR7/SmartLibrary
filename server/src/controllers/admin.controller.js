import { createHash, randomBytes } from "node:crypto";
import pool from "../config/db.js";
import { EmailDeliveryError, sendLibrarianRegistrationInvite } from "../services/email.service.js";

const hashToken = value => createHash("sha256").update(value).digest("hex");
const validEmail = value => typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
const migrationRequired = error => error.code === "42P01";

export async function listLibrarians(req, res) {
    try {
        const result = await pool.query(
            `SELECT id, full_name, email, role, is_active, is_verified, created_at
             FROM users
             WHERE role IN ('librarian', 'admin', 'super_admin')
             ORDER BY role DESC, full_name ASC`
        );
        return res.json({ success: true, users: result.rows });
    } catch (error) {
        console.error("Admin librarian list error:", error.message);
        return res.status(500).json({ success: false, message: "Unable to load librarian accounts." });
    }
}

export async function listStudents(req, res) {
    const limitValue = Number.parseInt(req.query.limit, 10);
    const offsetValue = Number.parseInt(req.query.offset, 10);
    const limit = Number.isInteger(limitValue) ? Math.min(Math.max(limitValue, 1), 100) : 50;
    const offset = Number.isInteger(offsetValue) ? Math.max(offsetValue, 0) : 0;
    const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 120) : "";
    const pattern = `%${search}%`;

    try {
        const [countResult, studentResult] = await Promise.all([
            pool.query(
                `SELECT COUNT(*)::INTEGER AS total
                 FROM users
                 WHERE role = 'student'
                   AND ($1 = '' OR full_name ILIKE $2 OR email ILIKE $2)`,
                [search, pattern]
            ),
            pool.query(
                `SELECT id, full_name, email, is_verified, is_active, created_at
                 FROM users
                 WHERE role = 'student'
                   AND ($1 = '' OR full_name ILIKE $2 OR email ILIKE $2)
                 ORDER BY created_at DESC, id DESC
                 LIMIT $3 OFFSET $4`,
                [search, pattern, limit, offset]
            )
        ]);
        return res.json({
            success: true,
            students: studentResult.rows,
            total: countResult.rows[0].total,
            limit,
            offset
        });
    } catch (error) {
        console.error("Admin student list error:", error.message);
        return res.status(500).json({ success: false, message: "Unable to load student accounts." });
    }
}

export async function listInvitations(req, res) {
    try {
        const result = await pool.query(
            `SELECT i.id, i.email, i.created_at, i.expires_at, i.used_at, i.revoked_at,
                    u.full_name AS created_by_name
             FROM librarian_invitations i
             JOIN users u ON u.id = i.created_by
             ORDER BY i.created_at DESC
             LIMIT 100`
        );
        return res.json({ success: true, invitations: result.rows });
    } catch (error) {
        console.error("Admin invitation list error:", error.message);
        if (migrationRequired(error)) return res.status(503).json({ success: false, code: "MIGRATION_REQUIRED", message: "Apply database migration 005_account_recovery_and_invites.sql to enable invitation management." });
        return res.status(500).json({ success: false, message: "Unable to load invitations." });
    }
}

export async function createInvitation(req, res) {
    if (!validEmail(req.body?.email)) {
        return res.status(400).json({ success: false, message: "Enter a valid librarian email address." });
    }

    const email = req.body.email.trim().toLowerCase();
    const code = randomBytes(24).toString("base64url");
    const tokenHash = hashToken(code);
    let invitationId;
    const client = await pool.connect();

    try {
        await client.query("BEGIN");
        const existing = await client.query(
            `SELECT id FROM users WHERE LOWER(email) = $1 AND is_active = TRUE`,
            [email]
        );
        if (existing.rows.length) {
            await client.query("ROLLBACK");
            return res.status(409).json({ success: false, message: "An active account already uses that email." });
        }
        await client.query(
            `UPDATE librarian_invitations
             SET revoked_at = NOW()
             WHERE LOWER(email) = $1 AND used_at IS NULL AND revoked_at IS NULL`,
            [email]
        );
        const result = await client.query(
            `INSERT INTO librarian_invitations (email, token_hash, created_by, expires_at)
             VALUES ($1, $2, $3, NOW() + INTERVAL '7 days')
             RETURNING id`,
            [email, tokenHash, req.user.id]
        );
        invitationId = result.rows[0].id;
        await client.query("COMMIT");
    } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        console.error("Admin invitation create error:", error.message);
        if (migrationRequired(error)) return res.status(503).json({ success: false, code: "MIGRATION_REQUIRED", message: "Apply database migration 005_account_recovery_and_invites.sql to enable invitations." });
        return res.status(500).json({ success: false, message: "Unable to create this invitation." });
    } finally {
        client.release();
    }

    try {
        await sendLibrarianRegistrationInvite(email, code);
        return res.status(201).json({ success: true, message: `A single-use invitation was emailed to ${email}.` });
    } catch (error) {
        await pool.query("UPDATE librarian_invitations SET revoked_at = NOW() WHERE id = $1", [invitationId]).catch(() => {});
        if (error instanceof EmailDeliveryError) {
            return res.status(503).json({ success: false, message: "The invitation could not be emailed; it has been revoked. Check the mail settings and try again." });
        }
        console.error("Admin invitation delivery error:", error.message);
        return res.status(500).json({ success: false, message: "The invitation could not be delivered." });
    }
}

export async function revokeInvitation(req, res) {
    if (!/^[1-9]\d*$/.test(String(req.params.id))) {
        return res.status(400).json({ success: false, message: "Invalid invitation." });
    }
    try {
        const result = await pool.query(
            `UPDATE librarian_invitations
             SET revoked_at = NOW()
             WHERE id = $1 AND used_at IS NULL AND revoked_at IS NULL
             RETURNING id`,
            [req.params.id]
        );
        if (!result.rowCount) return res.status(404).json({ success: false, message: "Active invitation not found." });
        return res.json({ success: true, message: "Invitation revoked." });
    } catch (error) {
        console.error("Admin invitation revoke error:", error.message);
        if (migrationRequired(error)) return res.status(503).json({ success: false, code: "MIGRATION_REQUIRED", message: "Apply database migration 005_account_recovery_and_invites.sql to enable invitation management." });
        return res.status(500).json({ success: false, message: "Unable to revoke this invitation." });
    }
}

export async function setLibrarianStatus(req, res) {
    const userId = String(req.params.id);
    const isActive = req.body?.isActive;
    if (!/^[1-9]\d*$/.test(userId) || typeof isActive !== "boolean") {
        return res.status(400).json({ success: false, message: "Provide a valid librarian and account status." });
    }
    if (Number(userId) === Number(req.user.id)) {
        return res.status(400).json({ success: false, message: "You cannot deactivate your own admin account." });
    }
    try {
        const client = await pool.connect();
        try {
            await client.query("BEGIN");
            const result = await client.query(
                `UPDATE users SET is_active = $1, updated_at = NOW()
                 WHERE id = $2 AND role = 'librarian'
                 RETURNING id, full_name, email, is_active`,
                [isActive, userId]
            );
            if (!result.rowCount) {
                await client.query("ROLLBACK");
                return res.status(404).json({ success: false, message: "Librarian account not found." });
            }
            if (!isActive) {
                await client.query("UPDATE auth_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL", [userId]);
            }
            await client.query("COMMIT");
            return res.json({ success: true, user: result.rows[0], message: isActive ? "Librarian account enabled." : "Librarian account disabled and sessions revoked." });
        } catch (error) {
            await client.query("ROLLBACK").catch(() => {});
            throw error;
        } finally {
            client.release();
        }
    } catch (error) {
        console.error("Admin account status error:", error.message);
        return res.status(500).json({ success: false, message: "Unable to update this librarian account." });
    }
}
