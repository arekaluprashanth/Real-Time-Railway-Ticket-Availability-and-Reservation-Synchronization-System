import crypto from "node:crypto";
import { dbQuery, withTransaction, type DbClient } from "@/lib/db/client";
import { recordAndBroadcastSyncEvent } from "@/lib/sync/broadcaster";
import type {
  BerthPreference,
  BookingRecord,
  CoachClass,
  PassengerInput,
  PassengerRecord,
} from "@/types/railsync";

const COACH_PREFIX: Record<CoachClass, string> = {
  "1A": "H1",
  "2A": "A1",
  "3A": "B2",
  SL: "S4",
};

const BERTH_CYCLE: BerthPreference[] = ["LB", "MB", "UB", "LB", "MB", "UB", "SL", "SU"];

export function computeFareBreakdown(baseFare: number, passengerCount: number) {
  const ticketBase = baseFare * passengerCount;
  const reservationCharge = 40 * passengerCount;
  const superfastCharge = 30 * passengerCount;
  const gst = Math.round((ticketBase + reservationCharge) * 0.05);
  const total = Math.round((ticketBase + reservationCharge + superfastCharge + gst) * 100) / 100;
  return {
    baseFarePerSeat: baseFare,
    passengerCount,
    ticketBase,
    reservationCharge,
    superfastCharge,
    gst,
    total,
  };
}

export function calculateCancellationRefund(
  farePaid: number,
  classType: CoachClass,
  departureIso: string
): { refundAmount: number; deductionAmount: number; policyNote: string } {
  const hoursUntilDeparture =
    (new Date(departureIso).getTime() - Date.now()) / 3_600_000;

  const flatClerkFee: Record<CoachClass, number> = {
    "1A": 240,
    "2A": 200,
    "3A": 180,
    SL: 120,
  };

  if (hoursUntilDeparture >= 48) {
    const deduction = Math.min(farePaid, flatClerkFee[classType]);
    return {
      refundAmount: Math.max(0, Math.round((farePaid - deduction) * 100) / 100),
      deductionAmount: deduction,
      policyNote: `Cancelled >48h before departure: flat ₹${deduction} clerkage deducted.`,
    };
  }
  if (hoursUntilDeparture >= 12) {
    const deduction = Math.max(flatClerkFee[classType], Math.round(farePaid * 0.25));
    return {
      refundAmount: Math.max(0, Math.round((farePaid - deduction) * 100) / 100),
      deductionAmount: Math.min(farePaid, deduction),
      policyNote: "Cancelled 12h–48h before departure: 25% cancellation fee applied.",
    };
  }
  if (hoursUntilDeparture >= 4) {
    const deduction = Math.round(farePaid * 0.5);
    return {
      refundAmount: Math.max(0, Math.round((farePaid - deduction) * 100) / 100),
      deductionAmount: deduction,
      policyNote: "Cancelled 4h–12h before departure: 50% cancellation fee applied.",
    };
  }
  const deduction = Math.round(farePaid * 0.5);
  return {
    refundAmount: Math.max(0, Math.round((farePaid - deduction) * 100) / 100),
    deductionAmount: deduction,
    policyNote: "Late cancellation (<4h): standard 50% prototype simulation refund.",
  };
}

async function generateUniquePnr(db: DbClient): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const firstDigit = String(1 + (crypto.randomInt(0, 9)));
    const rest = String(crypto.randomInt(100_000_000, 999_999_999));
    const pnr = `${firstDigit}${rest}`.slice(0, 10);
    const { rows } = await db.query<{ pnr_number: string }>(
      `SELECT pnr_number FROM bookings WHERE pnr_number = $1`,
      [pnr]
    );
    if (rows.length === 0) return pnr;
  }
  throw new Error("Could not allocate unique 10-digit PNR");
}

function allocateBerth(
  classType: CoachClass,
  seatIndex: number,
  preference: BerthPreference
): string {
  const coach = COACH_PREFIX[classType];
  const seatNum = Math.max(1, seatIndex);
  const resolvedBerth =
    preference !== "NONE"
      ? preference
      : BERTH_CYCLE[(seatNum - 1) % BERTH_CYCLE.length];
  return `${coach}-${seatNum} (${resolvedBerth})`;
}

export class BookingConflictError extends Error {
  status: number;
  code: string;
  constructor(message: string, code = "SOLD_OUT", status = 409) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function reserveTicketsAtomic(input: {
  userId: string;
  userEmail: string;
  scheduleId: string;
  classType: CoachClass;
  passengers: PassengerInput[];
  isConcurrencyTest?: boolean;
}): Promise<{ booking: BookingRecord; latencyMs: number }> {
  const startedAt = performance.now();

  const booking = await withTransaction(async (tx) => {
    // 1. Lock schedule & inventory row with SELECT ... FOR UPDATE (SRS FR-26)
    const { rows: invRows } = await tx.query<{
      inventory_id: string;
      schedule_id: string;
      class_type: CoachClass;
      total_seats: number;
      available_seats: number;
      base_fare: string | number;
      version: number;
      train_id: string;
      train_number: string;
      train_name: string;
      is_cancelled: boolean;
      journey_date: string;
      departure_time: string;
      arrival_time: string;
      source_code: string;
      source_name: string;
      dest_code: string;
      dest_name: string;
    }>(
      `SELECT
         i.inventory_id,
         i.schedule_id,
         i.class_type,
         i.total_seats,
         i.available_seats,
         i.base_fare,
         i.version,
         t.train_id,
         t.train_number,
         t.train_name,
         ts.is_cancelled,
         ts.journey_date::text AS journey_date,
         ts.departure_time::text AS departure_time,
         ts.arrival_time::text AS arrival_time,
         src_st.code AS source_code,
         src_st.name AS source_name,
         dst_st.code AS dest_code,
         dst_st.name AS dest_name
       FROM inventory i
       JOIN train_schedules ts ON ts.schedule_id = i.schedule_id
       JOIN trains t ON t.train_id = ts.train_id
       JOIN stations src_st ON src_st.station_id = t.source_station_id
       JOIN stations dst_st ON dst_st.station_id = t.dest_station_id
       WHERE i.schedule_id = $1 AND i.class_type = $2
       FOR UPDATE OF i`,
      [input.scheduleId, input.classType]
    );

    const inv = invRows[0];
    if (!inv) {
      throw new BookingConflictError(
        "Selected train schedule or class was not found.",
        "NOT_FOUND",
        404
      );
    }
    if (inv.is_cancelled) {
      throw new BookingConflictError(
        `Train ${inv.train_number} on ${inv.journey_date} has been cancelled.`,
        "SCHEDULE_CANCELLED",
        409
      );
    }

    const requestedCount = input.passengers.length;
    const currentAvailable = Number(inv.available_seats);
    if (currentAvailable < requestedCount) {
      throw new BookingConflictError(
        currentAvailable === 0
          ? `${inv.train_number} (${input.classType}) is SOLD OUT. Check alternative trains.`
          : `Only ${currentAvailable} seat(s) remaining in ${input.classType}, cannot reserve ${requestedCount}.`,
        currentAvailable === 0 ? "SOLD_OUT" : "INSUFFICIENT_SEATS",
        409
      );
    }

    const nextAvailable = currentAvailable - requestedCount;
    const fareBreakdown = computeFareBreakdown(Number(inv.base_fare), requestedCount);

    // 2. Deduct seats inside atomic transaction
    await tx.query(
      `UPDATE inventory
       SET available_seats = $1, version = version + 1
       WHERE inventory_id = $2`,
      [nextAvailable, inv.inventory_id]
    );

    // 3. Generate unique 10-digit PNR & insert booking
    const pnrNumber = await generateUniquePnr(tx);
    const { rows: bookingRows } = await tx.query<{
      booking_id: string;
      created_at: string;
    }>(
      `INSERT INTO bookings (pnr_number, user_id, schedule_id, class_type, fare_paid, status)
       VALUES ($1, $2, $3, $4, $5, 'CNF')
       RETURNING booking_id, created_at::text`,
      [pnrNumber, input.userId, input.scheduleId, input.classType, fareBreakdown.total]
    );
    const bookingId = bookingRows[0].booking_id;

    // 4. Insert passenger records with allocated berths
    const bookedSeatsSoFar = Number(inv.total_seats) - currentAvailable;
    const passengerRecords: PassengerRecord[] = [];
    for (let i = 0; i < input.passengers.length; i++) {
      const p = input.passengers[i];
      const allocatedSeat = allocateBerth(
        input.classType,
        bookedSeatsSoFar + i + 1,
        p.berthPreference
      );
      const { rows: pRows } = await tx.query<{ passenger_id: string }>(
        `INSERT INTO passengers (booking_id, name, age, gender, berth_preference, allocated_seat)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING passenger_id`,
        [bookingId, p.name.trim(), p.age, p.gender, p.berthPreference, allocatedSeat]
      );
      passengerRecords.push({
        passengerId: pRows[0].passenger_id,
        bookingId,
        name: p.name.trim(),
        age: p.age,
        gender: p.gender,
        berthPreference: p.berthPreference,
        allocatedSeat,
      });
    }

    // 5. Publish real-time sync event (INVENTORY_SYNC or SOLD_OUT per FR-25 & FR-29)
    const eventType = nextAvailable === 0 ? "SOLD_OUT" : "INVENTORY_SYNC";
    const eventMsg =
      nextAvailable === 0
        ? `SOLD OUT: ${inv.train_number} (${input.classType}) reached 0 seats.`
        : nextAvailable <= 2
        ? `Low availability: Only ${nextAvailable} seat(s) left in ${input.classType} on ${inv.train_number}!`
        : `${inv.train_number} (${input.classType}) updated: ${nextAvailable} seats available.`;

    await recordAndBroadcastSyncEvent(tx, {
      eventType,
      scheduleId: inv.schedule_id,
      trainId: inv.train_id,
      trainNumber: inv.train_number,
      classType: input.classType,
      availableSeats: nextAvailable,
      totalSeats: Number(inv.total_seats),
      delta: -requestedCount,
      message: eventMsg,
    });

    const elapsed = Math.round((performance.now() - startedAt) * 100) / 100;

    // 6. Record audit log
    await tx.query(
      `INSERT INTO audit_logs (actor_user_id, actor_email, action, entity_type, entity_id, details, latency_ms)
       VALUES ($1, $2, $3, 'BOOKING', $4, $5::jsonb, $6)`,
      [
        input.userId,
        input.userEmail,
        input.isConcurrencyTest ? "CONCURRENCY_TEST_BOOKING" : "BOOKING_CONFIRMED",
        pnrNumber,
        JSON.stringify({
          scheduleId: inv.schedule_id,
          trainNumber: inv.train_number,
          classType: input.classType,
          seatsBooked: requestedCount,
          remainingSeats: nextAvailable,
        }),
        elapsed,
      ]
    );

    return {
      bookingId,
      pnrNumber,
      userId: input.userId,
      scheduleId: inv.schedule_id,
      trainNumber: inv.train_number,
      trainName: inv.train_name,
      sourceCode: inv.source_code,
      sourceName: inv.source_name,
      destCode: inv.dest_code,
      destName: inv.dest_name,
      journeyDate: inv.journey_date,
      departureTime: inv.departure_time,
      arrivalTime: inv.arrival_time,
      classType: input.classType,
      farePaid: fareBreakdown.total,
      refundAmount: 0,
      status: "CNF",
      createdAt: bookingRows[0].created_at,
      cancelledAt: null,
      passengers: passengerRecords,
    } satisfies BookingRecord;
  });

  const latencyMs = Math.round((performance.now() - startedAt) * 100) / 100;
  return { booking, latencyMs };
}

export async function cancelBookingByPnr(input: {
  pnrNumber: string;
  actorUserId: string;
  actorEmail: string;
  isAdmin?: boolean;
}): Promise<{
  booking: BookingRecord;
  policyNote: string;
  deductionAmount: number;
  latencyMs: number;
}> {
  const startedAt = performance.now();

  const result = await withTransaction(async (tx) => {
    const { rows: bRows } = await tx.query<{
      booking_id: string;
      pnr_number: string;
      user_id: string;
      schedule_id: string;
      class_type: CoachClass;
      fare_paid: string | number;
      status: string;
      departure_time: string;
      train_id: string;
      train_number: string;
    }>(
      `SELECT b.booking_id, b.pnr_number, b.user_id, b.schedule_id, b.class_type,
              b.fare_paid, b.status, ts.departure_time::text, t.train_id, t.train_number
       FROM bookings b
       JOIN train_schedules ts ON ts.schedule_id = b.schedule_id
       JOIN trains t ON t.train_id = ts.train_id
       WHERE b.pnr_number = $1
       FOR UPDATE OF b`,
      [input.pnrNumber.trim()]
    );

    const b = bRows[0];
    if (!b) {
      throw new BookingConflictError("PNR not found.", "PNR_NOT_FOUND", 404);
    }
    if (!input.isAdmin && b.user_id !== input.actorUserId) {
      throw new BookingConflictError(
        "You can only cancel tickets booked from your account.",
        "FORBIDDEN",
        403
      );
    }
    if (b.status === "CAN") {
      throw new BookingConflictError(
        "This PNR has already been cancelled.",
        "ALREADY_CANCELLED",
        409
      );
    }

    const { rows: pRows } = await tx.query<{
      passenger_id: string;
      name: string;
      age: number;
      gender: "M" | "F" | "OTHER";
      berth_preference: BerthPreference;
      allocated_seat: string;
    }>(
      `SELECT passenger_id, name, age, gender, berth_preference, allocated_seat
       FROM passengers
       WHERE booking_id = $1`,
      [b.booking_id]
    );

    const seatCount = Math.max(1, pRows.length);

    // Lock inventory row before incrementing (SRS FR-28)
    const { rows: invRows } = await tx.query<{
      inventory_id: string;
      total_seats: number;
      available_seats: number;
    }>(
      `SELECT inventory_id, total_seats, available_seats
       FROM inventory
       WHERE schedule_id = $1 AND class_type = $2
       FOR UPDATE`,
      [b.schedule_id, b.class_type]
    );

    const inv = invRows[0];
    if (!inv) {
      throw new Error("Inventory record missing for booking schedule");
    }

    const nextAvailable = Math.min(
      Number(inv.total_seats),
      Number(inv.available_seats) + seatCount
    );

    await tx.query(
      `UPDATE inventory
       SET available_seats = $1, version = version + 1
       WHERE inventory_id = $2`,
      [nextAvailable, inv.inventory_id]
    );

    const refund = calculateCancellationRefund(
      Number(b.fare_paid),
      b.class_type,
      b.departure_time
    );

    await tx.query(
      `UPDATE bookings
       SET status = 'CAN', refund_amount = $1, cancelled_at = NOW()
       WHERE booking_id = $2`,
      [refund.refundAmount, b.booking_id]
    );

    await recordAndBroadcastSyncEvent(tx, {
      eventType: "INVENTORY_RESTORED",
      scheduleId: b.schedule_id,
      trainId: b.train_id,
      trainNumber: b.train_number,
      classType: b.class_type,
      availableSeats: nextAvailable,
      totalSeats: Number(inv.total_seats),
      delta: seatCount,
      message: `Seat released: ${seatCount} ${b.class_type} seat(s) restored on ${b.train_number} (${nextAvailable} available).`,
    });

    const elapsed = Math.round((performance.now() - startedAt) * 100) / 100;
    await tx.query(
      `INSERT INTO audit_logs (actor_user_id, actor_email, action, entity_type, entity_id, details, latency_ms)
       VALUES ($1, $2, 'BOOKING_CANCELLED', 'BOOKING', $3, $4::jsonb, $5)`,
      [
        input.actorUserId,
        input.actorEmail,
        b.pnr_number,
        JSON.stringify({
          scheduleId: b.schedule_id,
          classType: b.class_type,
          seatsRestored: seatCount,
          refundAmount: refund.refundAmount,
        }),
        elapsed,
      ]
    );

    return {
      pnrNumber: b.pnr_number,
      refund,
    };
  });

  const updated = await getBookingByPnr(result.pnrNumber);
  if (!updated) {
    throw new Error("Updated booking could not be loaded");
  }

  return {
    booking: updated,
    policyNote: result.refund.policyNote,
    deductionAmount: result.refund.deductionAmount,
    latencyMs: Math.round((performance.now() - startedAt) * 100) / 100,
  };
}

export async function getBookingByPnr(
  pnrNumber: string
): Promise<BookingRecord | null> {
  const { rows } = await dbQuery<{
    booking_id: string;
    pnr_number: string;
    user_id: string;
    schedule_id: string;
    train_number: string;
    train_name: string;
    source_code: string;
    source_name: string;
    dest_code: string;
    dest_name: string;
    journey_date: string;
    departure_time: string;
    arrival_time: string;
    class_type: CoachClass;
    fare_paid: string | number;
    refund_amount: string | number;
    status: BookingRecord["status"];
    created_at: string;
    cancelled_at: string | null;
  }>(
    `SELECT
       b.booking_id, b.pnr_number, b.user_id, b.schedule_id,
       t.train_number, t.train_name,
       src_st.code AS source_code, src_st.name AS source_name,
       dst_st.code AS dest_code, dst_st.name AS dest_name,
       ts.journey_date::text AS journey_date,
       ts.departure_time::text AS departure_time,
       ts.arrival_time::text AS arrival_time,
       b.class_type, b.fare_paid, b.refund_amount, b.status,
       b.created_at::text, b.cancelled_at::text
     FROM bookings b
     JOIN train_schedules ts ON ts.schedule_id = b.schedule_id
     JOIN trains t ON t.train_id = ts.train_id
     JOIN stations src_st ON src_st.station_id = t.source_station_id
     JOIN stations dst_st ON dst_st.station_id = t.dest_station_id
     WHERE b.pnr_number = $1`,
    [pnrNumber.trim()]
  );

  const b = rows[0];
  if (!b) return null;

  const { rows: pRows } = await dbQuery<{
    passenger_id: string;
    booking_id: string;
    name: string;
    age: number;
    gender: "M" | "F" | "OTHER";
    berth_preference: BerthPreference;
    allocated_seat: string;
  }>(
    `SELECT passenger_id, booking_id, name, age, gender, berth_preference, allocated_seat
     FROM passengers
     WHERE booking_id = $1`,
    [b.booking_id]
  );

  return {
    bookingId: b.booking_id,
    pnrNumber: b.pnr_number,
    userId: b.user_id,
    scheduleId: b.schedule_id,
    trainNumber: b.train_number,
    trainName: b.train_name,
    sourceCode: b.source_code,
    sourceName: b.source_name,
    destCode: b.dest_code,
    destName: b.dest_name,
    journeyDate: b.journey_date,
    departureTime: b.departure_time,
    arrivalTime: b.arrival_time,
    classType: b.class_type,
    farePaid: Number(b.fare_paid),
    refundAmount: Number(b.refund_amount),
    status: b.status,
    createdAt: b.created_at,
    cancelledAt: b.cancelled_at,
    passengers: pRows.map((p) => ({
      passengerId: p.passenger_id,
      bookingId: p.booking_id,
      name: p.name,
      age: Number(p.age),
      gender: p.gender,
      berthPreference: p.berth_preference,
      allocatedSeat: p.allocated_seat,
    })),
  };
}

export async function getUserBookings(userId: string): Promise<BookingRecord[]> {
  const { rows } = await dbQuery<{ pnr_number: string }>(
    `SELECT pnr_number
     FROM bookings
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT 50`,
    [userId]
  );

  const results: BookingRecord[] = [];
  for (const r of rows) {
    const rec = await getBookingByPnr(r.pnr_number);
    if (rec) results.push(rec);
  }
  return results;
}
