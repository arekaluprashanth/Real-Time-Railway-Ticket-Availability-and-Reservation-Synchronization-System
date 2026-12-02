import { dbQuery, withTransaction } from "@/lib/db/client";
import { getActiveConnectionsSet, recordAndBroadcastSyncEvent } from "@/lib/sync/broadcaster";
import type { AuthUser, CoachClass, UserRole } from "@/types/railsync";

export async function listAllUsers(): Promise<AuthUser[]> {
  const { rows } = await dbQuery<{
    user_id: string;
    name: string;
    email: string;
    role: UserRole;
    phone: string | null;
    is_active: boolean;
    created_at: string;
  }>(
    `SELECT user_id, name, email, role, phone, is_active, created_at::text
     FROM users
     ORDER BY created_at ASC`
  );

  return rows.map((r) => ({
    userId: r.user_id,
    name: r.name,
    email: r.email,
    role: r.role,
    phone: r.phone,
    isActive: r.is_active,
    createdAt: r.created_at,
  }));
}

export async function updateUserRoleOrStatus(input: {
  targetUserId: string;
  role?: UserRole;
  isActive?: boolean;
  actorUserId: string;
  actorEmail: string;
}): Promise<AuthUser | null> {
  const { rows } = await dbQuery<{
    user_id: string;
    name: string;
    email: string;
    role: UserRole;
    phone: string | null;
    is_active: boolean;
    created_at: string;
  }>(
    `UPDATE users
     SET role = COALESCE($2, role),
         is_active = COALESCE($3, is_active)
     WHERE user_id = $1
     RETURNING user_id, name, email, role, phone, is_active, created_at::text`,
    [input.targetUserId, input.role ?? null, input.isActive ?? null]
  );

  const u = rows[0];
  if (!u) return null;

  await dbQuery(
    `INSERT INTO audit_logs (actor_user_id, actor_email, action, entity_type, entity_id, details)
     VALUES ($1, $2, 'USER_UPDATED', 'USER', $3, $4::jsonb)`,
    [
      input.actorUserId,
      input.actorEmail,
      u.user_id,
      JSON.stringify({ role: u.role, isActive: u.is_active }),
    ]
  );

  return {
    userId: u.user_id,
    name: u.name,
    email: u.email,
    role: u.role,
    phone: u.phone,
    isActive: u.is_active,
    createdAt: u.created_at,
  };
}

export async function listAdminTrains() {
  const { rows } = await dbQuery<{
    train_id: string;
    train_number: string;
    train_name: string;
    train_type: string;
    distance_km: number;
    is_active: boolean;
    source_code: string;
    dest_code: string;
  }>(
    `SELECT t.train_id, t.train_number, t.train_name, t.train_type, t.distance_km,
            t.is_active, s1.code AS source_code, s2.code AS dest_code
     FROM trains t
     JOIN stations s1 ON s1.station_id = t.source_station_id
     JOIN stations s2 ON s2.station_id = t.dest_station_id
     ORDER BY t.train_number ASC`
  );
  return rows.map((r) => ({
    trainId: r.train_id,
    trainNumber: r.train_number,
    trainName: r.train_name,
    trainType: r.train_type,
    distanceKm: Number(r.distance_km),
    isActive: Boolean(r.is_active),
    sourceCode: r.source_code,
    destCode: r.dest_code,
  }));
}

export async function createTrainWithSchedule(input: {
  trainNumber: string;
  trainName: string;
  sourceCode: string;
  destCode: string;
  trainType: string;
  distanceKm: number;
  journeyDate: string;
  departureTimeIso: string;
  arrivalTimeIso: string;
  actorUserId: string;
  actorEmail: string;
}) {
  return withTransaction(async (tx) => {
    const { rows: stRows } = await tx.query<{ station_id: number; code: string }>(
      `SELECT station_id, code FROM stations WHERE code = ANY($1::text[])`,
      [[input.sourceCode.toUpperCase(), input.destCode.toUpperCase()]]
    );

    const src = stRows.find((s) => s.code === input.sourceCode.toUpperCase());
    const dst = stRows.find((s) => s.code === input.destCode.toUpperCase());
    if (!src || !dst) {
      throw new Error("Source or destination station code not found.");
    }
    if (src.station_id === dst.station_id) {
      throw new Error("Source and destination stations must differ.");
    }

    const { rows: tRows } = await tx.query<{ train_id: string }>(
      `INSERT INTO trains (train_number, train_name, source_station_id, dest_station_id, train_type, distance_km)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING train_id`,
      [
        input.trainNumber.trim(),
        input.trainName.trim(),
        src.station_id,
        dst.station_id,
        input.trainType.trim() || "SUPERFAST",
        input.distanceKm,
      ]
    );
    const trainId = tRows[0].train_id;

    const depMs = new Date(input.departureTimeIso).getTime();
    const arrMs = new Date(input.arrivalTimeIso).getTime();
    const durationMin = Math.max(30, Math.round((arrMs - depMs) / 60_000));

    await tx.query(
      `INSERT INTO train_routes (train_id, station_id, stop_order, arrival_offset_min, departure_offset_min, distance_km, halt_min)
       VALUES ($1, $2, 1, 0, 0, 0, 0),
              ($1, $3, 2, $4, $4, $5, 0)`,
      [trainId, src.station_id, dst.station_id, durationMin, input.distanceKm]
    );

    const { rows: schedRows } = await tx.query<{ schedule_id: string }>(
      `INSERT INTO train_schedules (train_id, journey_date, departure_time, arrival_time)
       VALUES ($1, $2::date, $3::timestamptz, $4::timestamptz)
       RETURNING schedule_id`,
      [trainId, input.journeyDate, input.departureTimeIso, input.arrivalTimeIso]
    );
    const scheduleId = schedRows[0].schedule_id;

    const defaultFares: Array<{ cls: CoachClass; seats: number; fare: number }> = [
      { cls: "1A", seats: 24, fare: Math.round(input.distanceKm * 5.8) },
      { cls: "2A", seats: 48, fare: Math.round(input.distanceKm * 3.4) },
      { cls: "3A", seats: 72, fare: Math.round(input.distanceKm * 2.4) },
      { cls: "SL", seats: 120, fare: Math.round(input.distanceKm * 0.95) },
    ];

    for (const item of defaultFares) {
      await tx.query(
        `INSERT INTO inventory (schedule_id, class_type, total_seats, available_seats, base_fare)
         VALUES ($1, $2, $3, $3, $4)`,
        [scheduleId, item.cls, item.seats, Math.max(150, item.fare)]
      );
    }

    await tx.query(
      `INSERT INTO audit_logs (actor_user_id, actor_email, action, entity_type, entity_id, details)
       VALUES ($1, $2, 'TRAIN_CREATED', 'TRAIN', $3, $4::jsonb)`,
      [
        input.actorUserId,
        input.actorEmail,
        input.trainNumber,
        JSON.stringify({
          trainId,
          scheduleId,
          corridor: `${src.code}->${dst.code}`,
          journeyDate: input.journeyDate,
        }),
      ]
    );

    return { trainId, scheduleId };
  });
}

export async function toggleTrainActive(input: {
  trainId: string;
  isActive: boolean;
  actorUserId: string;
  actorEmail: string;
}) {
  const { rows } = await dbQuery<{ train_id: string; train_number: string; is_active: boolean }>(
    `UPDATE trains SET is_active = $2 WHERE train_id = $1 RETURNING train_id, train_number, is_active`,
    [input.trainId, input.isActive]
  );
  if (!rows[0]) return null;

  await dbQuery(
    `INSERT INTO audit_logs (actor_user_id, actor_email, action, entity_type, entity_id, details)
     VALUES ($1, $2, 'TRAIN_STATUS_TOGGLED', 'TRAIN', $3, $4::jsonb)`,
    [
      input.actorUserId,
      input.actorEmail,
      rows[0].train_number,
      JSON.stringify({ isActive: rows[0].is_active }),
    ]
  );
  return rows[0];
}

export async function updateScheduleQuotaOrStatus(input: {
  scheduleId: string;
  classType?: CoachClass;
  totalSeats?: number;
  availableSeats?: number;
  baseFare?: number;
  isCancelled?: boolean;
  actorUserId: string;
  actorEmail: string;
}) {
  return withTransaction(async (tx) => {
    if (typeof input.isCancelled === "boolean") {
      const { rows: sRows } = await tx.query<{
        schedule_id: string;
        train_id: string;
        train_number: string;
      }>(
        `UPDATE train_schedules ts
         SET is_cancelled = $2
         FROM trains t
         WHERE ts.schedule_id = $1 AND t.train_id = ts.train_id
         RETURNING ts.schedule_id, ts.train_id, t.train_number`,
        [input.scheduleId, input.isCancelled]
      );
      if (sRows[0]) {
        await recordAndBroadcastSyncEvent(tx, {
          eventType: "SCHEDULE_CANCELLED",
          scheduleId: sRows[0].schedule_id,
          trainId: sRows[0].train_id,
          trainNumber: sRows[0].train_number,
          classType: "ALL",
          availableSeats: 0,
          totalSeats: 0,
          delta: 0,
          message: input.isCancelled
            ? `Schedule Alert: Train ${sRows[0].train_number} marked CANCELLED.`
            : `Schedule Restored: Train ${sRows[0].train_number} is active again.`,
        });
      }
    }

    if (input.classType) {
      const { rows: invRows } = await tx.query<{
        inventory_id: string;
        total_seats: number;
        available_seats: number;
        base_fare: string | number;
        train_id: string;
        train_number: string;
      }>(
        `SELECT i.inventory_id, i.total_seats, i.available_seats, i.base_fare, t.train_id, t.train_number
         FROM inventory i
         JOIN train_schedules ts ON ts.schedule_id = i.schedule_id
         JOIN trains t ON t.train_id = ts.train_id
         WHERE i.schedule_id = $1 AND i.class_type = $2
         FOR UPDATE OF i`,
        [input.scheduleId, input.classType]
      );
      const inv = invRows[0];
      if (!inv) {
        throw new Error("Inventory row not found for schedule/class.");
      }

      const nextTotal =
        input.totalSeats !== undefined ? Math.max(0, input.totalSeats) : Number(inv.total_seats);
      const nextAvail =
        input.availableSeats !== undefined
          ? Math.max(0, Math.min(nextTotal, input.availableSeats))
          : Math.min(nextTotal, Number(inv.available_seats));
      const nextFare =
        input.baseFare !== undefined ? Math.max(50, input.baseFare) : Number(inv.base_fare);

      await tx.query(
        `UPDATE inventory
         SET total_seats = $1, available_seats = $2, base_fare = $3, version = version + 1
         WHERE inventory_id = $4`,
        [nextTotal, nextAvail, nextFare, inv.inventory_id]
      );

      const delta = nextAvail - Number(inv.available_seats);
      await recordAndBroadcastSyncEvent(tx, {
        eventType: nextAvail === 0 ? "SOLD_OUT" : "QUOTA_UPDATED",
        scheduleId: input.scheduleId,
        trainId: inv.train_id,
        trainNumber: inv.train_number,
        classType: input.classType,
        availableSeats: nextAvail,
        totalSeats: nextTotal,
        delta,
        message: `Admin quota update: ${inv.train_number} (${input.classType}) now has ${nextAvail}/${nextTotal} seats.`,
      });
    }

    await tx.query(
      `INSERT INTO audit_logs (actor_user_id, actor_email, action, entity_type, entity_id, details)
       VALUES ($1, $2, 'QUOTA_SCHEDULE_UPDATED', 'SCHEDULE', $3, $4::jsonb)`,
      [
        input.actorUserId,
        input.actorEmail,
        input.scheduleId,
        JSON.stringify({
          classType: input.classType,
          totalSeats: input.totalSeats,
          availableSeats: input.availableSeats,
          baseFare: input.baseFare,
          isCancelled: input.isCancelled,
        }),
      ]
    );
  });
}

export async function getAuditLogs(limit = 50) {
  const { rows } = await dbQuery<{
    log_id: string;
    actor_email: string | null;
    action: string;
    entity_type: string;
    entity_id: string | null;
    details: Record<string, unknown>;
    latency_ms: string | number | null;
    created_at: string;
  }>(
    `SELECT log_id, actor_email, action, entity_type, entity_id, details, latency_ms, created_at::text
     FROM audit_logs
     ORDER BY created_at DESC
     LIMIT $1`,
    [limit]
  );

  return rows.map((r) => ({
    logId: r.log_id,
    actorEmail: r.actor_email ?? "system",
    action: r.action,
    entityType: r.entity_type,
    entityId: r.entity_id,
    details: r.details,
    latencyMs: r.latency_ms !== null ? Number(r.latency_ms) : null,
    createdAt: r.created_at,
  }));
}

export async function getLiveTelemetrySummary() {
  const [{ rows: counts }, { rows: latencyRows }, { rows: events }, { rows: aiSetting }] =
    await Promise.all([
      dbQuery<{
        total_users: string;
        total_trains: string;
        total_bookings: string;
        confirmed_bookings: string;
        cancelled_bookings: string;
      }>(
        `SELECT
           (SELECT COUNT(*)::text FROM users) AS total_users,
           (SELECT COUNT(*)::text FROM trains WHERE is_active = TRUE) AS total_trains,
           (SELECT COUNT(*)::text FROM bookings) AS total_bookings,
           (SELECT COUNT(*)::text FROM bookings WHERE status = 'CNF') AS confirmed_bookings,
           (SELECT COUNT(*)::text FROM bookings WHERE status = 'CAN') AS cancelled_bookings`
      ),
      dbQuery<{
        action: string;
        avg_ms: string | number;
        p95_ms: string | number;
        sample_count: string;
      }>(
        `SELECT
           action,
           ROUND(AVG(latency_ms)::numeric, 2) AS avg_ms,
           ROUND(PERCENTILE_CONT(0.95) WITHIN GROUP (ORDER BY latency_ms)::numeric, 2) AS p95_ms,
           COUNT(*)::text AS sample_count
         FROM audit_logs
         WHERE latency_ms IS NOT NULL
         GROUP BY action`
      ),
      dbQuery<{
        event_id: string | number;
        event_type: string;
        train_number: string;
        class_type: string;
        available_seats: number;
        total_seats: number;
        delta: number;
        message: string;
        created_at: string;
      }>(
        `SELECT event_id, event_type, train_number, class_type, available_seats, total_seats, delta, message, created_at::text
         FROM sync_events
         ORDER BY event_id DESC
         LIMIT 20`
      ),
      dbQuery<{ value: { enabled?: boolean } }>(
        `SELECT value FROM system_settings WHERE key = 'ai_service_enabled'`
      ),
    ]);

  const c = counts[0];
  return {
    activeConnections: getActiveConnectionsSet().size,
    aiServiceEnabled: aiSetting[0]?.value?.enabled !== false,
    totals: {
      users: Number(c?.total_users ?? 0),
      activeTrains: Number(c?.total_trains ?? 0),
      bookings: Number(c?.total_bookings ?? 0),
      confirmedBookings: Number(c?.confirmed_bookings ?? 0),
      cancelledBookings: Number(c?.cancelled_bookings ?? 0),
    },
    latencyByAction: latencyRows.map((l) => ({
      action: l.action,
      avgMs: Number(l.avg_ms),
      p95Ms: Number(l.p95_ms),
      samples: Number(l.sample_count),
    })),
    recentEvents: events.map((e) => ({
      eventId: Number(e.event_id),
      eventType: e.event_type,
      trainNumber: e.train_number,
      classType: e.class_type,
      availableSeats: Number(e.available_seats),
      totalSeats: Number(e.total_seats),
      delta: Number(e.delta),
      message: e.message,
      createdAt: e.created_at,
    })),
  };
}
