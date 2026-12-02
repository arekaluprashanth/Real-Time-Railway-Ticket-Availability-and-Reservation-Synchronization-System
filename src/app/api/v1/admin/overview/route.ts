import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/jwt";
import {
  getAuditLogs,
  getLiveTelemetrySummary,
  listAdminTrains,
  listAllUsers,
} from "@/lib/dao/admin.dao";

export async function GET(req: NextRequest) {
  const auth = await requireRole(req, ["ROLE_ADMIN"]);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const [telemetry, trains, users, auditLogs] = await Promise.all([
      getLiveTelemetrySummary(),
      listAdminTrains(),
      listAllUsers(),
      getAuditLogs(60),
    ]);

    return NextResponse.json({ telemetry, trains, users, auditLogs });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Admin overview failed" },
      { status: 500 }
    );
  }
}
