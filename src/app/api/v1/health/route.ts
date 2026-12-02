import { NextResponse } from "next/server";
import { dbQuery, getDbEngine } from "@/lib/db/client";

export async function GET() {
  try {
    const started = performance.now();
    await dbQuery("SELECT 1");
    const engine = await getDbEngine();
    const latencyMs = Math.round((performance.now() - started) * 100) / 100;

    return NextResponse.json({
      status: "ok",
      service: "RailSync API",
      database: engine,
      dbLatencyMs: latencyMs,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        status: "error",
        message: err instanceof Error ? err.message : "Database connection failed",
      },
      { status: 500 }
    );
  }
}
