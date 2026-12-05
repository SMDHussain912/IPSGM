# IPSGM Institutional Registration

Student and eligible staff registration portal for the 29th Inter Polytechnic Sports & Games Meet 2026–27, organised by **Andhra Polytechnic, Kakinada**.

## Competition stages
- **Institutional Level:** 14 and 19 December 2026 (current pilot)
- **Regional Level:** 28 December 2026 to 2 January 2027 (to be opened separately)
- **State Level:** 27 to 29 January 2027 (to be opened separately)

The current portal accepts Institutional Level registrations only. It stores student and staff entries in separate PostgreSQL tables. Institutional-level fees are not specified in the IPSGM guidelines. The ₹500 per-event staff fee applies to Regional and State levels.

## Stack
Node.js, Express.js, EJS and PostgreSQL using the native `pg` package. No Prisma or ORM is used.

## Run in Termux
1. Install Node.js and PostgreSQL in Termux.
2. Start PostgreSQL and create a database named `ipsgm`.
3. Copy `.env.example` to `.env` and configure `DATABASE_URL`.
4. Run `npm install`.
5. Run `npm start`.

The app creates and updates its PostgreSQL schema automatically on startup. Registration data is stored for a separate future admin/reporting application.
