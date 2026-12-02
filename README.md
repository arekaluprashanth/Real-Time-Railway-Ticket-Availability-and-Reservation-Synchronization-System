# RailSync — Real-Time Railway Ticket Availability & Reservation Synchronization System

RailSync is a production-ready, full-stack railway reservation platform built from the **RailSync Software Requirements Specification (SRS v1.0)**. It combines ACID row-level database locking (`SELECT ... FOR UPDATE`), zero-refresh Server-Sent Events (SSE) synchronization, role-based access control (Passenger, Administrator, System Auditor), and an advisory AI/ML demand & sell-out intelligence engine.

## Architecture & SRS Alignment

- **Frontend**: Next.js 15 (App Router, React 19, TypeScript) + Tailwind CSS v4 in a modern dark-mode UI (`Plus Jakarta Sans` + `JetBrains Mono` tabular figures).
- **Backend / API Layer**: Modular Route Handlers (`/api/v1/...`) backed by layered Services & parameterized PostgreSQL DAOs (`src/lib/dao/`).
- **Database (3NF PostgreSQL 16)**:
  - `users`, `stations`, `trains`, `train_routes`, `train_schedules`, `inventory`, `bookings`, `passengers`, `sync_events`, `audit_logs`, `system_settings`.
  - Enforces `CHECK (available_seats >= 0)` and `UNIQUE (schedule_id, class_type)`.
  - Uses explicit `BEGIN ... SELECT ... FOR UPDATE ... COMMIT` transactions so concurrent requests competing for the last seat produce **zero overbooking**.
- **Real-Time Sync**: Persistent SSE stream (`/api/v1/sync/stream`) with 25-second heartbeats, exponential backoff reconnection (1s → 30s), reconnect snapshot reconciliation, and serverless-compatible delta catchup via `sync_events`.
- **AI / ML Engine (`src/lib/ai/predictor.ts`)**:
  - **Demand Forecasting (7–30d)**: Ridge / Random Forest-inspired horizon curve with confidence bounds.
  - **Sell-Out Probability**: Logistic scoring $P = \sigma(\beta_0 + \beta_1 \cdot \text{SeatsLeft} + \beta_2 \cdot d(\text{Bookings})/dt + \beta_3 \cdot \text{DaysToDeparture} + \beta_4 \cdot \text{IsWeekend})$.
  - **Waitlist Confirmation**: Cox Proportional Hazards survival estimate.
  - **Alternative Train Ranker**: Top-3 corridor trains (±4h window) scored via $w_1(S_{\text{avail}}/S_{\text{total}}) - w_2(|\Delta T_{\text{depart}}|/T_{\max}) - w_3(|\text{Fare}(A_i)-\text{Fare}_{\text{base}}|/\text{Fare}_{\text{base}})$.
- **Security & RBAC**: Bcrypt (cost 12) password hashing, HS256 JWT (15-min access + 7-day HTTP-only refresh cookie), sliding-window IP rate limiting (30 searches/min, 5 bookings/min), and strict route guards for `ROLE_PASSENGER`, `ROLE_ADMIN`, and `ROLE_AUDITOR`.

## Demo Credentials

| Role | Email | Password |
| :--- | :--- | :--- |
| Passenger | `passenger@railsync.in` | `Passenger@123` |
| Administrator | `admin@railsync.in` | `Admin@123` |
| System Auditor | `auditor@railsync.in` | `Auditor@123` |

*(You can also sign in with one click on `/login` or register a new Passenger account at `/register`.)*

## Local Development

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables (optional locally: falls back to embedded PGlite if DATABASE_URL is omitted)
cp .env.example .env.local

# 3. Start development server
npm run dev
```

Visit `http://localhost:3000`.

To run the automated concurrency & AI verification suite (`SELECT ... FOR UPDATE` with 15 parallel requests competing for 1 seat):

```bash
npm test
```

## Production Deployment on Vercel + Managed PostgreSQL

RailSync is pre-configured for **Vercel** (`vercel.json` + serverless-safe `pg` connection pooling + automatic schema bootstrap & seeding on cold start).

### Step 1: Provision a Production PostgreSQL Database

Create a free managed PostgreSQL 16 database on **Neon** (`https://neon.tech`), **Supabase**, or **Vercel Postgres**, and copy its connection string:

```text
postgresql://USER:PASSWORD@HOST/DATABASE?sslmode=require
```

*(Optional)* If you want to pre-apply the schema manually, run `database/schema.sql` against your database. Otherwise, RailSync initializes all tables, indexes, and initial stations/trains/demo accounts automatically on its first request.

### Step 2: Push Repository to GitHub

```bash
git init
git add .
git commit -m "feat: initial RailSync real-time railway reservation platform"
git branch -M main
git remote add origin https://github.com/<YOUR_GITHUB_USERNAME>/railsync.git
git push -u origin main
```

### Step 3: Deploy to Vercel

Option A — **Vercel Dashboard (Recommended)**:
1. Go to [vercel.com/new](https://vercel.com/new) and import your `railsync` GitHub repository.
2. Under **Environment Variables**, configure:
   - `DATABASE_URL` = your PostgreSQL connection string (`postgresql://...?sslmode=require`)
   - `JWT_SECRET` = a random 32+ character secret string (e.g. `openssl rand -hex 32`)
   - `REQUIRE_POSTGRES` = `true`
3. Click **Deploy**.

Option B — **Vercel CLI**:
```bash
npx vercel login
npx vercel env add DATABASE_URL production
npx vercel env add JWT_SECRET production
npx vercel env add REQUIRE_POSTGRES production
npx vercel --prod
```

### Health Verification After Deployment

Verify database connectivity in production:

```bash
curl https://<your-app>.vercel.app/api/v1/health
```

Expected response:
```json
{
  "status": "ok",
  "service": "RailSync API",
  "database": "postgres",
  "dbLatencyMs": 14.2
}
```
