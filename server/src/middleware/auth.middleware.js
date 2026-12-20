
import jwt from "jsonwebtoken";
import pool from "../config/db.js";

export async function authenticate(req, res, next) {
    const authorization = req.get("authorization") || "";
    const token = authorization.match(/^Bearer\s+(\S+)$/i)?.[1];

    if (!token) {
        return res.status(401).json({
            success: false,
            message: "Please log in to continue."
        });
    }

    if (!process.env.JWT_SECRET) {
        return res.status(500).json({
            success: false,
            message: "Authentication is not configured."
        });
    }

    let decoded;

    try {
        decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (error) {
        return res.status(401).json({
            success: false,
            message: "Your session has expired. Please log in again."
        });
    }

    try {
        if (!decoded.sid) {
            return res.status(401).json({ success: false, message: "Your session is invalid. Please log in again." });
        }

        const result = await pool.query(
            `SELECT u.id, u.role, u.is_verified, u.is_active, s.id AS session_id
             FROM auth_sessions s
             JOIN users u ON u.id = s.user_id
             WHERE s.id = $1
               AND s.user_id = $2
               AND s.revoked_at IS NULL
               AND s.expires_at > NOW()
               AND u.is_verified = TRUE
               AND u.is_active = TRUE`,
            [decoded.sid, decoded.userId]
        );

        if (
            result.rows.length === 0 ||
            !result.rows[0].is_verified
        ) {
            return res.status(401).json({
                success: false,
                message: "Your account is not active."
            });
        }

        req.user = {
            id: result.rows[0].id,
            role: result.rows[0].role,
            sessionId: result.rows[0].session_id
        };

        return next();

    } catch (error) {
        console.error("Authentication error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Unable to authenticate your account."
        });
    }
}


export function requireRole(...allowedRoles) {
    return (req, res, next) => {
        if (!req.user || !allowedRoles.includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                message: "You do not have permission to perform this action."
            });
        }

        next();
    };
}
