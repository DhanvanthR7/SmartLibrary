-- SmartLib per-tab bearer sessions.
-- Apply this migration to the existing SmartLib database before starting
-- the updated backend. It creates only session metadata and preserves app data.

CREATE TABLE IF NOT EXISTS auth_sessions (
    id UUID PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS auth_sessions_user_id_idx
    ON auth_sessions (user_id);

CREATE INDEX IF NOT EXISTS auth_sessions_expiry_idx
    ON auth_sessions (expires_at)
    WHERE revoked_at IS NULL;

-- Enforce case-insensitive unique email addresses. The existing database was
-- checked for duplicate non-null emails before adding this index.
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_unique_idx
    ON users (LOWER(email))
    WHERE email IS NOT NULL;

-- Index the existing lookup patterns used by catalogue, loans, OTPs, and fines.
CREATE INDEX IF NOT EXISTS book_copies_branch_status_book_idx
    ON book_copies (branch_id, status, book_id);

CREATE INDEX IF NOT EXISTS loans_user_request_date_idx
    ON loans (user_id, request_date DESC);

CREATE INDEX IF NOT EXISTS loans_copy_status_idx
    ON loans (copy_id, status);

CREATE INDEX IF NOT EXISTS fines_user_created_at_idx
    ON fines (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS otp_destination_purpose_created_at_idx
    ON otp_verifications (LOWER(destination), purpose, created_at DESC);
