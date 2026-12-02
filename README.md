# RailSync — Real-Time Railway Ticket Availability & Reservation Synchronization System

RailSync is a distributed, event-driven railway reservation platform designed to eliminate stale seat availability, race-condition overbooking, and delayed cancellation updates. Every booking, cancellation, and quota change is executed inside an ACID PostgreSQL transaction and broadcast to connected clients in real time without page refreshes.

---

## Core Capabilities

- **Zero-Refresh Live Availability**: Seat counts update automatically across all connected clients via Server-Sent Events (SSE) with 25-second heartbeats, exponential-backoff reconnection (1s → 30s), and snapshot reconciliation.
- **Concurrency-Safe Reservation (`SELECT ... FOR UPDATE`)**: Row-level locking on `inventory` rows guarantees zero overbooking when multiple users compete for the last available seat.
- **Instant Cancellation & Inventory Release**: Cancelling a PNR calculates policy-based refunds, increments available seats atomically, and broadcasts `INVENTORY_RESTORED` to viewing clients.
- **Automatic Sold-Out Detection & Top-3 Alternatives**: When available seats reach `0`, booking is disabled immediately and up to 3 alternative trains on the same corridor (±4h window) are ranked by seat ratio, departure gap, and fare difference.
- **Advisory AI/ML Intelligence**:
  - **Demand Forecasting (7–30 days)**: Ridge / Random Forest-style horizon curve with confidence bounds.
  - **Sell-Out Probability**: Logistic model $P = \sigma(\beta_0 + \beta_1 \cdot \text{SeatsLeft} + \beta_2 \cdot d(\text{Bookings})/dt + \beta_3 \cdot \text{DaysToDeparture} + \beta_4 \cdot \text{IsWeekend})$.
  - **Waitlist Confirmation Estimate**: Cox Proportional Hazards survival estimate.
  - **Graceful Degradation**: Core search, booking, and cancellation remain fully operational if the AI service is offline.
- **Role-Based Access Control (RBAC)**: Separate workflows for **Passengers**, **System Administrators**, and **System Auditors**.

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

## User Roles

| Role | Capabilities |
| :--- | :--- |
| **Passenger** (`ROLE_PASSENGER`) | Register/login, search trains with station autocomplete, view live seat badges (`AVAILABLE`, `RAC`, `WAITLIST`, `SOLD OUT`), book up to 6 passengers per PNR, print e-tickets, track PNR status, cancel tickets with refund preview. |
| **Administrator** (`ROLE_ADMIN`) | Add/deactivate trains and schedules, configure coach seat quotas and fares, cancel/restore schedules, manage user roles and account status, monitor active streams, trigger synthetic traffic/AI outage simulations, export audit snapshots. |
| **System Auditor** (`ROLE_AUDITOR`) | Read-only access to audit logs, observed p50/p95 latency telemetry, ML evaluation metrics (MAE, ROC-AUC, C-Index), and an interactive parallel concurrency race test runner (`SELECT ... FOR UPDATE`). |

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

## Deployment Instructions (Vercel + PostgreSQL)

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
