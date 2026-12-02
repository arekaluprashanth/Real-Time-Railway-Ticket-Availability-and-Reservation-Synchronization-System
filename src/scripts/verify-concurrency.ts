import { dbQuery, ensureDatabaseReady, withTransaction } from "../lib/db/client";
import {
  BookingConflictError,
  cancelBookingByPnr,
  reserveTicketsAtomic,
} from "../lib/dao/bookings.dao";
import { generateTrainAIPredictions } from "../lib/ai/predictor";

async function main() {
  console.log("1. Bootstrapping database schema & seed data...");
  await ensureDatabaseReady();

  const { rows: userRows } = await dbQuery<{ user_id: string; email: string }>(
    `SELECT user_id, email FROM users WHERE email = 'passenger@railsync.in'`
  );
  const user = userRows[0];
  if (!user) throw new Error("Passenger seed user missing");

  const { rows: targetRows } = await dbQuery<{
    schedule_id: string;
    train_id: string;
    train_number: string;
    available_seats: number;
  }>(
    `SELECT ts.schedule_id, t.train_id, t.train_number, i.available_seats
     FROM inventory i
     JOIN train_schedules ts ON ts.schedule_id = i.schedule_id
     JOIN trains t ON t.train_id = ts.train_id
     WHERE t.train_number = '12952' AND i.class_type = '1A'
     ORDER BY ts.journey_date ASC
     LIMIT 1`
  );
  const target = targetRows[0];
  if (!target) throw new Error("Target schedule missing");

  // Reset to exactly 1 seat for strict last-seat contention test
  await withTransaction(async (tx) => {
    await tx.query(
      `UPDATE inventory SET available_seats = 1 WHERE schedule_id = $1 AND class_type = '1A'`,
      [target.schedule_id]
    );
  });

  console.log(
    `2. Running 15 parallel SELECT ... FOR UPDATE booking requests for last 1A seat on ${target.train_number}...`
  );
  const results = await Promise.all(
    Array.from({ length: 15 }, (_, idx) =>
      reserveTicketsAtomic({
        userId: user.user_id,
        userEmail: user.email,
        scheduleId: target.schedule_id,
        classType: "1A",
        passengers: [
          {
            name: `Concurrency Tester ${idx + 1}`,
            age: 26,
            gender: "M",
            berthPreference: "LB",
          },
        ],
        isConcurrencyTest: true,
      })
        .then((res) => ({ ok: true as const, pnr: res.booking.pnrNumber, ms: res.latencyMs }))
        .catch((err) => ({
          ok: false as const,
          code: err instanceof BookingConflictError ? err.code : "ERROR",
        }))
    )
  );

  const confirmed = results.filter((r) => r.ok);
  const rejected = results.filter((r) => !r.ok);

  const { rows: after } = await dbQuery<{ available_seats: number }>(
    `SELECT available_seats FROM inventory WHERE schedule_id = $1 AND class_type = '1A'`,
    [target.schedule_id]
  );
  const remaining = Number(after[0]?.available_seats ?? -1);

  if (confirmed.length !== 1 || rejected.length !== 14 || remaining !== 0) {
    throw new Error(
      `Concurrency invariant failed! confirmed=${confirmed.length}, rejected=${rejected.length}, remaining=${remaining}`
    );
  }
  console.log(
    `   PASS: 1 confirmed (PNR ${confirmed[0].pnr} in ${confirmed[0].ms}ms), 14 rejected (SOLD_OUT), remaining=${remaining}`
  );

  console.log("3. Testing cancellation + instant seat restoration...");
  const cancelRes = await cancelBookingByPnr({
    pnrNumber: confirmed[0].pnr,
    actorUserId: user.user_id,
    actorEmail: user.email,
  });
  if (cancelRes.booking.status !== "CAN") {
    throw new Error("Expected booking status CAN after cancellation");
  }
  const { rows: restored } = await dbQuery<{ available_seats: number }>(
    `SELECT available_seats FROM inventory WHERE schedule_id = $1 AND class_type = '1A'`,
    [target.schedule_id]
  );
  if (Number(restored[0]?.available_seats) !== 1) {
    throw new Error("Expected seat count restored to 1 after cancellation");
  }
  console.log(
    `   PASS: Ticket cancelled, refund ₹${cancelRes.booking.refundAmount}, seat restored to 1.`
  );

  console.log("4. Verifying AI demand, sell-out probability, and alternatives...");
  const pred = await generateTrainAIPredictions(target.train_id);
  if (!pred || pred.demandForecast.length !== 14) {
    throw new Error("AI prediction forecast invalid");
  }
  console.log(
    `   PASS: AI inference in ${pred.inferenceMs}ms (Demand=${pred.demandScore}/100, Peak Sell-Out=${Math.round(
      pred.sellOutProb * 100
    )}%, Alternatives=${pred.alternatives.length})`
  );

  process.exit(0);
}

main().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
