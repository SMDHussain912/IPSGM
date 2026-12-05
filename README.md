# IPSGM Student Registration

Student registration portal for the 29th Inter Polytechnic Sports & Games Meet 2026–27, organised by **Andhra Polytechnic, Kakinada**.

## Stack
Node.js, Express.js, EJS and PostgreSQL using the native `pg` package. No Prisma or ORM is used.

## Run in Termux
1. Install Node.js and PostgreSQL in Termux.
2. Start PostgreSQL and create a database named `ipsgm`.
3. Copy `.env.example` to `.env` and configure `DATABASE_URL`.
4. Run `npm install`.
5. Run `npm run dev` or `npm start`.

The app creates its `registrations` table and indexes automatically on startup. The SQL definition is in `sql/schema.sql`.

Regional fee: ₹400. State fee: ₹600. The app records the applicable fee; it does not collect online payments.

Registration data is stored in PostgreSQL for a separate future admin/reporting application.
