import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/auth/jwt";
import {
  BookingConflictError,
  calculateCancellationRefund,
  cancelBookingByPnr,
  getBookingByPnr,
} from "@/lib/dao/bookings.dao";

const cancelSchema = z.object({
  pnrNumber: z.string().trim().length(10, "PNR must be 10 digits"),
});

export async function GET(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const pnr = req.nextUrl.searchParams.get("pnr")?.trim() ?? "";
  if (pnr.length !== 10) {
    return NextResponse.json({ error: "Valid 10-digit PNR required" }, { status: 400 });
  }

  const booking = await getBookingByPnr(pnr);
  if (!booking) {
    return NextResponse.json({ error: "PNR not found" }, { status: 404 });
  }
  if (user.role !== "ROLE_ADMIN" && booking.userId !== user.userId) {
    return NextResponse.json({ error: "Unauthorized PNR access" }, { status: 403 });
  }

  const preview = calculateCancellationRefund(
    booking.farePaid,
    booking.classType,
    booking.departureTime
  );
  return NextResponse.json({ booking, preview });
}

export async function POST(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json(
      { error: "Please sign in to cancel a ticket." },
      { status: 401 }
    );
  }

  try {
    const body = await req.json();
    const parsed = cancelSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid PNR" },
        { status: 400 }
      );
    }

    const res = await cancelBookingByPnr({
      pnrNumber: parsed.data.pnrNumber,
      actorUserId: user.userId,
      actorEmail: user.email,
      isAdmin: user.role === "ROLE_ADMIN",
    });

    return NextResponse.json({
      status: "CANCELLED",
      booking: res.booking,
      policyNote: res.policyNote,
      deductionAmount: res.deductionAmount,
      latencyMs: res.latencyMs,
    });
  } catch (err) {
    if (err instanceof BookingConflictError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Cancellation failed" },
      { status: 500 }
    );
  }
}
