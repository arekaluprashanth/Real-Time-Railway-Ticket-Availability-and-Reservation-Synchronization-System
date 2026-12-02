import path from "node:path";
import { Pool, type PoolClient, type QueryResultRow } from "pg";
import type { PGlite } from "@electric-sql/pglite";

export interface DbClient {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[]
  ): Promise<{ rows: T[]; rowCount: number | null }>;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  user_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(120) NOT NULL,
  email VARCHAR(180) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(24) NOT NULL DEFAULT 'ROLE_PASSENGER'
    CHECK (role IN ('ROLE_PASSENGER', 'ROLE_ADMIN', 'ROLE_AUDITOR')),
  phone VARCHAR(24),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stations (
  station_id SERIAL PRIMARY KEY,
  code VARCHAR(10) NOT NULL UNIQUE,
  name VARCHAR(140) NOT NULL,
  city VARCHAR(100) NOT NULL,
  state VARCHAR(100) NOT NULL
);

CREATE TABLE IF NOT EXISTS trains (
  train_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  train_number VARCHAR(10) NOT NULL UNIQUE,
  train_name VARCHAR(140) NOT NULL,
  source_station_id INT NOT NULL REFERENCES stations(station_id),
  dest_station_id INT NOT NULL REFERENCES stations(station_id),
  train_type VARCHAR(40) NOT NULL DEFAULT 'SUPERFAST',
  distance_km INT NOT NULL DEFAULT 500 CHECK (distance_km > 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS train_routes (
  route_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  train_id UUID NOT NULL REFERENCES trains(train_id) ON DELETE CASCADE,
  station_id INT NOT NULL REFERENCES stations(station_id),
  stop_order INT NOT NULL CHECK (stop_order >= 1),
  arrival_offset_min INT NOT NULL DEFAULT 0 CHECK (arrival_offset_min >= 0),
  departure_offset_min INT NOT NULL DEFAULT 0 CHECK (departure_offset_min >= 0),
  distance_km INT NOT NULL DEFAULT 0 CHECK (distance_km >= 0),
  halt_min INT NOT NULL DEFAULT 0 CHECK (halt_min >= 0),
  UNIQUE (train_id, stop_order),
  UNIQUE (train_id, station_id)
);

CREATE TABLE IF NOT EXISTS train_schedules (
  schedule_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  train_id UUID NOT NULL REFERENCES trains(train_id) ON DELETE CASCADE,
  journey_date DATE NOT NULL,
  departure_time TIMESTAMPTZ NOT NULL,
  arrival_time TIMESTAMPTZ NOT NULL,
  is_cancelled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (train_id, journey_date)
);

CREATE TABLE IF NOT EXISTS inventory (
  inventory_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id UUID NOT NULL REFERENCES train_schedules(schedule_id) ON DELETE CASCADE,
  class_type VARCHAR(4) NOT NULL CHECK (class_type IN ('1A', '2A', '3A', 'SL')),
  total_seats INT NOT NULL CHECK (total_seats >= 0),
  available_seats INT NOT NULL CHECK (available_seats >= 0),
  rac_seats INT NOT NULL DEFAULT 0 CHECK (rac_seats >= 0),
  waitlist_count INT NOT NULL DEFAULT 0 CHECK (waitlist_count >= 0),
  base_fare NUMERIC(10, 2) NOT NULL CHECK (base_fare > 0),
  version INT NOT NULL DEFAULT 1,
  UNIQUE (schedule_id, class_type)
);

CREATE TABLE IF NOT EXISTS bookings (
  booking_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pnr_number CHAR(10) NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES users(user_id),
  schedule_id UUID NOT NULL REFERENCES train_schedules(schedule_id),
  class_type VARCHAR(4) NOT NULL CHECK (class_type IN ('1A', '2A', '3A', 'SL')),
  fare_paid NUMERIC(10, 2) NOT NULL CHECK (fare_paid >= 0),
  refund_amount NUMERIC(10, 2) NOT NULL DEFAULT 0,
  status VARCHAR(6) NOT NULL DEFAULT 'CNF' CHECK (status IN ('CNF', 'RAC', 'WL', 'CAN')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  cancelled_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS passengers (
  passenger_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES bookings(booking_id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  age INT NOT NULL CHECK (age >= 1 AND age <= 120),
  gender VARCHAR(12) NOT NULL CHECK (gender IN ('M', 'F', 'OTHER')),
  berth_preference VARCHAR(16) NOT NULL DEFAULT 'NONE',
  allocated_seat VARCHAR(24) NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_events (
  event_id BIGSERIAL PRIMARY KEY,
  event_type VARCHAR(32) NOT NULL,
  schedule_id UUID NOT NULL,
  train_id UUID NOT NULL,
  train_number VARCHAR(10) NOT NULL,
  class_type VARCHAR(4) NOT NULL,
  available_seats INT NOT NULL,
  total_seats INT NOT NULL,
  delta INT NOT NULL DEFAULT 0,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  log_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES users(user_id) ON DELETE SET NULL,
  actor_email VARCHAR(180),
  action VARCHAR(64) NOT NULL,
  entity_type VARCHAR(48) NOT NULL,
  entity_id VARCHAR(64),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  latency_ms NUMERIC(10, 2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS system_settings (
  key VARCHAR(64) PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trains_src_dst ON trains(source_station_id, dest_station_id);
CREATE INDEX IF NOT EXISTS idx_schedules_train_date ON train_schedules(train_id, journey_date);
CREATE INDEX IF NOT EXISTS idx_inventory_schedule_class ON inventory(schedule_id, class_type);
CREATE INDEX IF NOT EXISTS idx_bookings_pnr ON bookings(pnr_number);
CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sync_events_id ON sync_events(event_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
`;

const globalForDb = globalThis as unknown as {
  __railsyncPgPool?: Pool;
  __railsyncPglite?: PGlite;
  __railsyncInitPromise?: Promise<void>;
  __railsyncMutex?: Promise<void>;
};

function getDatabaseUrl(): string | undefined {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.NEON_DATABASE_URL ||
    undefined
  );
}

export function isPostgresConfigured(): boolean {
  return Boolean(getDatabaseUrl());
}

function getPool(): Pool {
  if (!globalForDb.__railsyncPgPool) {
    const connectionString = getDatabaseUrl();
    if (!connectionString) {
      throw new Error(
        "DATABASE_URL is not configured. Set DATABASE_URL to your PostgreSQL 16 connection string."
      );
    }

    const isLocal =
      connectionString.includes("localhost") ||
      connectionString.includes("127.0.0.1");

    globalForDb.__railsyncPgPool = new Pool({
      connectionString,
      max: Number(process.env.PG_POOL_MAX ?? 10),
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 8_000,
      ssl: isLocal ? undefined : { rejectUnauthorized: false },
    });
  }
  return globalForDb.__railsyncPgPool;
}

async function getPglite(): Promise<PGlite> {
  if (!globalForDb.__railsyncPglite) {
    if (process.env.VERCEL === "1" || process.env.REQUIRE_POSTGRES === "true") {
      throw new Error(
        "Production PostgreSQL connection missing: set DATABASE_URL in environment variables."
      );
    }
    const { PGlite: PGliteCtor } = await import("@electric-sql/pglite");
    const dataDir = path.join(process.cwd(), ".railsync-pgdata");
    globalForDb.__railsyncPglite = new PGliteCtor(dataDir);
    await globalForDb.__railsyncPglite.waitReady;
  }
  return globalForDb.__railsyncPglite;
}

export async function getDbEngine(): Promise<"postgres" | "pglite"> {
  return isPostgresConfigured() ? "postgres" : "pglite";
}

export async function dbQuery<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = []
): Promise<{ rows: T[]; rowCount: number | null }> {
  await ensureDatabaseReady();
  if (isPostgresConfigured()) {
    const pool = getPool();
    const res = await pool.query<T>(text, params);
    return { rows: res.rows, rowCount: res.rowCount };
  }
  const pg = await getPglite();
  const res = await pg.query<T>(text, params);
  return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
}

/**
 * Executes a callback inside an ACID PostgreSQL transaction.
 * Supports explicit row-level locking via SELECT ... FOR UPDATE (SRS FR-26).
 */
export async function withTransaction<T>(
  fn: (client: DbClient) => Promise<T>
): Promise<T> {
  await ensureDatabaseReady();

  if (isPostgresConfigured()) {
    const pool = getPool();
    const client: PoolClient = await pool.connect();
    try {
      await client.query("BEGIN");
      const wrapped: DbClient = {
        async query<R extends QueryResultRow = QueryResultRow>(
          text: string,
          params: unknown[] = []
        ) {
          const res = await client.query<R>(text, params);
          return { rows: res.rows, rowCount: res.rowCount };
        },
      };
      const result = await fn(wrapped);
      await client.query("COMMIT");
      return result;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  // PGlite executes over a single embedded connection; serialize transactions
  // via an async mutex so concurrent requests behave identically to PG row locks.
  const prev = globalForDb.__railsyncMutex ?? Promise.resolve();
  let release!: () => void;
  globalForDb.__railsyncMutex = new Promise<void>((resolve) => {
    release = resolve;
  });
  await prev;

  const pg = await getPglite();
  try {
    return await pg.transaction(async (tx) => {
      const wrapped: DbClient = {
        async query<R extends QueryResultRow = QueryResultRow>(
          text: string,
          params: unknown[] = []
        ) {
          const res = await tx.query<R>(text, params);
          return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
        },
      };
      return await fn(wrapped);
    });
  } finally {
    release();
  }
}

export async function ensureDatabaseReady(): Promise<void> {
  if (!globalForDb.__railsyncInitPromise) {
    globalForDb.__railsyncInitPromise = initializeDatabase().catch((err) => {
      globalForDb.__railsyncInitPromise = undefined;
      throw err;
    });
  }
  return globalForDb.__railsyncInitPromise;
}

async function rawExec(sql: string): Promise<void> {
  if (isPostgresConfigured()) {
    await getPool().query(sql);
  } else {
    const pg = await getPglite();
    await pg.exec(sql);
  }
}

async function rawQuery<T extends QueryResultRow = QueryResultRow>(
  sql: string,
  params: unknown[] = []
): Promise<T[]> {
  if (isPostgresConfigured()) {
    const res = await getPool().query<T>(sql, params);
    return res.rows;
  }
  const pg = await getPglite();
  const res = await pg.query<T>(sql, params);
  return res.rows;
}

async function initializeDatabase(): Promise<void> {
  const existing = await rawQuery<{ tbl: string | null }>(
    `SELECT to_regclass('public.stations')::text AS tbl`
  );
  if (existing[0]?.tbl) {
    return;
  }

  await rawExec(SCHEMA_SQL);

  const countRows = await rawQuery<{ count: string }>(
    "SELECT COUNT(*)::text AS count FROM stations"
  );
  if (Number(countRows[0]?.count ?? 0) === 0) {
    const { seedDatabase } = await import("./seed");
    await seedDatabase({ query: rawQuery });
  }
}
