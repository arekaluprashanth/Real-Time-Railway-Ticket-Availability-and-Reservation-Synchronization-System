# RailSync — Real-Time Railway Ticket Availability and Reservation Synchronization System

**RailSync** is a web-based railway reservation platform that solves the core limitations of traditional booking portals. Conventional portals fetch seat availability only once on page load, causing stale seat counts, checkout failures when seats sell out mid-booking, and hidden cancelled seats until a manual refresh.

RailSync eliminates these issues by combining **push-based real-time synchronization**, **strict database concurrency control**, and **advisory AI/ML predictions**.

---

## Why RailSync Is Useful

- **Zero-Refresh Live Availability**: Every booking, cancellation, quota change, and sold-out event is pushed to all viewing clients in real time, updating seat badges (`AVAILABLE`, `RAC`, `WAITLIST`, `SOLD OUT`) without refreshing the page.
- **Zero Overbooking (`SELECT ... FOR UPDATE`)**: Ticket reservations execute inside ACID PostgreSQL transactions using row-level locking, guaranteeing that when multiple users compete for the last available seat simultaneously, exactly one succeeds.
- **Instant Seat Release**: Cancelling a ticket calculates the refund per policy, restores the seat to inventory atomically, and broadcasts `INVENTORY_RESTORED` to all connected clients.
- **Automatic Sold-Out Detection & Top-3 Alternatives**: When available seats reach `0`, booking is disabled immediately, low-availability/seat-release toast alerts are pushed, and the **Top-3 alternative trains** on the same corridor (±4 hour window) are ranked by available seats, departure gap, and fare difference.
- **Advisory AI/ML Intelligence**: Forecasts **7–30 day demand**, estimates **per-class sell-out probability**, and calculates **waitlist confirmation likelihood**—while always keeping authoritative seat counts in PostgreSQL and keeping core booking operational even if the AI service is unavailable.

---

## User Roles & Capabilities

### 1. Passenger (`ROLE_PASSENGER`)
- Register, sign in securely, and manage profile details.
- Search trains by source, destination, date, and travel class (`1A`, `2A`, `3A`, `SL`) with station autocomplete and intermediate halt timetables.
- View live-updating seat availability, reserve up to 6 passengers per booking with berth preferences, and receive a unique **10-digit PNR** and printable **e-Ticket**.
- Track PNR status, view booking history, and cancel tickets with a refund preview.

### 2. System Administrator (`ROLE_ADMIN`)
- Add, update, or deactivate trains, routes, and schedules (including marking schedules cancelled).
- Configure coach seat quotas and base fares per schedule.
- Manage user accounts and role-based access control (`RBAC`).
- Monitor active real-time connections, review audit logs, export snapshots, and run synthetic traffic/fault simulations.

### 3. System Auditor (`ROLE_AUDITOR`)
- Monitor observed search, booking, and broadcast latency against performance targets.
- Execute parallel concurrency stress tests (`SELECT ... FOR UPDATE`) to verify zero overbooking under contention.
- Review ML evaluation metrics (`MAE`, `ROC-AUC`, `C-Index`) and read-only audit logs.

---

## System Architecture

```text
Presentation Layer (Next.js App Router + React + Tailwind CSS)
        │  REST (JSON) + SSE (/api/v1/sync/stream)
        ▼
Application / API Layer (Route Handlers → Services → Parameterized DAOs)
        ├── Auth & RBAC (Bcrypt cost 12, JWT 15m + HTTP-only refresh cookie)
        ├── Concurrency Engine (BEGIN → SELECT ... FOR UPDATE → COMMIT)
        ├── Real-Time Sync Gateway (sync_events log + EventEmitter + SSE)
        └── AI/ML Predictor (Demand, Sell-Out, Waitlist, Alternatives)
        │
        ▼
PostgreSQL 16 (3NF Schema: users, stations, trains, train_routes,
               train_schedules, inventory, bookings, passengers,
               sync_events, audit_logs, system_settings)
```

---

## Principal REST & Sync Endpoints

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Database connectivity & latency check |
| `POST` | `/api/v1/auth/register` | Register passenger account (Bcrypt-12) |
| `POST` | `/api/v1/auth/login` | Authenticate & issue JWT + HTTP-only cookies |
| `GET` | `/api/v1/trains/search` | Search trains by `src`, `dst`, `date`, `classType` |
| `GET` | `/api/v1/trains/{id}/availability` | Fetch authoritative availability snapshot |
| `POST` | `/api/v1/bookings/reserve` | Atomic seat reservation with `SELECT ... FOR UPDATE` |
| `POST` | `/api/v1/bookings/cancel` | Cancel PNR, compute refund, release seats |
| `GET` | `/api/v1/bookings/pnr/{pnr}` | Public/passenger 10-digit PNR status lookup |
| `GET` | `/api/v1/ai/predictions/{id}` | Demand forecast, sell-out probability, alternatives |
| `GET` | `/api/v1/sync/stream` | Real-time SSE stream with 25s heartbeat |
| `POST` | `/api/v1/auditor/concurrency-test` | Parallel last-seat contention verification |

---

## Deployment (Vercel + PostgreSQL)

1. **Provision PostgreSQL**: Create a PostgreSQL 16 database on [Neon](https://neon.tech) or [Supabase](https://supabase.com) and copy the connection string (`postgresql://...?sslmode=require`).
2. **Configure Vercel Environment Variables**:
   - `DATABASE_URL` — PostgreSQL connection string
   - `JWT_SECRET` — 32+ character random secret
   - `REQUIRE_POSTGRES` — `true`
3. **Deploy**: Import the repository at [vercel.com/new](https://vercel.com/new) and click **Deploy**. Schema creation and initial seed data run automatically on first request.

### Local Development

```bash
npm install
npm run dev      # http://localhost:3000 (uses DATABASE_URL or embedded PGlite)
npm test         # Runs 15-worker parallel SELECT ... FOR UPDATE concurrency test
```
