
import bcrypt from "bcrypt";
import { createHash, randomInt, randomUUID, timingSafeEqual } from "crypto";
import jwt from "jsonwebtoken";
import pool from "../config/db.js";
import { EmailDeliveryError, sendOtpEmail, sendPasswordResetEmail } from "../services/email.service.js";

// ==========================================
// 1. STUDENT REGISTRATION
// ==========================================

export async function register(req, res) {
    const { fullName, email, phone, password } = req.body;

    if (!fullName || !email || !password) {
        return res.status(400).json({
            success: false,
            message: "Name, email and password are required."
        });
    }

    if (
        typeof password !== "string" ||
        password.length < 8
    ) {
        return res.status(400).json({
            success: false,
            message: "Password must contain at least 8 characters."
        });
    }

    const normalizedEmail = String(email).trim().toLowerCase();

    if (
        !normalizedEmail || normalizedEmail.length > 255 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) ||
        String(fullName).trim().length > 200
    ) {
        return res.status(400).json({
            success: false,
            message: "Valid name and email are required."
        });
    }

    let client;
    let transactionStarted = false;
    let pendingOtpId = null;

    try {
        client = await pool.connect();

        await client.query("BEGIN");
        transactionStarted = true;

        const existing = await client.query(
            `SELECT id, full_name, email, password_hash, is_verified
             FROM users
             WHERE LOWER(email) = $1`,
            [normalizedEmail]
        );

        let user;
        let isResumingRegistration = false;

        if (existing.rows.length > 0) {
            const pendingUser = existing.rows[0];
            const passwordMatches = !pendingUser.is_verified &&
                await bcrypt.compare(password, pendingUser.password_hash);

            if (!passwordMatches) {
                await client.query("ROLLBACK");
                transactionStarted = false;

                return res.status(409).json({
                    success: false,
                    message: "This email is already registered."
                });
            }

            user = pendingUser;
            isResumingRegistration = true;
        } else {
            const passwordHash = await bcrypt.hash(password, 12);

            const userResult = await client.query(
                `INSERT INTO users
                (full_name, email, phone, password_hash, role, is_verified)
                VALUES ($1, $2, $3, $4, 'student', FALSE)
                RETURNING id, full_name, email, password_hash, is_verified`,
                [
                    String(fullName).trim(),
                    normalizedEmail,
                    phone || null,
                    passwordHash
                ]
            );

            user = userResult.rows[0];
        }

        const otp = randomInt(100000, 1000000).toString();
        const otpHash = await bcrypt.hash(otp, 10);

        const otpResult = await client.query(
            `INSERT INTO otp_verifications
            (user_id, destination, otp_hash, purpose, expires_at)
            VALUES ($1, $2, $3, 'registration',
            NOW() + INTERVAL '5 minutes')
            RETURNING id`,
            [user.id, normalizedEmail, otpHash]
        );
        pendingOtpId = otpResult.rows[0].id;

        await client.query("COMMIT");
        transactionStarted = false;

        await sendOtpEmail(normalizedEmail, otp);

        return res.status(201).json({
            success: true,
            message: isResumingRegistration
                ? "Your account is awaiting verification. A new code has been sent to your email."
                : "Registration started. Check your email for the OTP.",
            user: {
                id: user.id,
                fullName: user.full_name,
                email: user.email
            }
        });

    } catch (error) {
        if (transactionStarted && client) {
            await client.query("ROLLBACK").catch(() => {});
        }

        if (error instanceof EmailDeliveryError) {
            if (pendingOtpId && client) {
                await client.query(
                    "DELETE FROM otp_verifications WHERE id = $1",
                    [pendingOtpId]
                ).catch(() => {});
            }

            console.error("Registration verification email could not be sent.");
            return res.status(503).json({
                success: false,
                message: "We couldn't send the verification email. Your details are saved safely; submit the registration again to request a fresh code."
            });
        }

        if (error.code === "23505") {
            return res.status(409).json({ success: false, message: "This email is already registered." });
        }

        console.error("Registration error:", error);

        return res.status(500).json({
            success: false,
            message: "Registration could not be completed."
        });

    } finally {
        client?.release();
    }
}


// ==========================================
// 2. VERIFY REGISTRATION OTP
// ==========================================

export async function verifyRegistrationOtp(req, res) {
    const { email, otp } = req.body;

    if (!email || !otp) {
        return res.status(400).json({
            success: false,
            message: "Email and OTP are required."
        });
    }

    const normalizedEmail = String(email).trim().toLowerCase();

    let client;
    let transactionStarted = false;

    try {
        client = await pool.connect();

        await client.query("BEGIN");
        transactionStarted = true;

        const result = await client.query(
            `SELECT o.id, o.user_id, o.otp_hash, o.attempts
             FROM otp_verifications o
             JOIN users u ON u.id = o.user_id
             WHERE LOWER(o.destination) = $1
             AND o.purpose = 'registration'
             AND o.verified_at IS NULL
             AND o.expires_at > NOW()
             AND u.is_verified = FALSE
             ORDER BY o.created_at DESC
             LIMIT 1
             FOR UPDATE OF o`,
            [normalizedEmail]
        );

        if (result.rows.length === 0) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            return res.status(400).json({
                success: false,
                message: "OTP expired or not found. Please register again."
            });
        }

        const record = result.rows[0];

        if (record.attempts >= 5) {
            await client.query("ROLLBACK");
            transactionStarted = false;

            return res.status(429).json({
                success: false,
                message: "Too many attempts. Please request a new OTP."
            });
        }

        const isValid = await bcrypt.compare(
            String(otp),
            record.otp_hash
        );

        if (!isValid) {
            await client.query(
                `UPDATE otp_verifications
                 SET attempts = attempts + 1
                 WHERE id = $1`,
                [record.id]
            );

            await client.query("COMMIT");
            transactionStarted = false;

            return res.status(400).json({
                success: false,
                message: "Incorrect OTP."
            });
        }

        await client.query(
            `UPDATE users
             SET is_verified = TRUE, updated_at = NOW()
             WHERE id = $1`,
            [record.user_id]
        );

        await client.query(
            `UPDATE otp_verifications
             SET verified_at = NOW()
             WHERE id = $1`,
            [record.id]
        );
        const inviteTable = await client.query("SELECT to_regclass('public.librarian_invitations') IS NOT NULL AS available");
        if (inviteTable.rows[0].available) {
            await client.query(
                `UPDATE librarian_invitations SET used_at = NOW()
                 WHERE claimed_user_id = $1 AND used_at IS NULL AND revoked_at IS NULL`,
                [record.user_id]
            );
        }

        await client.query("COMMIT");
        transactionStarted = false;

        return res.json({
            success: true,
            message: "Email verified! Your SmartLib account is active."
        });

    } catch (error) {
        if (transactionStarted && client) {
            await client.query("ROLLBACK").catch(() => {});
        }

        console.error("OTP verification error:", error);

        return res.status(500).json({
            success: false,
            message: "OTP verification failed."
        });

    } finally {
        client?.release();
    }
}


// ==========================================
// 3. STUDENT LOGIN
// ==========================================

export async function login(req, res) {
    const { email, password } = req.body;

    if (!email || !password) {
        return res.status(400).json({
            success: false,
            message: "Email and password are required."
        });
    }

    try {
        const normalizedEmail = String(email).trim().toLowerCase();

        const result = await pool.query(
            `SELECT id, full_name, email, password_hash,
                    role, is_verified, is_active
             FROM users
             WHERE LOWER(email) = $1`,
            [normalizedEmail]
        );

        if (result.rows.length === 0) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password."
            });
        }

        const user = result.rows[0];

        const passwordValid = await bcrypt.compare(
            password,
            user.password_hash
        );

        if (!passwordValid) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password."
            });
        }

        if (!user.is_verified) {
            return res.status(403).json({
                success: false,
                message: "Please verify your email first."
            });
        }

        if (!user.is_active) {
            return res.status(403).json({
                success: false,
                message: "This account is inactive. Contact your library administrator."
            });
        }

        if (!process.env.JWT_SECRET) {
            return res.status(500).json({
                success: false,
                message: "Authentication is not configured."
            });
        }

        const sessionId = randomUUID();
        const token = jwt.sign(
            { userId: user.id, sid: sessionId },
            process.env.JWT_SECRET,
            { expiresIn: "1h", subject: String(user.id) }
        );

        await pool.query(
            `INSERT INTO auth_sessions (id, user_id, expires_at)
             VALUES ($1, $2, NOW() + INTERVAL '1 hour')`,
            [sessionId, user.id]
        );

        return res.json({
            success: true,
            message: "Login successful!",
            token,
            user: {
                id: user.id,
                fullName: user.full_name,
                email: user.email,
                role: user.role
            }
        });

    } catch (error) {
        console.error("Login error:", error);

        return res.status(500).json({
            success: false,
            message: "Login could not be completed."
        });
    }
}

export async function requestPasswordReset(req, res) {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (!email || email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ success: false, message: "Enter the email address on your account." });
    }

    let client;
    let otpId;
    try {
        client = await pool.connect();
        const userResult = await client.query(
            "SELECT id FROM users WHERE LOWER(email) = $1 AND is_verified = TRUE AND is_active = TRUE",
            [email]
        );
        if (userResult.rows.length) {
            const otp = randomInt(100000, 1000000).toString();
            const otpHash = await bcrypt.hash(otp, 10);
            const insert = await client.query(
                `INSERT INTO otp_verifications (user_id, destination, otp_hash, purpose, expires_at)
                 VALUES ($1, $2, $3, 'password_reset', NOW() + INTERVAL '5 minutes')
                 RETURNING id`,
                [userResult.rows[0].id, email, otpHash]
            );
            otpId = insert.rows[0].id;
            try {
                await sendPasswordResetEmail(email, otp);
            } catch (error) {
                await client.query("DELETE FROM otp_verifications WHERE id = $1", [otpId]).catch(() => {});
                if (!(error instanceof EmailDeliveryError)) throw error;
            }
        }
        return res.json({ success: true, message: "If an active account uses that email, a password reset code has been sent." });
    } catch (error) {
        console.error("Password reset request error:", error.message);
        return res.json({ success: true, message: "If an active account uses that email, a password reset code has been sent." });
    } finally {
        client?.release();
    }
}

export async function completePasswordReset(req, res) {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const otp = typeof req.body?.otp === "string" ? req.body.otp.trim() : "";
    const newPassword = req.body?.newPassword;
    if (!email || !/^\d{6}$/.test(otp) || typeof newPassword !== "string" || newPassword.length < 8 || newPassword.length > 128) {
        return res.status(400).json({ success: false, message: "Enter your email, six-digit code, and a password of at least 8 characters." });
    }

    let client;
    let transactionStarted = false;
    try {
        client = await pool.connect();
        await client.query("BEGIN");
        transactionStarted = true;
        const result = await client.query(
            `SELECT o.id, o.user_id, o.otp_hash, o.attempts
             FROM otp_verifications o
             JOIN users u ON u.id = o.user_id
             WHERE LOWER(o.destination) = $1 AND o.purpose = 'password_reset'
               AND o.verified_at IS NULL AND o.expires_at > NOW()
               AND u.is_verified = TRUE AND u.is_active = TRUE
             ORDER BY o.created_at DESC LIMIT 1 FOR UPDATE OF o`,
            [email]
        );
        const record = result.rows[0];
        if (!record || record.attempts >= 5) {
            await client.query("ROLLBACK");
            transactionStarted = false;
            return res.status(400).json({ success: false, message: "That reset code is invalid or expired. Request a new one." });
        }
        if (!(await bcrypt.compare(otp, record.otp_hash))) {
            await client.query("UPDATE otp_verifications SET attempts = attempts + 1 WHERE id = $1", [record.id]);
            await client.query("COMMIT");
            transactionStarted = false;
            return res.status(400).json({ success: false, message: "That reset code is invalid or expired. Request a new one." });
        }

        const passwordHash = await bcrypt.hash(newPassword, 12);
        await client.query("UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2", [passwordHash, record.user_id]);
        await client.query("UPDATE auth_sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL", [record.user_id]);
        await client.query("UPDATE otp_verifications SET verified_at = NOW() WHERE id = $1", [record.id]);
        await client.query("COMMIT");
        transactionStarted = false;
        return res.json({ success: true, message: "Password updated. Sign in with your new password." });
    } catch (error) {
        if (transactionStarted && client) await client.query("ROLLBACK").catch(() => {});
        console.error("Password reset completion error:", error.message);
        return res.status(500).json({ success: false, message: "Password reset could not be completed." });
    } finally {
        client?.release();
    }
}


// ==========================================
// 5. GET CURRENT LOGGED-IN USER
// ==========================================

export async function getCurrentUser(req, res) {
    try {
        const result = await pool.query(
            `SELECT id, full_name, email, role
             FROM users
             WHERE id = $1 AND is_verified = TRUE AND is_active = TRUE`,
            [req.user.id]
        );

        if (result.rows.length === 0) {
            return res.status(401).json({
                success: false,
                message: "User account not found."
            });
        }

        const user = result.rows[0];

        return res.json({
            success: true,
            user: {
                id: user.id,
                fullName: user.full_name,
                email: user.email,
                role: user.role
            }
        });

    } catch (error) {
        console.error("Session error:", error);

        return res.status(500).json({
            success: false,
            message: "Unable to check your session."
        });
    }
}


// ==========================================
// 6. LOGOUT
// ==========================================

export async function logout(req, res) {
    try {
        await pool.query(
            `UPDATE auth_sessions
             SET revoked_at = NOW()
             WHERE id = $1 AND revoked_at IS NULL`,
            [req.user.sessionId]
        );
    } catch (error) {
        console.error("Logout error:", error.message);
        return res.status(500).json({ success: false, message: "Unable to log out this session." });
    }

    return res.json({
        success: true,
        message: "Logged out successfully."
    });
}


// ==========================================
// 7. LIBRARIAN REGISTRATION
// ==========================================

export async function registerLibrarian(req, res) {
    const { fullName, email, phone, password, inviteCode } = req.body;

    if (!fullName || !email || !password || !inviteCode) {
        return res.status(400).json({
            success: false,
            message: "All required fields must be completed."
        });
    }

    if (
        typeof password !== "string" ||
        password.length < 8
    ) {
        return res.status(400).json({
            success: false,
            message: "Password must contain at least 8 characters."
        });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || normalizedEmail.length > 255 || String(fullName).trim().length > 200) {
        return res.status(400).json({ success: false, message: "Enter a valid name and email address." });
    }
    const adminEmail = String(process.env.LIBRARIAN_ADMIN_EMAIL || "").trim().toLowerCase();
    const configuredInviteCode = process.env.LIBRARIAN_INVITE_CODE || "";
    const suppliedCode = Buffer.from(String(inviteCode));
    const expectedCode = Buffer.from(configuredInviteCode);
    const bootstrapInvite = Boolean(
        adminEmail && normalizedEmail === adminEmail && expectedCode.length > 0 &&
        suppliedCode.length === expectedCode.length && timingSafeEqual(suppliedCode, expectedCode)
    );
    const accountRole = bootstrapInvite ? "super_admin" : "librarian";

    if (!String(fullName).trim()) {
        return res.status(400).json({
            success: false,
            message: "Full name is required."
        });
    }

    let client;
    let transactionStarted = false;
    let pendingOtpId = null;

    try {
        client = await pool.connect();

        await client.query("BEGIN");
        transactionStarted = true;

        const existing = await client.query(
            `SELECT id, full_name, email, password_hash, is_verified, role
             FROM users
             WHERE LOWER(email) = $1`,
            [normalizedEmail]
        );

        let individualInvitation = null;
        if (!bootstrapInvite) {
            const invitation = await client.query(
                `SELECT id FROM librarian_invitations
                 WHERE LOWER(email) = $1 AND token_hash = $2
                   AND used_at IS NULL AND revoked_at IS NULL AND expires_at > NOW()
                   AND (claimed_user_id IS NULL OR claimed_user_id = $3)
                 FOR UPDATE`,
                [normalizedEmail, createHash("sha256").update(String(inviteCode)).digest("hex"), existing.rows[0]?.id || null]
            );
            individualInvitation = invitation.rows[0];
            if (!individualInvitation) {
                await client.query("ROLLBACK");
                transactionStarted = false;
                return res.status(403).json({ success: false, message: "This invitation is invalid, expired, already used, or addressed to another email." });
            }
        }

        let user;
        if (existing.rows.length > 0) {
            const pendingUser = existing.rows[0];
            const passwordMatches = !pendingUser.is_verified &&
                ["librarian", "admin", "super_admin"].includes(pendingUser.role) &&
                await bcrypt.compare(password, pendingUser.password_hash);

            if (!passwordMatches) {
                await client.query("ROLLBACK");
                transactionStarted = false;
                return res.status(409).json({ success: false, message: "This email is already registered." });
            }

            user = pendingUser;
            await client.query(
                `UPDATE users
                 SET full_name = $1, phone = $2, role = $3, updated_at = NOW()
                 WHERE id = $4`,
                [String(fullName).trim(), phone || null, accountRole, user.id]
            );
            await client.query(
                `DELETE FROM otp_verifications
                 WHERE user_id = $1 AND purpose = 'registration' AND verified_at IS NULL`,
                [user.id]
            );
        } else {
            const branchResult = await client.query(
                `SELECT id
                 FROM branches
                 WHERE is_active = TRUE
                 ORDER BY id
                 LIMIT 1`
            );

            if (branchResult.rows.length === 0) {
                await client.query("ROLLBACK");
                transactionStarted = false;

                return res.status(400).json({
                    success: false,
                    message: "No active library branch is available."
                });
            }

            const passwordHash = await bcrypt.hash(password, 12);

            const userResult = await client.query(
                `INSERT INTO users
                (
                    branch_id,
                    full_name,
                    email,
                    phone,
                    password_hash,
                    role,
                    is_verified,
                    is_active
                )
                VALUES ($1, $2, $3, $4, $5, $6, FALSE, TRUE)
                RETURNING id, full_name, email`,
                [
                    branchResult.rows[0].id,
                    String(fullName).trim(),
                    normalizedEmail,
                    phone || null,
                    passwordHash,
                    accountRole
                ]
            );
            user = userResult.rows[0];
        }

        if (individualInvitation) {
            const claim = await client.query(
                `UPDATE librarian_invitations SET claimed_user_id = $1
                 WHERE id = $2 AND (claimed_user_id IS NULL OR claimed_user_id = $1)
                   AND used_at IS NULL AND revoked_at IS NULL AND expires_at > NOW()`,
                [user.id, individualInvitation.id]
            );
            if (!claim.rowCount) throw new Error("Invitation could not be claimed.");
        }

        const otp = randomInt(100000, 1000000).toString();
        const otpHash = await bcrypt.hash(otp, 10);

        const otpResult = await client.query(
            `INSERT INTO otp_verifications
            (user_id, destination, otp_hash, purpose, expires_at)
            VALUES ($1, $2, $3, 'registration',
                    NOW() + INTERVAL '5 minutes')
            RETURNING id`,
            [user.id, normalizedEmail, otpHash]
        );
        pendingOtpId = otpResult.rows[0].id;

        await client.query("COMMIT");
        transactionStarted = false;

        await sendOtpEmail(normalizedEmail, otp);

        return res.status(201).json({
            success: true,
            message: "Librarian registration started. Verify your email using the OTP.",
            user: {
                id: user.id,
                fullName: user.full_name,
                email: user.email,
                role: accountRole
            }
        });

    } catch (error) {
        if (transactionStarted && client) {
            await client.query("ROLLBACK").catch(() => {});
        }

        if (error instanceof EmailDeliveryError) {
            if (pendingOtpId && client) {
                await client.query(
                    "DELETE FROM otp_verifications WHERE id = $1",
                    [pendingOtpId]
                ).catch(() => {});
            }
            console.error("Librarian verification email could not be sent.");
            return res.status(503).json({
                success: false,
                message: "We couldn't send the verification email. Your details are saved; submit the same registration again to request a fresh code."
            });
        }

        if (error.code === "23505") {
            return res.status(409).json({ success: false, message: "This email is already registered." });
        }

        console.error("Librarian registration error:", error);

        return res.status(500).json({
            success: false,
            message: "Librarian registration could not be completed."
        });

    } finally {
        client?.release();
    }
}

