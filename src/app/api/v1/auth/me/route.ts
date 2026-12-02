import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedUser } from "@/lib/auth/jwt";
import { dbQuery } from "@/lib/db/client";

const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(100),
  phone: z.string().trim().max(24).optional().nullable(),
});

export async function GET(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json({ user: null }, { status: 200 });
  }
  return NextResponse.json({ user });
}

export async function PATCH(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const body = await req.json();
  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid profile input" },
      { status: 400 }
    );
  }

  const { rows } = await dbQuery<{
    user_id: string;
    name: string;
    email: string;
    role: string;
    phone: string | null;
    is_active: boolean;
    created_at: string;
  }>(
    `UPDATE users
     SET name = $2, phone = $3
     WHERE user_id = $1
     RETURNING user_id, name, email, role, phone, is_active, created_at::text`,
    [user.userId, parsed.data.name, parsed.data.phone ?? null]
  );

  const row = rows[0];
  return NextResponse.json({
    user: {
      userId: row.user_id,
      name: row.name,
      email: row.email,
      role: row.role,
      phone: row.phone,
      isActive: row.is_active,
      createdAt: row.created_at,
    },
  });
}
