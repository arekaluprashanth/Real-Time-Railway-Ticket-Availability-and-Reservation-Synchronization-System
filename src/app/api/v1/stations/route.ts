import { NextRequest, NextResponse } from "next/server";
import { listStations } from "@/lib/dao/trains.dao";

export async function GET(req: NextRequest) {
  try {
    const q = req.nextUrl.searchParams.get("q") ?? undefined;
    const stations = await listStations(q);
    return NextResponse.json({ stations });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch stations" },
      { status: 500 }
    );
  }
}
