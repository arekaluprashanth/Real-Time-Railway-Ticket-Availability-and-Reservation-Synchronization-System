import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  ACCESS_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  getAuthCookieOptions,
  hashPassword,
  signAccessToken,
  signRefreshToken,
} from "@/lib/auth/jwt";
import { dbQuery } from "@/lib/db/client";
import type { AuthUser } from "@/types/railsync";

const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100),
  email: z.string().trim().email("Enter a valid email address").toLowerCase(),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(72, "Password is too long"),
  phone: z.string().trim().max(24).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid registration details" },
        { status: 400 }
      );
    }

    const { name, email, password, phone } = parsed.data;
    const existing = await dbQuery<{ user_id: string }>(
      `SELECT user_id FROM users WHERE email = $1`,
      [email]
    );
    if (existing.rows.length > 0) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(password);
    const { rows } = await dbQuery<{
      user_id: string;
      name: string;
      email: string;
      role: AuthUser["role"];
      phone: string | null;
      is_active: boolean;
      created_at: string;
    }>(
      `INSERT INTO users (name, email, password_hash, role, phone)
       VALUES ($1, $2, $3, 'ROLE_PASSENGER', $4)
       RETURNING user_id, name, email, role, phone, is_active, created_at::text`,
      [name, email, passwordHash, phone || null]
    );

    const row = rows[0];
    const user: AuthUser = {
      userId: row.user_id,
      name: row.name,
      email: row.email,
      role: row.role,
      phone: row.phone,
      isActive: row.is_active,
      createdAt: row.created_at,
    };

    const [accessToken, refreshToken] = await Promise.all([
      signAccessToken(user),
      signRefreshToken(user),
    ]);

    await dbQuery(
      `INSERT INTO audit_logs (actor_user_id, actor_email, action, entity_type, entity_id)
       VALUES ($1::uuid, $2, 'USER_REGISTERED', 'USER', $3)`,
      [user.userId, user.email, user.userId]
    );

    const res = NextResponse.json(
      {
        user_id: user.userId,
        email: user.email,
        token: accessToken,
        user,
      },
      { status: 201 }
    );
    res.cookies.set(ACCESS_COOKIE_NAME, accessToken, getAuthCookieOptions(15 * 60));
    res.cookies.set(
      REFRESH_COOKIE_NAME,
      refreshToken,
      getAuthCookieOptions(7 * 24 * 60 * 60)
    );
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Registration failed" },
      { status: 500 }
    );
  }
}
