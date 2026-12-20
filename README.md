# SmartLib

SmartLib is a React and Express library portal backed by PostgreSQL. Students
can browse books and request physical copies. Library staff can manage their
branch's book records, approve requests, issue copies, and record returns.

## First-time setup

### 1. Configure the existing PostgreSQL database

Use the database already configured in `server/.env`; do not reset it. Before
starting the updated server, apply
[`database/migrations/001_auth_sessions.sql`](database/migrations/001_auth_sessions.sql)
to that database. The migration adds per-tab session records and a case-
insensitive unique email index. The current database was checked and has no
duplicate email groups. Migration instructions are in
[`database/migrations/README.md`](database/migrations/README.md).

### 2. Configure the backend

If `server/.env` does not exist, copy `server/.env.example` to `server/.env`.
If it already exists, keep it and add any missing settings from the example. Set
`DATABASE_URL`, `JWT_SECRET`, and `LIBRARIAN_INVITE_CODE`. Generate a JWT secret
with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Set the SMTP variables in `server/.env` to deliver OTPs by email. The server
does not print OTPs to its terminal when email delivery is unavailable.

In a terminal:

```powershell
cd server
npm install
npm run dev
```

### 3. Start the frontend

Copy `client/.env.example` to `client/.env` if the API is not at the default
address. Then run:

```powershell
cd client
npm install
npm run dev
```

Open `http://localhost:5173`.

## Publish with HTTPS

The deployment setup targets a personal Vercel Hobby project and a Neon
PostgreSQL database. Vercel supplies an HTTPS `vercel.app` address; a custom
domain is optional. Create a Neon project and a Vercel project under accounts
you control, then link this folder with the Vercel CLI. Vercel Hobby is limited
to personal, non-commercial use.

### Prepare the production database

Create a new Neon database, then apply these files in order:

1. `database/migrations/000_initial_schema.sql`
2. `database/migrations/001_auth_sessions.sql`
3. `database/migrations/002_seed_public_catalog.sql`
4. `database/migrations/003_catalog_covers_and_stock.sql`
5. `database/migrations/004_discovery_and_activity.sql`
6. `database/migrations/005_account_recovery_and_invites.sql`

The initial migration contains the database structure only. It does not copy
local student accounts, personal details, loans, OTPs, or catalogue records.
The catalogue seed includes the active branch, approved book details, and 51
copies (the local per-title totals, all initialized as available). Existing
users will need to register again unless you separately authorize and prepare
a data migration. After deployment, use the librarian registration form with
the production invitation code and configured admin email to create the initial
super-admin account. Invite only trusted librarians; rotate the code in Vercel
after a suspected leak.

### Set Vercel environment variables

Set the following values in the Vercel project settings; never commit secrets
or put them in `client` variables:

- `DATABASE_URL`: the Neon pooled connection string.
- `JWT_SECRET`: a unique random secret of at least 32 bytes.
- `LIBRARIAN_INVITE_CODE`: a private invitation code.
- `LIBRARIAN_ADMIN_EMAIL`: the verified email allowed to bootstrap the initial
  super-admin account. It must use the bootstrap invitation during first
  registration. After that, only email-bound invitations created by a verified
  super-admin can register other librarians.
- `NODE_ENV=production`.
- `EMAIL_HOST=smtp.gmail.com`, `EMAIL_PORT=587`.
- `EMAIL_USER` and `EMAIL_FROM`: the sending Gmail address.
- `EMAIL_PASSWORD`: the Gmail App Password.
- `OVERDUE_FINE_PER_DAY=5` and `DEFAULT_LOAN_DAYS=14` (optional defaults).
- `LIBRARY_UPI_ID`: the library’s UPI address for fine-payment QR codes. Until set, the payment panel explains that setup is needed.

The production frontend uses `/api`, so browser requests and the API share the
same HTTPS origin. Vercel builds the React client into `public/` and serves the
Express app from the root entry point. After the first deploy, use the generated
`https://...vercel.app` address and confirm the site and database health checks.

The free tiers have constraints: Vercel Hobby is non-commercial, Neon Free has
usage caps and sleeps after inactivity, and Gmail SMTP spam placement is still
controlled by recipient mail providers.

## Authentication behavior

Email OTP is required when a student or librarian registers for the first time.
After verification, repeat sign-ins use the email and password. Each signed-in
tab stores its bearer token in `sessionStorage`; tokens expire after one hour.
Logging out revokes the current session.

## Librarian operations

Librarians manage the physical book copies assigned to their active branch.
New books are approved into that branch's catalogue and receive generated book
and copy codes. Approved loan requests can be issued; returns restore the copy
to available status. The default loan period is 14 days and can be changed with
`DEFAULT_LOAN_DAYS` in `server/.env`. Returns after the due date are charged
₹5 per late calendar day in India time; configure the rate with
`OVERDUE_FINE_PER_DAY`.

Late loans display as overdue based on their due date. The application records
the late fine when a librarian marks the book returned. When `LIBRARY_UPI_ID`
is configured, students can pay with a generated UPI intent QR and submit a
transaction reference. A librarian must verify the reference before the fine
balance is updated; SmartLib does not verify bank transfers automatically.

## Account recovery and administration

The sign-in page supports password recovery using a five-minute email code.
Completing a reset revokes existing sessions. A super-admin can create a
single-use librarian invitation tied to an email address, revoke pending
invitations, and enable or disable librarian accounts. Invitation codes are
stored as hashes and are sent directly by email; they are not returned in the
admin API response. The first authorized super-admin request creates the
invitation table if it is missing. For planned database changes, apply
`005_account_recovery_and_invites.sql` from the migration directory.

## Contact, policies, and operations

The public site includes privacy, terms, help, and live service-status pages.
The library's official name, address, hours, support email, and approved rules
still need to be supplied by the institution before public launch. The privacy
and terms pages identify which details require owner review.

Configure database backups with the database provider and periodically verify
that a backup can be restored. Keep Vercel deployment notifications enabled,
check `/status.html` after releases, and review production function logs when
an error is reported. The status page checks both the API and PostgreSQL; it
does not replace external uptime monitoring or backups.

## Discovery and desk features

The signed-in portal includes Ctrl+K live search, book preview drawers,
category recommendations, a per-account reading theme, and semester goals.
The public home page and student dashboard show database-driven Trending Now
and Just Added shelves. Student profile cards contain a signed QR code;
librarians can scan it in a supported browser to find ready-to-issue requests
and current loans. Notifications refresh periodically and include request,
issue, return, and due-soon updates. Natural-language recommendations use the
catalogue's local titles, categories, descriptions, and page counts; they do
not call an external AI service.

## Checks completed

- `npm run build` in `client`
- `npm run lint` in `client`
- `node --check` for the backend JavaScript files

The database migration and the full login, two-tab, borrowing, issue, and
return workflows still need to be exercised against the application database
after the migration has been applied.
