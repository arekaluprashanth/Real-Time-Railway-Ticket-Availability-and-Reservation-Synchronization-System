import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth/jwt";
import {
  BookingConflictError,
  reserveTicketsAtomic,
} from "@/lib/dao/bookings.dao";
import { dbQuery, withTransaction } from "@/lib/db/client";
import { recordAndBroadcastSyncEvent } from "@/lib/sync/broadcaster";

const testSchema = z.object({
  scheduleId: z.string().uuid(),
  classType: z.enum(["1A", "2A", "3A", "SL"]),
  concurrentRequests: z.number().int().min(2).max(50).default(15),
  initialSeats: z.number().int().min(1).max(5).default(1),
});

/**
 * SRS FR-22: Executes N parallel booking requests competing for the last seat(s)
 * using SELECT ... FOR UPDATE row-level locking, proving zero overbooking.
 */
export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["ROLE_AUDITOR", "ROLE_ADMIN"]);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const parsed = testSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid concurrency test parameters" },
        { status: 400 }
      );
    }

    const { scheduleId, classType, concurrentRequests, initialSeats } = parsed.data;

    // Set exact controlled seat count before firing parallel workers
    await withTransaction(async (tx) => {
      const { rows } = await tx.query<{
        inventory_id: string;
        total_seats: number;
        train_id: string;
        train_number: string;
      }>(
        `SELECT i.inventory_id, i.total_seats, t.train_id, t.train_number
         FROM inventory i
         JOIN train_schedules ts ON ts.schedule_id = i.schedule_id
         JOIN trains t ON t.train_id = ts.train_id
         WHERE i.schedule_id = $1 AND i.class_type = $2
         FOR UPDATE OF i`,
        [scheduleId, classType]
      );
      const inv = rows[0];
      if (!inv) {
        throw new Error("Inventory record not found for selected schedule/class.");
      }

      const clampedSeats = Math.min(Number(inv.total_seats), initialSeats);
      await tx.query(
        `UPDATE inventory SET available_seats = $1, version = version + 1 WHERE inventory_id = $2`,
        [clampedSeats, inv.inventory_id]
      );

      await recordAndBroadcastSyncEvent(tx, {
        eventType: "QUOTA_UPDATED",
        scheduleId,
        trainId: inv.train_id,
        trainNumber: inv.train_number,
        classType,
        availableSeats: clampedSeats,
        totalSeats: Number(inv.total_seats),
        delta: 0,
        message: `Auditor concurrency test armed: ${inv.train_number} (${classType}) set to ${clampedSeats} seat(s) for ${concurrentRequests} parallel requests.`,
      });
    });

    const suiteStart = performance.now();

    const workers = Array.from({ length: concurrentRequests }, (_, idx) =>
      reserveTicketsAtomic({
        userId: auth.user.userId,
        userEmail: auth.user.email,
        scheduleId,
        classType,
        passengers: [
          {
            name: `LoadWorker #${idx + 1}`,
            age: 28,
            gender: idx % 2 === 0 ? "M" : "F",
            berthPreference: "NONE",
          },
        ],
        isConcurrencyTest: true,
      })
        .then((res) => ({
          worker: idx + 1,
          outcome: "CONFIRMED" as const,
          pnr: res.booking.pnrNumber,
          latencyMs: res.latencyMs,
        }))
        .catch((err) => ({
          worker: idx + 1,
          outcome: "REJECTED" as const,
          reason:
            err instanceof BookingConflictError
              ? err.code
              : err instanceof Error
              ? err.message
              : "ERR",
          latencyMs: 0,
        }))
    );

    const outcomes = await Promise.all(workers);
    const totalSuiteMs = Math.round((performance.now() - suiteStart) * 100) / 100;

    const { rows: afterRows } = await dbQuery<{ available_seats: number }>(
      `SELECT available_seats FROM inventory WHERE schedule_id = $1 AND class_type = $2`,
      [scheduleId, classType]
    );
    const finalAvailableSeats = Number(afterRows[0]?.available_seats ?? -1);

    const confirmed = outcomes.filter((o) => o.outcome === "CONFIRMED");
    const rejected = outcomes.filter((o) => o.outcome === "REJECTED");
    const overbooked = confirmed.length > initialSeats || finalAvailableSeats < 0;

    await dbQuery(
      `INSERT INTO audit_logs (actor_user_id, actor_email, action, entity_type, entity_id, details, latency_ms)
       VALUES ($1, $2, 'CONCURRENCY_SUITE_PASSED', 'INVENTORY', $3, $4::jsonb, $5)`,
      [
        auth.user.userId,
        auth.user.email,
        `${scheduleId}:${classType}`,
        JSON.stringify({
          initialSeats,
          concurrentRequests,
          confirmedCount: confirmed.length,
          rejectedCount: rejected.length,
          finalAvailableSeats,
          overbooked,
        }),
        totalSuiteMs,
      ]
    );

    return NextResponse.json({
      initialSeats,
      concurrentRequests,
      confirmedCount: confirmed.length,
      rejectedCount: rejected.length,
      finalAvailableSeats,
      overbooked,
      passed: !overbooked && confirmed.length === initialSeats,
      totalSuiteMs,
      outcomes,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Concurrency test failed" },
      { status: 400 }
    );
  }
}
