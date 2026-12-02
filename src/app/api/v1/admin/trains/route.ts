import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth/jwt";
import {
  createTrainWithSchedule,
  toggleTrainActive,
} from "@/lib/dao/admin.dao";

const createTrainSchema = z.object({
  trainNumber: z.string().trim().min(4).max(10),
  trainName: z.string().trim().min(3).max(120),
  sourceCode: z.string().trim().min(2).max(10),
  destCode: z.string().trim().min(2).max(10),
  trainType: z.string().trim().min(2).max(40).default("SUPERFAST"),
  distanceKm: z.number().int().min(20).max(4500),
  journeyDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  departureTime: z.string().regex(/^\d{2}:\d{2}$/),
  durationMinutes: z.number().int().min(30).max(3000),
});

const toggleTrainSchema = z.object({
  trainId: z.string().uuid(),
  isActive: z.boolean(),
});

export async function POST(req: NextRequest) {
  const auth = await requireRole(req, ["ROLE_ADMIN"]);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const parsed = createTrainSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid train payload" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const [hh, mm] = d.departureTime.split(":").map(Number);
    const [y, m, day] = d.journeyDate.split("-").map(Number);
    const depUtc = new Date(Date.UTC(y, m - 1, day, hh - 5, mm - 30));
    const arrUtc = new Date(depUtc.getTime() + d.durationMinutes * 60_000);

    const created = await createTrainWithSchedule({
      trainNumber: d.trainNumber,
      trainName: d.trainName,
      sourceCode: d.sourceCode,
      destCode: d.destCode,
      trainType: d.trainType,
      distanceKm: d.distanceKm,
      journeyDate: d.journeyDate,
      departureTimeIso: depUtc.toISOString(),
      arrivalTimeIso: arrUtc.toISOString(),
      actorUserId: auth.user.userId,
      actorEmail: auth.user.email,
    });

    return NextResponse.json({ status: "created", ...created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create train" },
      { status: 400 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireRole(req, ["ROLE_ADMIN"]);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const parsed = toggleTrainSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }

    const updated = await toggleTrainActive({
      trainId: parsed.data.trainId,
      isActive: parsed.data.isActive,
      actorUserId: auth.user.userId,
      actorEmail: auth.user.email,
    });

    if (!updated) {
      return NextResponse.json({ error: "Train not found" }, { status: 404 });
    }
    return NextResponse.json({ train: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Update failed" },
      { status: 500 }
    );
  }
}
