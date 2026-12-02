-- RailSync PostgreSQL 16 3NF Schema (SRS Section 3.4 & ER Diagram)

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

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
