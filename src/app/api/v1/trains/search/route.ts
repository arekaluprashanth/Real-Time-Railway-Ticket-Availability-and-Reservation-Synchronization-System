import { NextRequest, NextResponse } from "next/server";
import { dbQuery } from "@/lib/db/client";
import { searchTrains } from "@/lib/dao/trains.dao";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import type { CoachClass } from "@/types/railsync";

export async function GET(req: NextRequest) {
  const started = performance.now();
  const ip = getClientIp(req);
  const rate = checkRateLimit(`search:${ip}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: "Rate limit exceeded (30 searches/min). Please wait a moment.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSec) },
      }
    );
  }

  try {
    const src = req.nextUrl.searchParams.get("src") ?? undefined;
    const dst = req.nextUrl.searchParams.get("dst") ?? undefined;
    const date = req.nextUrl.searchParams.get("date") ?? undefined;
    const rawClass = req.nextUrl.searchParams.get("classType") ?? "ALL";
    const classType = (["1A", "2A", "3A", "SL", "ALL"].includes(rawClass)
      ? rawClass
      : "ALL") as CoachClass | "ALL";

    const trains = await searchTrains({ src, dst, date, classType });
    const latencyMs = Math.round((performance.now() - started) * 100) / 100;

    // Record search latency telemetry asynchronously without blocking response
    dbQuery(
      `INSERT INTO audit_logs (action, entity_type, entity_id, details, latency_ms)
       VALUES ('TRAIN_SEARCH', 'TRAIN', $1, $2::jsonb, $3)`,
      [
        `${src ?? "ANY"}->${dst ?? "ANY"}`,
        JSON.stringify({ date: date ?? "today", count: trains.length }),
        latencyMs,
      ]
    ).catch(() => undefined);

    return NextResponse.json({
      trains,
      meta: {
        count: trains.length,
        latencyMs,
        remainingQuota: rate.remaining,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Train search failed" },
      { status: 500 }
    );
  }
}
