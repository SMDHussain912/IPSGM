# IPSGM Regional Student Registration

Student registration portal for the 29th Inter Polytechnic Sports & Games Meet 2026–27, organised by **Andhra Polytechnic, Kakinada**.

## Stack
Node.js, Express.js, EJS and PostgreSQL using the native `pg` package. No Prisma or ORM is used.

## Eligibility
The first two digits of the Polytechnic PIN represent the joining year. A student is eligible during the joining year and the following two academic years. For IPSGM 2026–27, PIN prefixes 26, 25 and 24 are eligible. The PIN format is `YYCCC-BB-NNN`, for example `26010-CM-001`.

This portal currently accepts **Regional registrations only**. The Regional fee is ₹400. State registration is not available on this website.

## Run in Termux
1. Install Node.js and PostgreSQL in Termux.
2. Start PostgreSQL and create a database named `ipsgm`.
3. Copy `.env.example` to `.env` and configure `DATABASE_URL`.
4. Run `npm install`.
5. Run `npm start`.

The app creates and updates its PostgreSQL schema automatically on startup. Registration data is stored for a separate future admin/reporting application.
