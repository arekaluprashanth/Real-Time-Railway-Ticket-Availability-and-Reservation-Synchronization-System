import { NextRequest, NextResponse } from "next/server";
import { getBookingByPnr } from "@/lib/dao/bookings.dao";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ pnr: string }> }
) {
  try {
    const { pnr } = await context.params;
    const cleanPnr = pnr.trim();
    if (!/^[0-9A-Za-z]{10}$/.test(cleanPnr)) {
      return NextResponse.json(
        { error: "Enter a valid 10-digit PNR number." },
        { status: 400 }
      );
    }

    const booking = await getBookingByPnr(cleanPnr);
    if (!booking) {
      return NextResponse.json(
        { error: `No reservation found for PNR ${cleanPnr}.` },
        { status: 404 }
      );
    }

    return NextResponse.json({ booking });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "PNR lookup failed" },
      { status: 500 }
    );
  }
}
