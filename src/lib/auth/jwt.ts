import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { dbQuery } from "@/lib/db/client";
import type { AuthUser, UserRole } from "@/types/railsync";

export const ACCESS_COOKIE_NAME = "railsync_access";
export const REFRESH_COOKIE_NAME = "railsync_refresh";

const BCRYPT_COST = 12;

function getJwtSecret(): Uint8Array {
  const secret =
    process.env.JWT_SECRET ||
    "railsync-dev-only-secret-change-in-production-256bit";
  return new TextEncoder().encode(secret);
}

export async function hashPassword(plainText: string): Promise<string> {
  return bcrypt.hash(plainText, BCRYPT_COST);
}

export async function verifyPassword(
  plainText: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(plainText, hash);
}

export interface TokenPayload {
  sub: string;
  email: string;
  name: string;
  role: UserRole;
  type: "access" | "refresh";
}

export async function signAccessToken(user: AuthUser): Promise<string> {
  return new SignJWT({
    email: user.email,
    name: user.name,
    role: user.role,
    type: "access",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.userId)
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(getJwtSecret());
}

export async function signRefreshToken(user: AuthUser): Promise<string> {
  return new SignJWT({
    email: user.email,
    name: user.name,
    role: user.role,
    type: "refresh",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.userId)
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getJwtSecret());
}

export async function verifyToken(token: string): Promise<TokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (!payload.sub || !payload.email || !payload.role) {
      return null;
    }
    return {
      sub: payload.sub,
      email: String(payload.email),
      name: String(payload.name ?? ""),
      role: payload.role as UserRole,
      type: (payload.type as "access" | "refresh") ?? "access",
    };
  } catch {
    return null;
  }
}

export async function getAuthenticatedUser(
  req?: NextRequest
): Promise<AuthUser | null> {
  let token: string | undefined;

  if (req) {
    const authHeader = req.headers.get("authorization");
    if (authHeader?.startsWith("Bearer ")) {
      token = authHeader.slice(7).trim();
    }
    if (!token) {
      token = req.cookies.get(ACCESS_COOKIE_NAME)?.value;
    }
    if (!token) {
      const refreshToken = req.cookies.get(REFRESH_COOKIE_NAME)?.value;
      if (refreshToken) {
        const refreshPayload = await verifyToken(refreshToken);
        if (refreshPayload && refreshPayload.type === "refresh") {
          token = refreshToken;
        }
      }
    }
  } else {
    const store = await cookies();
    token =
      store.get(ACCESS_COOKIE_NAME)?.value ??
      store.get(REFRESH_COOKIE_NAME)?.value;
  }

  if (!token) return null;

  const payload = await verifyToken(token);
  if (!payload) return null;

  const { rows } = await dbQuery<{
    user_id: string;
    name: string;
    email: string;
    role: UserRole;
    phone: string | null;
    is_active: boolean;
    created_at: string;
  }>(
    `SELECT user_id, name, email, role, phone, is_active, created_at::text
     FROM users
     WHERE user_id = $1`,
    [payload.sub]
  );

  const row = rows[0];
  if (!row || !row.is_active) return null;

  return {
    userId: row.user_id,
    name: row.name,
    email: row.email,
    role: row.role,
    phone: row.phone,
    isActive: row.is_active,
    createdAt: row.created_at,
  };
}

export async function requireRole(
  req: NextRequest,
  allowedRoles: UserRole[]
): Promise<{ user: AuthUser } | { error: string; status: number }> {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return { error: "Authentication required. Please sign in.", status: 401 };
  }
  if (!allowedRoles.includes(user.role)) {
    return {
      error: `Access denied. Required role: ${allowedRoles.join(" or ")}.`,
      status: 403,
    };
  }
  return { user };
}

export function getAuthCookieOptions(maxAgeSeconds: number) {
  const isHttps =
    process.env.VERCEL === "1" || process.env.FORCE_SECURE_COOKIES === "true";
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: isHttps,
    path: "/",
    maxAge: maxAgeSeconds,
  };
}
