import { dbQuery } from "@/lib/db/client";
import { deriveAvailabilityStatus } from "@/lib/availability";
import type {
  CoachClass,
  InventoryItem,
  RouteStop,
  Station,
  TrainSearchResult,
} from "@/types/railsync";

export { deriveAvailabilityStatus };

export async function listStations(search?: string): Promise<Station[]> {
  if (search && search.trim().length > 0) {
    const q = `%${search.trim()}%`;
    const { rows } = await dbQuery<{
      station_id: number;
      code: string;
      name: string;
      city: string;
      state: string;
    }>(
      `SELECT station_id, code, name, city, state
       FROM stations
       WHERE code ILIKE $1 OR name ILIKE $1 OR city ILIKE $1
       ORDER BY code ASC
       LIMIT 20`,
      [q]
    );
    return rows.map((r) => ({
      stationId: r.station_id,
      code: r.code,
      name: r.name,
      city: r.city,
      state: r.state,
    }));
  }

  const { rows } = await dbQuery<{
    station_id: number;
    code: string;
    name: string;
    city: string;
    state: string;
  }>(`SELECT station_id, code, name, city, state FROM stations ORDER BY code ASC`);

  return rows.map((r) => ({
    stationId: r.station_id,
    code: r.code,
    name: r.name,
    city: r.city,
    state: r.state,
  }));
}

export async function searchTrains(params: {
  src?: string;
  dst?: string;
  date?: string;
  classType?: CoachClass | "ALL";
}): Promise<TrainSearchResult[]> {
  const src = params.src?.trim().toUpperCase() || null;
  const dst = params.dst?.trim().toUpperCase() || null;
  const date = params.date?.trim() || new Date().toISOString().slice(0, 10);
  const classFilter =
    params.classType && params.classType !== "ALL" ? params.classType : null;

  const { rows: scheduleRows } = await dbQuery<{
    schedule_id: string;
    train_id: string;
    train_number: string;
    train_name: string;
    train_type: string;
    source_code: string;
    source_name: string;
    dest_code: string;
    dest_name: string;
    journey_date: string;
    departure_time: string;
    arrival_time: string;
    distance_km: number;
    is_cancelled: boolean;
  }>(
    `SELECT
       ts.schedule_id,
       t.train_id,
       t.train_number,
       t.train_name,
       t.train_type,
       src_st.code AS source_code,
       src_st.name AS source_name,
       dst_st.code AS dest_code,
       dst_st.name AS dest_name,
       ts.journey_date::text AS journey_date,
       ts.departure_time::text AS departure_time,
       ts.arrival_time::text AS arrival_time,
       t.distance_km,
       ts.is_cancelled
     FROM train_schedules ts
     JOIN trains t ON t.train_id = ts.train_id
     JOIN stations src_st ON src_st.station_id = t.source_station_id
     JOIN stations dst_st ON dst_st.station_id = t.dest_station_id
     WHERE t.is_active = TRUE
       AND ts.journey_date = $1::date
       AND ($2::text IS NULL OR src_st.code = $2 OR EXISTS (
         SELECT 1 FROM train_routes r1
         JOIN stations s1 ON s1.station_id = r1.station_id
         WHERE r1.train_id = t.train_id AND s1.code = $2
       ))
       AND ($3::text IS NULL OR dst_st.code = $3 OR EXISTS (
         SELECT 1 FROM train_routes r2
         JOIN stations s2 ON s2.station_id = r2.station_id
         WHERE r2.train_id = t.train_id AND s2.code = $3
       ))
     ORDER BY ts.departure_time ASC`,
    [date, src, dst]
  );

  if (scheduleRows.length === 0) return [];

  const scheduleIds = scheduleRows.map((s) => s.schedule_id);
  const trainIds = [...new Set(scheduleRows.map((s) => s.train_id))];

  const { rows: invRows } = await dbQuery<{
    inventory_id: string;
    schedule_id: string;
    class_type: CoachClass;
    total_seats: number;
    available_seats: number;
    rac_seats: number;
    waitlist_count: number;
    base_fare: string | number;
    version: number;
  }>(
    `SELECT inventory_id, schedule_id, class_type, total_seats, available_seats,
            rac_seats, waitlist_count, base_fare, version
     FROM inventory
     WHERE schedule_id = ANY($1::uuid[])
       AND ($2::text IS NULL OR class_type = $2)
     ORDER BY CASE class_type
       WHEN '1A' THEN 1
       WHEN '2A' THEN 2
       WHEN '3A' THEN 3
       WHEN 'SL' THEN 4
       ELSE 5 END`,
    [scheduleIds, classFilter]
  );

  const { rows: stopRows } = await dbQuery<{
    train_id: string;
    stop_order: number;
    station_id: number;
    station_code: string;
    station_name: string;
    city: string;
    arrival_offset_min: number;
    departure_offset_min: number;
    distance_km: number;
    halt_min: number;
  }>(
    `SELECT tr.train_id, tr.stop_order, s.station_id, s.code AS station_code,
            s.name AS station_name, s.city, tr.arrival_offset_min,
            tr.departure_offset_min, tr.distance_km, tr.halt_min
     FROM train_routes tr
     JOIN stations s ON s.station_id = tr.station_id
     WHERE tr.train_id = ANY($1::uuid[])
     ORDER BY tr.stop_order ASC`,
    [trainIds]
  );

  const invBySchedule = new Map<string, InventoryItem[]>();
  for (const row of invRows) {
    const list = invBySchedule.get(row.schedule_id) ?? [];
    list.push({
      inventoryId: row.inventory_id,
      scheduleId: row.schedule_id,
      classType: row.class_type,
      totalSeats: Number(row.total_seats),
      availableSeats: Number(row.available_seats),
      racSeats: Number(row.rac_seats),
      waitlistCount: Number(row.waitlist_count),
      baseFare: Number(row.base_fare),
      version: Number(row.version),
      status: deriveAvailabilityStatus(
        Number(row.available_seats),
        Number(row.rac_seats),
        Number(row.waitlist_count)
      ),
    });
    invBySchedule.set(row.schedule_id, list);
  }

  const stopsByTrain = new Map<string, RouteStop[]>();
  for (const row of stopRows) {
    const list = stopsByTrain.get(row.train_id) ?? [];
    list.push({
      stopOrder: Number(row.stop_order),
      stationId: Number(row.station_id),
      stationCode: row.station_code,
      stationName: row.station_name,
      city: row.city,
      arrivalOffsetMin: Number(row.arrival_offset_min),
      departureOffsetMin: Number(row.departure_offset_min),
      distanceKm: Number(row.distance_km),
      haltMin: Number(row.halt_min),
    });
    stopsByTrain.set(row.train_id, list);
  }

  // Ensure intermediate stop ordering respects src -> dst direction when both provided
  const filteredSchedules = scheduleRows.filter((s) => {
    if (!src || !dst) return true;
    if (s.source_code === src && s.dest_code === dst) return true;
    const stops = stopsByTrain.get(s.train_id) ?? [];
    const srcStop = stops.find((st) => st.stationCode === src);
    const dstStop = stops.find((st) => st.stationCode === dst);
    if (!srcStop || !dstStop) return false;
    return srcStop.stopOrder < dstStop.stopOrder;
  });

  return filteredSchedules.map((s) => {
    const depMs = new Date(s.departure_time).getTime();
    const arrMs = new Date(s.arrival_time).getTime();
    return {
      scheduleId: s.schedule_id,
      trainId: s.train_id,
      trainNumber: s.train_number,
      trainName: s.train_name,
      trainType: s.train_type,
      sourceCode: s.source_code,
      sourceName: s.source_name,
      destCode: s.dest_code,
      destName: s.dest_name,
      journeyDate: s.journey_date,
      departureTime: s.departure_time,
      arrivalTime: s.arrival_time,
      durationMinutes: Math.max(30, Math.round((arrMs - depMs) / 60_000)),
      distanceKm: Number(s.distance_km),
      isCancelled: Boolean(s.is_cancelled),
      inventory: invBySchedule.get(s.schedule_id) ?? [],
      routeStops: stopsByTrain.get(s.train_id) ?? [],
    };
  });
}

export async function getTrainAvailabilitySnapshot(
  trainOrScheduleId: string,
  date?: string
): Promise<TrainSearchResult | null> {
  const targetDate = date?.trim() || new Date().toISOString().slice(0, 10);

  const { rows } = await dbQuery<{
    schedule_id: string;
    train_id: string;
    train_number: string;
    train_name: string;
    train_type: string;
    source_code: string;
    source_name: string;
    dest_code: string;
    dest_name: string;
    journey_date: string;
    departure_time: string;
    arrival_time: string;
    distance_km: number;
    is_cancelled: boolean;
  }>(
    `SELECT
       ts.schedule_id,
       t.train_id,
       t.train_number,
       t.train_name,
       t.train_type,
       src_st.code AS source_code,
       src_st.name AS source_name,
       dst_st.code AS dest_code,
       dst_st.name AS dest_name,
       ts.journey_date::text AS journey_date,
       ts.departure_time::text AS departure_time,
       ts.arrival_time::text AS arrival_time,
       t.distance_km,
       ts.is_cancelled
     FROM train_schedules ts
     JOIN trains t ON t.train_id = ts.train_id
     JOIN stations src_st ON src_st.station_id = t.source_station_id
     JOIN stations dst_st ON dst_st.station_id = t.dest_station_id
     WHERE ts.schedule_id::text = $1
        OR (t.train_id::text = $1 AND ts.journey_date = $2::date)
        OR (t.train_number = $1 AND ts.journey_date = $2::date)
     ORDER BY ts.journey_date ASC
     LIMIT 1`,
    [trainOrScheduleId, targetDate]
  );

  const s = rows[0];
  if (!s) return null;

  const { rows: invRows } = await dbQuery<{
    inventory_id: string;
    schedule_id: string;
    class_type: CoachClass;
    total_seats: number;
    available_seats: number;
    rac_seats: number;
    waitlist_count: number;
    base_fare: string | number;
    version: number;
  }>(
    `SELECT inventory_id, schedule_id, class_type, total_seats, available_seats,
            rac_seats, waitlist_count, base_fare, version
     FROM inventory
     WHERE schedule_id = $1
     ORDER BY CASE class_type
       WHEN '1A' THEN 1
       WHEN '2A' THEN 2
       WHEN '3A' THEN 3
       WHEN 'SL' THEN 4
       ELSE 5 END`,
    [s.schedule_id]
  );

  const { rows: stopRows } = await dbQuery<{
    stop_order: number;
    station_id: number;
    station_code: string;
    station_name: string;
    city: string;
    arrival_offset_min: number;
    departure_offset_min: number;
    distance_km: number;
    halt_min: number;
  }>(
    `SELECT tr.stop_order, s.station_id, s.code AS station_code,
            s.name AS station_name, s.city, tr.arrival_offset_min,
            tr.departure_offset_min, tr.distance_km, tr.halt_min
     FROM train_routes tr
     JOIN stations s ON s.station_id = tr.station_id
     WHERE tr.train_id = $1
     ORDER BY tr.stop_order ASC`,
    [s.train_id]
  );

  const depMs = new Date(s.departure_time).getTime();
  const arrMs = new Date(s.arrival_time).getTime();

  return {
    scheduleId: s.schedule_id,
    trainId: s.train_id,
    trainNumber: s.train_number,
    trainName: s.train_name,
    trainType: s.train_type,
    sourceCode: s.source_code,
    sourceName: s.source_name,
    destCode: s.dest_code,
    destName: s.dest_name,
    journeyDate: s.journey_date,
    departureTime: s.departure_time,
    arrivalTime: s.arrival_time,
    durationMinutes: Math.max(30, Math.round((arrMs - depMs) / 60_000)),
    distanceKm: Number(s.distance_km),
    isCancelled: Boolean(s.is_cancelled),
    inventory: invRows.map((row) => ({
      inventoryId: row.inventory_id,
      scheduleId: row.schedule_id,
      classType: row.class_type,
      totalSeats: Number(row.total_seats),
      availableSeats: Number(row.available_seats),
      racSeats: Number(row.rac_seats),
      waitlistCount: Number(row.waitlist_count),
      baseFare: Number(row.base_fare),
      version: Number(row.version),
      status: deriveAvailabilityStatus(
        Number(row.available_seats),
        Number(row.rac_seats),
        Number(row.waitlist_count)
      ),
    })),
    routeStops: stopRows.map((row) => ({
      stopOrder: Number(row.stop_order),
      stationId: Number(row.station_id),
      stationCode: row.station_code,
      stationName: row.station_name,
      city: row.city,
      arrivalOffsetMin: Number(row.arrival_offset_min),
      departureOffsetMin: Number(row.departure_offset_min),
      distanceKm: Number(row.distance_km),
      haltMin: Number(row.halt_min),
    })),
  };
}
