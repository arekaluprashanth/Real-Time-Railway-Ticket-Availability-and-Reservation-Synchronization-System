import bcrypt from "bcryptjs";
import type { QueryResultRow } from "pg";

interface SeedRunner {
  query: <T extends QueryResultRow = QueryResultRow>(
    sql: string,
    params?: unknown[]
  ) => Promise<T[]>;
}

const STATIONS = [
  { code: "ADI", name: "Ahmedabad Junction", city: "Ahmedabad", state: "Gujarat" },
  { code: "MMCT", name: "Mumbai Central", city: "Mumbai", state: "Maharashtra" },
  { code: "BRC", name: "Vadodara Junction", city: "Vadodara", state: "Gujarat" },
  { code: "ST", name: "Surat", city: "Surat", state: "Gujarat" },
  { code: "RJT", name: "Rajkot Junction", city: "Rajkot", state: "Gujarat" },
  { code: "NDLS", name: "New Delhi", city: "New Delhi", state: "Delhi" },
  { code: "JP", name: "Jaipur Junction", city: "Jaipur", state: "Rajasthan" },
  { code: "PUNE", name: "Pune Junction", city: "Pune", state: "Maharashtra" },
  { code: "SBC", name: "KSR Bengaluru", city: "Bengaluru", state: "Karnataka" },
  { code: "MAS", name: "MGR Chennai Central", city: "Chennai", state: "Tamil Nadu" },
  { code: "HWH", name: "Howrah Junction", city: "Kolkata", state: "West Bengal" },
  { code: "PNBE", name: "Patna Junction", city: "Patna", state: "Bihar" },
];

interface TrainSeed {
  trainNumber: string;
  trainName: string;
  src: string;
  dst: string;
  trainType: string;
  distanceKm: number;
  depHour: number;
  depMin: number;
  durationMin: number;
  stops: Array<{ code: string; arrMin: number; depMin: number; dist: number; halt: number }>;
  fares: Record<"1A" | "2A" | "3A" | "SL", number>;
  seatProfile: "NORMAL" | "SCARCE" | "SOLDOUT_3A" | "RUSH";
}

const TRAINS: TrainSeed[] = [
  {
    trainNumber: "12952",
    trainName: "Mumbai Rajdhani Express",
    src: "ADI",
    dst: "MMCT",
    trainType: "RAJDHANI",
    distanceKm: 491,
    depHour: 6,
    depMin: 15,
    durationMin: 385,
    stops: [
      { code: "ADI", arrMin: 0, depMin: 0, dist: 0, halt: 0 },
      { code: "BRC", arrMin: 72, depMin: 77, dist: 100, halt: 5 },
      { code: "ST", arrMin: 175, depMin: 180, dist: 229, halt: 5 },
      { code: "MMCT", arrMin: 385, depMin: 385, dist: 491, halt: 0 },
    ],
    fares: { "1A": 2980, "2A": 1760, "3A": 1240, SL: 495 },
    seatProfile: "SOLDOUT_3A",
  },
  {
    trainNumber: "20902",
    trainName: "Vande Bharat Express",
    src: "ADI",
    dst: "MMCT",
    trainType: "VANDE_BHARAT",
    distanceKm: 491,
    depHour: 7,
    depMin: 10,
    durationMin: 330,
    stops: [
      { code: "ADI", arrMin: 0, depMin: 0, dist: 0, halt: 0 },
      { code: "BRC", arrMin: 58, depMin: 61, dist: 100, halt: 3 },
      { code: "ST", arrMin: 148, depMin: 151, dist: 229, halt: 3 },
      { code: "MMCT", arrMin: 330, depMin: 330, dist: 491, halt: 0 },
    ],
    fares: { "1A": 3120, "2A": 1890, "3A": 1350, SL: 540 },
    seatProfile: "SCARCE",
  },
  {
    trainNumber: "12010",
    trainName: "Shatabdi Superfast",
    src: "ADI",
    dst: "MMCT",
    trainType: "SHATABDI",
    distanceKm: 491,
    depHour: 8,
    depMin: 40,
    durationMin: 370,
    stops: [
      { code: "ADI", arrMin: 0, depMin: 0, dist: 0, halt: 0 },
      { code: "BRC", arrMin: 70, depMin: 74, dist: 100, halt: 4 },
      { code: "ST", arrMin: 169, depMin: 173, dist: 229, halt: 4 },
      { code: "MMCT", arrMin: 370, depMin: 370, dist: 491, halt: 0 },
    ],
    fares: { "1A": 2740, "2A": 1620, "3A": 1150, SL: 460 },
    seatProfile: "NORMAL",
  },
  {
    trainNumber: "12934",
    trainName: "Karnavati Express",
    src: "ADI",
    dst: "MMCT",
    trainType: "SUPERFAST",
    distanceKm: 491,
    depHour: 9,
    depMin: 30,
    durationMin: 430,
    stops: [
      { code: "ADI", arrMin: 0, depMin: 0, dist: 0, halt: 0 },
      { code: "BRC", arrMin: 82, depMin: 87, dist: 100, halt: 5 },
      { code: "ST", arrMin: 198, depMin: 203, dist: 229, halt: 5 },
      { code: "MMCT", arrMin: 430, depMin: 430, dist: 491, halt: 0 },
    ],
    fares: { "1A": 2480, "2A": 1440, "3A": 990, SL: 385 },
    seatProfile: "NORMAL",
  },
  {
    trainNumber: "22946",
    trainName: "Saurashtra Mail",
    src: "RJT",
    dst: "MMCT",
    trainType: "MAIL",
    distanceKm: 737,
    depHour: 18,
    depMin: 20,
    durationMin: 740,
    stops: [
      { code: "RJT", arrMin: 0, depMin: 0, dist: 0, halt: 0 },
      { code: "ADI", arrMin: 235, depMin: 250, dist: 246, halt: 15 },
      { code: "BRC", arrMin: 335, depMin: 340, dist: 346, halt: 5 },
      { code: "ST", arrMin: 458, depMin: 463, dist: 475, halt: 5 },
      { code: "MMCT", arrMin: 740, depMin: 740, dist: 737, halt: 0 },
    ],
    fares: { "1A": 3450, "2A": 2050, "3A": 1410, SL: 545 },
    seatProfile: "RUSH",
  },
  {
    trainNumber: "19218",
    trainName: "Saurashtra Janata Express",
    src: "RJT",
    dst: "ADI",
    trainType: "EXPRESS",
    distanceKm: 246,
    depHour: 6,
    depMin: 45,
    durationMin: 240,
    stops: [
      { code: "RJT", arrMin: 0, depMin: 0, dist: 0, halt: 0 },
      { code: "ADI", arrMin: 240, depMin: 240, dist: 246, halt: 0 },
    ],
    fares: { "1A": 1650, "2A": 980, "3A": 690, SL: 275 },
    seatProfile: "NORMAL",
  },
  {
    trainNumber: "12957",
    trainName: "Swarna Jayanti Rajdhani",
    src: "ADI",
    dst: "NDLS",
    trainType: "RAJDHANI",
    distanceKm: 934,
    depHour: 17,
    depMin: 45,
    durationMin: 830,
    stops: [
      { code: "ADI", arrMin: 0, depMin: 0, dist: 0, halt: 0 },
      { code: "JP", arrMin: 525, depMin: 535, dist: 625, halt: 10 },
      { code: "NDLS", arrMin: 830, depMin: 830, dist: 934, halt: 0 },
    ],
    fares: { "1A": 4120, "2A": 2480, "3A": 1720, SL: 680 },
    seatProfile: "SCARCE",
  },
  {
    trainNumber: "12915",
    trainName: "Ashram Superfast Express",
    src: "ADI",
    dst: "NDLS",
    trainType: "SUPERFAST",
    distanceKm: 934,
    depHour: 19,
    depMin: 20,
    durationMin: 910,
    stops: [
      { code: "ADI", arrMin: 0, depMin: 0, dist: 0, halt: 0 },
      { code: "JP", arrMin: 575, depMin: 585, dist: 625, halt: 10 },
      { code: "NDLS", arrMin: 910, depMin: 910, dist: 934, halt: 0 },
    ],
    fares: { "1A": 3650, "2A": 2150, "3A": 1490, SL: 575 },
    seatProfile: "NORMAL",
  },
  {
    trainNumber: "12007",
    trainName: "Chennai Shatabdi",
    src: "MAS",
    dst: "SBC",
    trainType: "SHATABDI",
    distanceKm: 362,
    depHour: 6,
    depMin: 0,
    durationMin: 300,
    stops: [
      { code: "MAS", arrMin: 0, depMin: 0, dist: 0, halt: 0 },
      { code: "SBC", arrMin: 300, depMin: 300, dist: 362, halt: 0 },
    ],
    fares: { "1A": 2180, "2A": 1290, "3A": 890, SL: 360 },
    seatProfile: "SOLDOUT_3A",
  },
  {
    trainNumber: "12609",
    trainName: "Bengaluru Intercity",
    src: "MAS",
    dst: "SBC",
    trainType: "EXPRESS",
    distanceKm: 362,
    depHour: 7,
    depMin: 35,
    durationMin: 355,
    stops: [
      { code: "MAS", arrMin: 0, depMin: 0, dist: 0, halt: 0 },
      { code: "SBC", arrMin: 355, depMin: 355, dist: 362, halt: 0 },
    ],
    fares: { "1A": 1950, "2A": 1140, "3A": 790, SL: 310 },
    seatProfile: "NORMAL",
  },
  {
    trainNumber: "12301",
    trainName: "Howrah Rajdhani",
    src: "HWH",
    dst: "NDLS",
    trainType: "RAJDHANI",
    distanceKm: 1451,
    depHour: 16,
    depMin: 50,
    durationMin: 1035,
    stops: [
      { code: "HWH", arrMin: 0, depMin: 0, dist: 0, halt: 0 },
      { code: "PNBE", arrMin: 400, depMin: 410, dist: 532, halt: 10 },
      { code: "NDLS", arrMin: 1035, depMin: 1035, dist: 1451, halt: 0 },
    ],
    fares: { "1A": 5120, "2A": 3040, "3A": 2150, SL: 820 },
    seatProfile: "RUSH",
  },
  {
    trainNumber: "12124",
    trainName: "Deccan Queen Express",
    src: "PUNE",
    dst: "MMCT",
    trainType: "SUPERFAST",
    distanceKm: 192,
    depHour: 7,
    depMin: 15,
    durationMin: 195,
    stops: [
      { code: "PUNE", arrMin: 0, depMin: 0, dist: 0, halt: 0 },
      { code: "MMCT", arrMin: 195, depMin: 195, dist: 192, halt: 0 },
    ],
    fares: { "1A": 1450, "2A": 860, "3A": 590, SL: 240 },
    seatProfile: "NORMAL",
  },
];

function computeInventoryForProfile(
  profile: TrainSeed["seatProfile"],
  dayOffset: number
): Record<"1A" | "2A" | "3A" | "SL", { total: number; avail: number; rac: number; wl: number }> {
  const dayFactor = Math.min(dayOffset, 7);
  if (profile === "SOLDOUT_3A") {
    return {
      "1A": { total: 24, avail: dayOffset === 0 ? 1 : 4 + dayFactor, rac: 0, wl: 0 },
      "2A": { total: 48, avail: dayOffset === 0 ? 2 : 10 + dayFactor * 2, rac: 0, wl: 0 },
      "3A": { total: 72, avail: dayOffset <= 1 ? 0 : 8 + dayFactor * 3, rac: dayOffset <= 1 ? 4 : 0, wl: dayOffset <= 1 ? 11 : 0 },
      SL: { total: 120, avail: dayOffset === 0 ? 3 : 22 + dayFactor * 4, rac: 0, wl: 0 },
    };
  }
  if (profile === "SCARCE") {
    return {
      "1A": { total: 24, avail: 2 + dayFactor, rac: 0, wl: 0 },
      "2A": { total: 48, avail: dayOffset === 0 ? 1 : 9 + dayFactor * 2, rac: 0, wl: 0 },
      "3A": { total: 72, avail: dayOffset === 0 ? 5 : 16 + dayFactor * 3, rac: 0, wl: 0 },
      SL: { total: 120, avail: 14 + dayFactor * 4, rac: 0, wl: 0 },
    };
  }
  if (profile === "RUSH") {
    return {
      "1A": { total: 24, avail: 0, rac: 2, wl: 5 },
      "2A": { total: 48, avail: dayOffset === 0 ? 3 : 12 + dayFactor, rac: 0, wl: 0 },
      "3A": { total: 72, avail: dayOffset === 0 ? 2 : 18 + dayFactor * 2, rac: 0, wl: 0 },
      SL: { total: 120, avail: dayOffset === 0 ? 0 : 20 + dayFactor * 3, rac: dayOffset === 0 ? 6 : 0, wl: dayOffset === 0 ? 14 : 0 },
    };
  }
  return {
    "1A": { total: 24, avail: 8 + dayFactor, rac: 0, wl: 0 },
    "2A": { total: 48, avail: 18 + dayFactor * 2, rac: 0, wl: 0 },
    "3A": { total: 72, avail: 34 + dayFactor * 3, rac: 0, wl: 0 },
    SL: { total: 120, avail: 56 + dayFactor * 4, rac: 0, wl: 0 },
  };
}

export async function seedDatabase(db: SeedRunner): Promise<void> {
  // 1. Seed stations
  const stationMap = new Map<string, number>();
  for (const st of STATIONS) {
    const rows = await db.query<{ station_id: number }>(
      `INSERT INTO stations (code, name, city, state)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
       RETURNING station_id`,
      [st.code, st.name, st.city, st.state]
    );
    stationMap.set(st.code, rows[0].station_id);
  }

  // 2. Seed demo users (bcrypt cost 12 per SRS FR-01 & 3.5.1) in parallel
  const [passengerHash, adminHash, auditorHash] = await Promise.all([
    bcrypt.hash("Passenger@123", 12),
    bcrypt.hash("Admin@123", 12),
    bcrypt.hash("Auditor@123", 12),
  ]);

  const passengerUser = await db.query<{ user_id: string }>(
    `INSERT INTO users (name, email, password_hash, role, phone)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name
     RETURNING user_id`,
    ["Arekalu Prashanth", "passenger@railsync.in", passengerHash, "ROLE_PASSENGER", "+91-9876543210"]
  );

  const adminUser = await db.query<{ user_id: string }>(
    `INSERT INTO users (name, email, password_hash, role, phone)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name
     RETURNING user_id`,
    ["RailSync Control Admin", "admin@railsync.in", adminHash, "ROLE_ADMIN", "+91-9800011122"]
  );

  await db.query(
    `INSERT INTO users (name, email, password_hash, role, phone)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name`,
    ["Prof. Mansi Pujari (Auditor)", "auditor@railsync.in", auditorHash, "ROLE_AUDITOR", "+91-9800022233"]
  );

  // 3. Seed trains, routes, schedules (today + next 10 days), and class inventory
  const now = new Date();
  const baseDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

  let sampleScheduleId: string | null = null;
  let sampleTrainId: string | null = null;

  for (const t of TRAINS) {
    const srcId = stationMap.get(t.src)!;
    const dstId = stationMap.get(t.dst)!;

    const trainRows = await db.query<{ train_id: string }>(
      `INSERT INTO trains (train_number, train_name, source_station_id, dest_station_id, train_type, distance_km)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (train_number) DO UPDATE SET train_name = EXCLUDED.train_name
       RETURNING train_id`,
      [t.trainNumber, t.trainName, srcId, dstId, t.trainType, t.distanceKm]
    );
    const trainId = trainRows[0].train_id;
    if (!sampleTrainId) sampleTrainId = trainId;

    for (let idx = 0; idx < t.stops.length; idx++) {
      const stop = t.stops[idx];
      await db.query(
        `INSERT INTO train_routes (train_id, station_id, stop_order, arrival_offset_min, departure_offset_min, distance_km, halt_min)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (train_id, stop_order) DO NOTHING`,
        [
          trainId,
          stationMap.get(stop.code)!,
          idx + 1,
          stop.arrMin,
          stop.depMin,
          stop.dist,
          stop.halt,
        ]
      );
    }

    for (let dayOffset = 0; dayOffset <= 10; dayOffset++) {
      const jDate = new Date(baseDate.getTime() + dayOffset * 86_400_000);
      const journeyDateStr = jDate.toISOString().slice(0, 10);

      // IST offset (+05:30) stored cleanly in UTC ISO timestamps
      const depUtc = new Date(
        Date.UTC(
          jDate.getUTCFullYear(),
          jDate.getUTCMonth(),
          jDate.getUTCDate(),
          t.depHour - 5,
          t.depMin - 30
        )
      );
      const arrUtc = new Date(depUtc.getTime() + t.durationMin * 60_000);

      const schedRows = await db.query<{ schedule_id: string }>(
        `INSERT INTO train_schedules (train_id, journey_date, departure_time, arrival_time)
         VALUES ($1, $2::date, $3::timestamptz, $4::timestamptz)
         ON CONFLICT (train_id, journey_date) DO UPDATE SET departure_time = EXCLUDED.departure_time
         RETURNING schedule_id`,
        [trainId, journeyDateStr, depUtc.toISOString(), arrUtc.toISOString()]
      );
      const scheduleId = schedRows[0].schedule_id;
      if (!sampleScheduleId && t.trainNumber === "12952" && dayOffset === 0) {
        sampleScheduleId = scheduleId;
      }

      const invProfile = computeInventoryForProfile(t.seatProfile, dayOffset);
      for (const classType of ["1A", "2A", "3A", "SL"] as const) {
        const spec = invProfile[classType];
        await db.query(
          `INSERT INTO inventory (schedule_id, class_type, total_seats, available_seats, rac_seats, waitlist_count, base_fare)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (schedule_id, class_type) DO NOTHING`,
          [
            scheduleId,
            classType,
            spec.total,
            spec.avail,
            spec.rac,
            spec.wl,
            t.fares[classType],
          ]
        );
      }
    }
  }

  // 4. Seed sample booking so PNR lookup & history work immediately
  if (sampleScheduleId && passengerUser[0]) {
    const pnr = "8472910345";
    const bookingRows = await db.query<{ booking_id: string }>(
      `INSERT INTO bookings (pnr_number, user_id, schedule_id, class_type, fare_paid, status)
       VALUES ($1, $2, $3, '2A', 1848.00, 'CNF')
       ON CONFLICT (pnr_number) DO NOTHING
       RETURNING booking_id`,
      [pnr, passengerUser[0].user_id, sampleScheduleId]
    );
    if (bookingRows[0]) {
      await db.query(
        `INSERT INTO passengers (booking_id, name, age, gender, berth_preference, allocated_seat)
         VALUES ($1, 'Arekalu Prashanth', 21, 'M', 'LB', 'A1-24 (LB)')`,
        [bookingRows[0].booking_id]
      );
    }
  }

  // 5. System settings & initial audit/sync records
  await db.query(
    `INSERT INTO system_settings (key, value)
     VALUES ('ai_service_enabled', '{"enabled": true}'::jsonb)
     ON CONFLICT (key) DO NOTHING`
  );

  if (sampleScheduleId && sampleTrainId) {
    await db.query(
      `INSERT INTO sync_events (event_type, schedule_id, train_id, train_number, class_type, available_seats, total_seats, delta, message)
       VALUES ('INVENTORY_SYNC', $1, $2, '12952', '1A', 1, 24, 0, 'Low availability alert: 1 seat remaining in 1A on 12952 Mumbai Rajdhani Express')`,
      [sampleScheduleId, sampleTrainId]
    );
  }

  await db.query(
    `INSERT INTO audit_logs (actor_user_id, actor_email, action, entity_type, entity_id, details, latency_ms)
     VALUES ($1, 'admin@railsync.in', 'SYSTEM_BOOTSTRAP', 'DATABASE', 'railsync', '{"tables": 11, "trains": 12}'::jsonb, 18.4)`,
    [adminUser[0].user_id]
  );
}
