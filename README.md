# IPSGM Student Registration

Student registration website for the 29th Inter Polytechnic Sports & Games Meet 2026–27, organised by **Andhra Polytechnic, Kakinada**.

## Flow
College landing page → terms and conditions → student registration → fee display → registration confirmation.

## Stack
Node.js, Express.js, EJS, PostgreSQL and Prisma.

## Setup
- Node.js 20+
- PostgreSQL
- `npm install`
- Copy `.env.example` to `.env` and configure `DATABASE_URL`
- `npx prisma generate`
- `npx prisma migrate dev --name init`
- `npm run dev`

The site records the applicable fee (Regional ₹400 / State ₹600). It does not collect online payments. Registration data is stored in PostgreSQL for a separate future reporting server.

Set `COLLEGE_NAME=Andhra Polytechnic, Kakinada` in the environment.
