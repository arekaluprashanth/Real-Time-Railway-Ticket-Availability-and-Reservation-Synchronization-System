import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/auth/jwt";
import { computeAlternativeRecommendations } from "@/lib/ai/predictor";
import {
  BookingConflictError,
  reserveTicketsAtomic,
} from "@/lib/dao/bookings.dao";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import type { AlternativeRecommendation } from "@/types/railsync";

const reserveSchema = z.object({
  scheduleId: z.string().uuid("Valid scheduleId is required"),
  classType: z.enum(["1A", "2A", "3A", "SL"]),
  passengers: z
    .array(
      z.object({
        name: z.string().trim().min(2, "Passenger name must be at least 2 characters").max(80),
        age: z.number().int().min(1).max(120),
        gender: z.enum(["M", "F", "OTHER"]),
        berthPreference: z.enum(["LB", "MB", "UB", "SL", "SU", "NONE"]),
      })
    )
    .min(1, "Add at least 1 passenger")
    .max(6, "Maximum 6 passengers allowed per booking"),
});

export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json(
      { error: "Please sign in to reserve tickets." },
      { status: 401 }
    );
  }

  const ip = getClientIp(req);
  const rate = checkRateLimit(`book:${ip}:${user.userId}`, 5, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: "Booking rate limit exceeded (5 submissions/min). Please wait before retrying.",
      },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSec) } }
    );
  }

  let parsedPayload: z.infer<typeof reserveSchema> | null = null;

  try {
    const body = await req.json();
    const parsed = reserveSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid booking payload" },
        { status: 400 }
      );
    }
    parsedPayload = parsed.data;

    const { booking, latencyMs } = await reserveTicketsAtomic({
      userId: user.userId,
      userEmail: user.email,
      scheduleId: parsed.data.scheduleId,
      classType: parsed.data.classType,
      passengers: parsed.data.passengers,
    });

    return NextResponse.json(
      {
        pnr: booking.pnrNumber,
        ticket: booking,
        latencyMs,
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof BookingConflictError) {
      let alternatives: AlternativeRecommendation[] = [];
      if (
        (err.code === "SOLD_OUT" || err.code === "INSUFFICIENT_SEATS") &&
        parsedPayload
      ) {
        try {
          alternatives = await computeAlternativeRecommendations({
            scheduleId: parsedPayload.scheduleId,
            classType: parsedPayload.classType,
          });
        } catch {
          alternatives = [];
        }
      }

      return NextResponse.json(
        {
          error: err.message,
          code: err.code,
          alternatives,
        },
        { status: err.status }
      );
    }

    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Booking failed" },
      { status: 500 }
    );
  }
}
