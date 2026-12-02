import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  ACCESS_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  getAuthCookieOptions,
  signAccessToken,
  signRefreshToken,
  verifyPassword,
} from "@/lib/auth/jwt";
import { dbQuery } from "@/lib/db/client";
import type { AuthUser, UserRole } from "@/types/railsync";

const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email").toLowerCase(),
  password: z.string().min(1, "Password is required"),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid login credentials" },
        { status: 400 }
      );
    }

    const { email, password } = parsed.data;
    const { rows } = await dbQuery<{
      user_id: string;
      name: string;
      email: string;
      password_hash: string;
      role: UserRole;
      phone: string | null;
      is_active: boolean;
      created_at: string;
    }>(
      `SELECT user_id, name, email, password_hash, role, phone, is_active, created_at::text
       FROM users
       WHERE email = $1`,
      [email]
    );

    const row = rows[0];
    if (!row) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }
    if (!row.is_active) {
      return NextResponse.json(
        { error: "This account has been deactivated by an administrator." },
        { status: 403 }
      );
    }

    const valid = await verifyPassword(password, row.password_hash);
    if (!valid) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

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
       VALUES ($1::uuid, $2, 'USER_LOGIN', 'USER', $3)`,
      [user.userId, user.email, user.userId]
    );

    const res = NextResponse.json({ token: accessToken, user });
    res.cookies.set(ACCESS_COOKIE_NAME, accessToken, getAuthCookieOptions(15 * 60));
    res.cookies.set(
      REFRESH_COOKIE_NAME,
      refreshToken,
      getAuthCookieOptions(7 * 24 * 60 * 60)
    );
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Authentication failed" },
      { status: 500 }
    );
  }
}
