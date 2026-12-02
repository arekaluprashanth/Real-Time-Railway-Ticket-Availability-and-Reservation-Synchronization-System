import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth/jwt";
import { updateUserRoleOrStatus } from "@/lib/dao/admin.dao";

const userPatchSchema = z.object({
  targetUserId: z.string().uuid(),
  role: z.enum(["ROLE_PASSENGER", "ROLE_ADMIN", "ROLE_AUDITOR"]).optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(req: NextRequest) {
  const auth = await requireRole(req, ["ROLE_ADMIN"]);
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const parsed = userPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid user update" },
        { status: 400 }
      );
    }

    const updated = await updateUserRoleOrStatus({
      ...parsed.data,
      actorUserId: auth.user.userId,
      actorEmail: auth.user.email,
    });
    if (!updated) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    return NextResponse.json({ user: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "User update failed" },
      { status: 500 }
    );
  }
}
