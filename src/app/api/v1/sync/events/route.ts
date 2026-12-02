import { NextRequest, NextResponse } from "next/server";
import {
  getLatestSyncEventId,
  getRecentSyncEventsSince,
} from "@/lib/sync/broadcaster";

export async function GET(req: NextRequest) {
  try {
    const sinceParam = req.nextUrl.searchParams.get("since");
    if (sinceParam === null) {
      const latestEventId = await getLatestSyncEventId();
      return NextResponse.json({ latestEventId, events: [] });
    }

    const since = Math.max(0, Number(sinceParam) || 0);
    const events = await getRecentSyncEventsSince(since, 40);
    const latestEventId =
      events.length > 0 ? events[events.length - 1].eventId : since;

    return NextResponse.json({ latestEventId, events });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Sync fetch failed" },
      { status: 500 }
    );
  }
}
