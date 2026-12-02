import { EventEmitter } from "node:events";
import type { DbClient } from "@/lib/db/client";
import { dbQuery } from "@/lib/db/client";
import type { CoachClass, SyncEvent } from "@/types/railsync";

const globalForSync = globalThis as unknown as {
  __railsyncEmitter?: EventEmitter;
  __railsyncConnections?: Set<string>;
};

export function getSyncEmitter(): EventEmitter {
  if (!globalForSync.__railsyncEmitter) {
    const emitter = new EventEmitter();
    emitter.setMaxListeners(500);
    globalForSync.__railsyncEmitter = emitter;
  }
  return globalForSync.__railsyncEmitter;
}

export function getActiveConnectionsSet(): Set<string> {
  if (!globalForSync.__railsyncConnections) {
    globalForSync.__railsyncConnections = new Set();
  }
  return globalForSync.__railsyncConnections;
}

export interface PublishSyncInput {
  eventType: SyncEvent["eventType"];
  scheduleId: string;
  trainId: string;
  trainNumber: string;
  classType: CoachClass | "ALL";
  availableSeats: number;
  totalSeats: number;
  delta: number;
  message: string;
}

export async function recordAndBroadcastSyncEvent(
  db: DbClient,
  input: PublishSyncInput
): Promise<SyncEvent> {
  const { rows } = await db.query<{
    event_id: string | number;
    event_type: SyncEvent["eventType"];
    schedule_id: string;
    train_id: string;
    train_number: string;
    class_type: CoachClass | "ALL";
    available_seats: number;
    total_seats: number;
    delta: number;
    message: string;
    created_at: string;
  }>(
    `INSERT INTO sync_events (
       event_type, schedule_id, train_id, train_number,
       class_type, available_seats, total_seats, delta, message
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING event_id, event_type, schedule_id, train_id, train_number,
               class_type, available_seats, total_seats, delta, message, created_at::text`,
    [
      input.eventType,
      input.scheduleId,
      input.trainId,
      input.trainNumber,
      input.classType,
      input.availableSeats,
      input.totalSeats,
      input.delta,
      input.message,
    ]
  );

  const row = rows[0];
  const event: SyncEvent = {
    eventId: Number(row.event_id),
    eventType: row.event_type,
    scheduleId: row.schedule_id,
    trainId: row.train_id,
    trainNumber: row.train_number,
    classType: row.class_type,
    availableSeats: Number(row.available_seats),
    totalSeats: Number(row.total_seats),
    delta: Number(row.delta),
    message: row.message,
    createdAt: row.created_at,
  };

  // Notify local SSE listeners immediately
  getSyncEmitter().emit("sync", event);

  return event;
}

export async function getRecentSyncEventsSince(
  lastEventId: number,
  limit = 40
): Promise<SyncEvent[]> {
  const { rows } = await dbQuery<{
    event_id: string | number;
    event_type: SyncEvent["eventType"];
    schedule_id: string;
    train_id: string;
    train_number: string;
    class_type: CoachClass | "ALL";
    available_seats: number;
    total_seats: number;
    delta: number;
    message: string;
    created_at: string;
  }>(
    `SELECT event_id, event_type, schedule_id, train_id, train_number,
            class_type, available_seats, total_seats, delta, message, created_at::text
     FROM sync_events
     WHERE event_id > $1
     ORDER BY event_id ASC
     LIMIT $2`,
    [lastEventId, limit]
  );

  return rows.map((row) => ({
    eventId: Number(row.event_id),
    eventType: row.event_type,
    scheduleId: row.schedule_id,
    trainId: row.train_id,
    trainNumber: row.train_number,
    classType: row.class_type,
    availableSeats: Number(row.available_seats),
    totalSeats: Number(row.total_seats),
    delta: Number(row.delta),
    message: row.message,
    createdAt: row.created_at,
  }));
}

export async function getLatestSyncEventId(): Promise<number> {
  const { rows } = await dbQuery<{ max_id: string | number | null }>(
    `SELECT COALESCE(MAX(event_id), 0) AS max_id FROM sync_events`
  );
  return Number(rows[0]?.max_id ?? 0);
}
