# SmartLib database migrations

## Create a new hosted database

For a brand-new production PostgreSQL database, apply these files in order:

1. `000_initial_schema.sql` creates the tables, indexes, and constraints from
   the local SmartLib schema. It contains no table rows; only run it against an
   empty database.
2. `001_auth_sessions.sql` adds the revocable per-tab session schema and
   case-insensitive email index. It is safe to apply after `000`.
3. `002_seed_public_catalog.sql` adds the active branch, 27 approved catalogue
   titles, and their 51 copy records. It contains no student or loan data.
4. `003_catalog_covers_and_stock.sql` adds the book covers and stock copy
   counts used by the public catalogue.
5. `004_discovery_and_activity.sql` adds optional page counts and indexes for
   notifications, waitlists, and payment review.
6. `005_account_recovery_and_invites.sql` adds email-bound librarian invites.

Existing local users, password hashes, loans, fines, and OTP records are not
moved. Do not restore a full database dump to a public hosting provider without
explicitly planning and authorizing that personal-data migration.

## Update an existing SmartLib database

Do not run `000_initial_schema.sql` or `002_seed_public_catalog.sql` against a
database that already contains SmartLib users or books. Apply the following
only when its feature is missing:

- `001_auth_sessions.sql` adds revocable login sessions.
- `003_catalog_covers_and_stock.sql` updates the public book covers and fills
  any missing catalogue copies.
- `004_discovery_and_activity.sql` adds optional page counts and supporting
  indexes for notifications, waitlists, and payment review.
- `005_account_recovery_and_invites.sql` adds hashed, single-use librarian
  invitations. Password-reset codes use the existing OTP table.

`003` can be repeated safely. `004` is idempotent for databases without
duplicate active reservations or duplicate UPI transaction references. The
server can return books without page counts before `004` is applied; page-count
values cannot be stored until that migration has run.

The updated server stores each login as a revocable session so each browser tab
can use an independent bearer token. Before starting the updated server:

1. Open pgAdmin and connect to the PostgreSQL database configured by the
   server's `DATABASE_URL`.
2. Open that database's Query Tool.
3. Open and run `001_auth_sessions.sql`.
4. Confirm that the `auth_sessions` table and its indexes were created.
5. Start the backend and frontend as usual.

The migration adds session metadata, a case-insensitive unique index for user
emails, and lookup indexes for copies, loans, fines, and OTPs. I checked the
current database and found no duplicate email addresses, so the unique index
should apply cleanly. It does not update or delete existing users, books, loans,
or OTP records. Existing cookie sessions are not migrated; users will need to
sign in again after deploying the new authentication flow.

Access tokens expire after one hour. Logging out revokes only the token for the
current tab. Each tab keeps its token in its own `sessionStorage` and sends it
as a bearer token on API requests.
