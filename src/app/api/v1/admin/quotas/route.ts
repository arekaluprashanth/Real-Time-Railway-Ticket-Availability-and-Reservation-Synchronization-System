import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth/jwt";
import { updateScheduleQuotaOrStatus } from "@/lib/dao/admin.dao";

const quotaSchema = z.object({
  scheduleId: z.string().uuid(),
  classType: z.enum(["1A", "2A", "3A", "SL"]).optional(),
  totalSeats: z.number().int().min(0).max(1000).optional(),
  availableSeats: z.number().int().min(0).max(1000).optional(),
  baseFare: z.number().min(50).max(25000).optional(),
  isCancelled: z.boolean().optional(),
});

export async function PATCH(req: NextRequest) {
  const auth = await requireRole(req, ["ROLE_ADMIN"]);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const parsed = quotaSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid quota payload" },
        { status: 400 }
      );
    }

    await updateScheduleQuotaOrStatus({
      ...parsed.data,
      actorUserId: auth.user.userId,
      actorEmail: auth.user.email,
    });

    return NextResponse.json({ status: "updated" });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Quota update failed" },
      { status: 400 }
    );
  }
}
