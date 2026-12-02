import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth/jwt";
import { dbQuery, withTransaction } from "@/lib/db/client";
import { recordAndBroadcastSyncEvent } from "@/lib/sync/broadcaster";

const simSchema = z.object({
  action: z.enum(["BOOK_SYNTHETIC", "RELEASE_SYNTHETIC", "TOGGLE_AI"]),
  scheduleId: z.string().uuid().optional(),
  classType: z.enum(["1A", "2A", "3A", "SL"]).optional(),
  aiEnabled: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["ROLE_ADMIN"]);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const parsed = simSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid simulation action" }, { status: 400 });
    }

    const { action, scheduleId, classType, aiEnabled } = parsed.data;

    if (action === "TOGGLE_AI") {
      const nextState = aiEnabled !== undefined ? aiEnabled : true;
      await dbQuery(
        `INSERT INTO system_settings (key, value, updated_at)
         VALUES ('ai_service_enabled', $1::jsonb, NOW())
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
        [JSON.stringify({ enabled: nextState })]
      );
      await dbQuery(
        `INSERT INTO audit_logs (actor_user_id, actor_email, action, entity_type, entity_id, details)
         VALUES ($1, $2, 'AI_SERVICE_TOGGLED', 'SYSTEM', 'ai_service_enabled', $3::jsonb)`,
        [auth.user.userId, auth.user.email, JSON.stringify({ enabled: nextState })]
      );
      return NextResponse.json({ aiServiceEnabled: nextState });
    }

    const event = await withTransaction(async (tx) => {
      const targetQuery = scheduleId && classType
        ? `SELECT i.inventory_id, i.schedule_id, i.class_type, i.available_seats, i.total_seats,
                  t.train_id, t.train_number
           FROM inventory i
           JOIN train_schedules ts ON ts.schedule_id = i.schedule_id
           JOIN trains t ON t.train_id = ts.train_id
           WHERE i.schedule_id = $1 AND i.class_type = $2
           FOR UPDATE OF i`
        : `SELECT i.inventory_id, i.schedule_id, i.class_type, i.available_seats, i.total_seats,
                  t.train_id, t.train_number
           FROM inventory i
           JOIN train_schedules ts ON ts.schedule_id = i.schedule_id
           JOIN trains t ON t.train_id = ts.train_id
           WHERE ts.journey_date = CURRENT_DATE
             AND (${action === "BOOK_SYNTHETIC" ? "i.available_seats > 0" : "i.available_seats < i.total_seats"})
           ORDER BY i.available_seats ASC
           LIMIT 1
           FOR UPDATE OF i`;

      const params = scheduleId && classType ? [scheduleId, classType] : [];
      const { rows } = await tx.query<{
        inventory_id: string;
        schedule_id: string;
        class_type: "1A" | "2A" | "3A" | "SL";
        available_seats: number;
        total_seats: number;
        train_id: string;
        train_number: string;
      }>(targetQuery, params);

      const inv = rows[0];
      if (!inv) {
        throw new Error(
          action === "BOOK_SYNTHETIC"
            ? "No available seats left to decrement in today's schedules."
            : "All seats are already at full capacity."
        );
      }

      const delta = action === "BOOK_SYNTHETIC" ? -1 : 1;
      const nextAvail = Math.max(
        0,
        Math.min(Number(inv.total_seats), Number(inv.available_seats) + delta)
      );

      await tx.query(
        `UPDATE inventory SET available_seats = $1, version = version + 1 WHERE inventory_id = $2`,
        [nextAvail, inv.inventory_id]
      );

      const eventType =
        delta < 0
          ? nextAvail === 0
            ? "SOLD_OUT"
            : "INVENTORY_SYNC"
          : "INVENTORY_RESTORED";

      const message =
        eventType === "SOLD_OUT"
          ? `SOLD OUT: ${inv.train_number} (${inv.class_type}) reached 0 seats.`
          : eventType === "INVENTORY_RESTORED"
          ? `Seat released: ${inv.train_number} (${inv.class_type}) now has ${nextAvail} seats.`
          : nextAvail <= 2
          ? `Low availability: Only ${nextAvail} seat(s) left on ${inv.train_number} (${inv.class_type})!`
          : `Live stream: ${inv.train_number} (${inv.class_type}) updated to ${nextAvail} seats.`;

      return recordAndBroadcastSyncEvent(tx, {
        eventType,
        scheduleId: inv.schedule_id,
        trainId: inv.train_id,
        trainNumber: inv.train_number,
        classType: inv.class_type,
        availableSeats: nextAvail,
        totalSeats: Number(inv.total_seats),
        delta,
        message,
      });
    });

    return NextResponse.json({ event });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Simulation failed" },
      { status: 400 }
    );
  }
}
