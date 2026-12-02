import { NextRequest, NextResponse } from "next/server";
import { getTrainAvailabilitySnapshot } from "@/lib/dao/trains.dao";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const date = req.nextUrl.searchParams.get("date") ?? undefined;
    const snapshot = await getTrainAvailabilitySnapshot(id, date);
    if (!snapshot) {
      return NextResponse.json(
        { error: "Train or schedule not found." },
        { status: 404 }
      );
    }
    return NextResponse.json({ snapshot });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Snapshot lookup failed" },
      { status: 500 }
    );
  }
}
