import express from "express";
import rateLimit from "express-rate-limit";
import pool from "../config/db.js";
import {
    createInvitation,
    listInvitations,
    listLibrarians,
    listStudents,
    revokeInvitation,
    setLibrarianStatus
} from "../controllers/admin.controller.js";
import { authenticate, requireRole } from "../middleware/auth.middleware.js";

const router = express.Router();
const invitationLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: "Too many invitations. Try again later." }
});

let invitationSchemaSetup;
async function ensureInvitationSchema(req, res, next) {
    if (!invitationSchemaSetup) {
        invitationSchemaSetup = (async () => {
            await pool.query(
                `CREATE TABLE IF NOT EXISTS librarian_invitations (
                    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
                    email VARCHAR(255) NOT NULL,
                    token_hash CHAR(64) NOT NULL UNIQUE,
                    created_by BIGINT NOT NULL REFERENCES users(id),
                    claimed_user_id BIGINT REFERENCES users(id),
                    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                    expires_at TIMESTAMPTZ NOT NULL,
                    used_at TIMESTAMPTZ,
                    revoked_at TIMESTAMPTZ,
                    CONSTRAINT librarian_invitations_expiry_check CHECK (expires_at > created_at)
                )`
            );
            await pool.query(
                `CREATE UNIQUE INDEX IF NOT EXISTS librarian_invitations_email_active_idx
                 ON librarian_invitations (LOWER(email), expires_at DESC)
                 WHERE used_at IS NULL AND revoked_at IS NULL`
            );
            await pool.query(
                `CREATE INDEX IF NOT EXISTS librarian_invitations_creator_idx
                 ON librarian_invitations (created_by, created_at DESC)`
            );
        })().catch(error => {
            invitationSchemaSetup = null;
            throw error;
        });
    }
    try {
        await invitationSchemaSetup;
        return next();
    } catch (error) {
        console.error("Admin invitation schema setup failed:", error.message);
        return res.status(503).json({ success: false, message: "Admin invitations are temporarily unavailable. Check database access and try again." });
    }
}

router.use(authenticate, requireRole("super_admin"), ensureInvitationSchema);
router.get("/users", listLibrarians);
router.get("/students", listStudents);
router.patch("/users/:id/status", setLibrarianStatus);
router.get("/invitations", listInvitations);
router.post("/invitations", invitationLimiter, createInvitation);
router.delete("/invitations/:id", revokeInvitation);

export default router;
