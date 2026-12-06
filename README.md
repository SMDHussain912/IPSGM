# IPSGM Regional Registration

Student and eligible staff registration portal for the Polytechnic Sports & Games Meet 2026–27, organised by **Andhra Polytechnic, Kakinada**.

## Competition schedule
- **Regional Level:** 28 December 2026 to 2 January 2027
- **State Level:** 27 to 29 January 2027

The portal currently accepts Regional Level registrations. Student fee: ₹400. Staff fee: ₹500 per event.

## Registration
- Students select their Polytechnic from the official college-code catalog and choose their diploma branch.
- Student PIN format: `YYCCC-BB-NNN` (joining year, college code, branch code, student number).
- Athletics and Games can be selected together, subject to the configured category limits.
- Staff registration is a separate flow and uses the eligible staff events.

## Stack
Node.js, Express.js, EJS and PostgreSQL using the native `pg` package. No Prisma or ORM is used.

## Run in Termux
1. Install Node.js and PostgreSQL in Termux.
2. Start PostgreSQL and create a database named `ipsgm`.
3. Copy `.env.example` to `.env` and configure `DATABASE_URL`.
4. Run `npm install`.
5. Run `npm start`.

The app creates and updates its PostgreSQL schema automatically on startup. Registration data is stored for a separate future admin/reporting application.
