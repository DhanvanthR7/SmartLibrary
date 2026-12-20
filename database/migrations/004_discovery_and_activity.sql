-- Extra catalogue details and indexes for SmartLib discovery, waitlists,
-- notifications, and librarian-verified UPI fine payments.

ALTER TABLE books
    ADD COLUMN IF NOT EXISTS page_count INTEGER
    CHECK (page_count IS NULL OR page_count > 0);

CREATE INDEX IF NOT EXISTS notifications_user_created_idx
    ON notifications (user_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS reservations_one_active_user_book_idx
    ON reservations (user_id, book_id)
    WHERE status IN ('waiting', 'available');

CREATE UNIQUE INDEX IF NOT EXISTS payments_upi_transaction_id_idx
    ON payments (provider_payment_id)
    WHERE provider = 'upi' AND provider_payment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS payments_fine_pending_idx
    ON payments (status, created_at DESC)
    WHERE payment_type = 'fine';
