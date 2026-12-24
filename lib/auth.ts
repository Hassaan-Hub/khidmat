import { createHash, randomBytes } from "node:crypto";
import type { ObjectId } from "mongodb";
import { NextRequest, NextResponse } from "next/server";
import { collections } from "./db";
import { verifyGoogle } from "./verifyGoogle";
import type { UserDTO } from "../models/dto";
import type {
  AuthProvider,
  Role,
  UserDoc,
  VolunteerStatus,
} from "../models/types";

export const SESSION_COOKIE = "khidmat_session";
const DEFAULT_LIFETIME = 7 * 24 * 60 * 60; // 7 days
const REMEMBER_LIFETIME = 30 * 24 * 60 * 60; // 30 days

const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");

export type AuthContext = {
  user: UserDoc;
  role: Role | null;
  provider: AuthProvider;
};

export function isGoogleUser(
  user: Pick<UserDoc, "authProvider" | "firebaseUid">,
): boolean {
  return user.authProvider === "google" || !!user.firebaseUid;
}

export function adminEmail(): string {
  return process.env.KHIDMAT_ADMIN_EMAIL?.trim().toLowerCase() ?? "";
}

export function isAdminUser(user: UserDoc): boolean {
  if (user.role === "ADMIN") return true;
  const email = adminEmail();
  return !!email && isGoogleUser(user) && user.email.toLowerCase() === email;
}

/** Resolve the application role, including legacy records from the earlier schema. */
export function effectiveRole(user: UserDoc): Role | null {
  if (isAdminUser(user)) return "ADMIN";
  if (
    user.role === "DONOR" ||
    user.role === "VOLUNTEER" ||
    user.role === "RECEIVER"
  ) {
    return user.role;
  }
  const legacy = user.khidmatRole?.trim().toUpperCase();
  if (legacy === "DONOR" || legacy === "VOLUNTEER" || legacy === "RECEIVER")
    return legacy;
  return null;
}

export function volunteerStatusOf(user: UserDoc): VolunteerStatus {
  if (user.volunteerStatus) return user.volunteerStatus;
  if (user.verifiedVolunteer === true) return "VERIFIED";
  return effectiveRole(user) === "VOLUNTEER" ? "PENDING" : "NONE";
}

export function toUserDTO(user: UserDoc): UserDTO {
  return {
    id: user._id.toHexString(),
    name: user.name,
    email: user.email,
    role: effectiveRole(user),
    authProvider: isGoogleUser(user) ? "google" : "manual",
    phone: user.phone,
    avatar: user.avatar,
    city: user.city ?? "Karachi",
    area: user.area,
    onboardingCompleted: user.onboardingCompleted ?? !!effectiveRole(user),
    isVerified: user.isVerified ?? volunteerStatusOf(user) === "VERIFIED",
    isSuspended: !!user.isSuspended,
    volunteerStatus: volunteerStatusOf(user),
    volunteerProfile: user.volunteerProfile,
    createdAt: (user.createdAt ?? new Date()).toISOString(),
  };
}

export function requireRole(
  auth: AuthContext,
  ...roles: Role[]
): Response | null {
  if (!auth.role || !roles.includes(auth.role)) {
    return Response.json(
      { error: "You do not have permission to perform this action." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }
  return null;
}

export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  const target = new URL(request.url);
  const host = request.headers.get("host");
  const expected =
    host &&
    /^127\.0\.0\.1(:[0-9]+)?$/.test(host) &&
    target.hostname === "localhost" &&
    host.split(":")[1] === target.port
      ? target.protocol + "//" + host
      : target.origin;
  return (
    (!origin ||
      origin === expected ||
      (request.headers.get("sec-fetch-site") === "same-origin" &&
        !!host &&
        origin === "https://" + host &&
        host.endsWith(".vercel.app"))) &&
    ["same-origin", "none", null].includes(
      request.headers.get("sec-fetch-site"),
    )
  );
}

function readCookie(request: Request): string | undefined {
  return new NextRequest(request.url, { headers: request.headers }).cookies.get(
    SESSION_COOKIE,
  )?.value;
}

function setCookie(
  response: NextResponse,
  request: Request,
  token: string,
  maxAge: number,
) {
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure:
      new URL(request.url).protocol === "https:" ||
      process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge,
  });
  return response;
}

export async function startSession(
  request: Request,
  user: UserDoc,
  data: unknown,
  remember = false,
): Promise<NextResponse> {
  if (!user.passwordHash || isGoogleUser(user)) {
    throw new Error("Manual account required");
  }
  const { sessions } = await collections();
  const token = randomBytes(32).toString("hex");
  const lifetime = remember ? REMEMBER_LIFETIME : DEFAULT_LIFETIME;
  await sessions.insertOne({
    _id: digest(token),
    userId: user._id,
    credential: digest(user.passwordHash),
    expiresAt: new Date(Date.now() + lifetime * 1000),
    createdAt: new Date(),
  });
  const response = NextResponse.json(data, {
    headers: { "Cache-Control": "no-store" },
  });
  return setCookie(response, request, token, lifetime);
}

export async function clearSession(request: Request): Promise<NextResponse> {
  const token = readCookie(request);
  if (token) {
    const { sessions } = await collections();
    await sessions.deleteOne({ _id: digest(token) });
  }
  const response = NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } },
  );
  return setCookie(response, request, "", 0);
}

export async function invalidateUserSessions(userId: ObjectId): Promise<void> {
  const { sessions } = await collections();
  await sessions.deleteMany({ userId });
}

async function manualUserFromRequest(
  request: Request,
): Promise<UserDoc | null> {
  const token = readCookie(request);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const { sessions, users } = await collections();
  const session = await sessions.findOne({
    _id: digest(token),
    expiresAt: { $gt: new Date() },
  });
  if (!session) return null;
  const user = await users.findOne({ _id: session.userId });
  if (!user?.passwordHash || isGoogleUser(user)) return null;
  if (digest(user.passwordHash) !== session.credential) return null;
  return user;
}

function suspended(): Response {
  return Response.json(
    { error: "This account has been suspended. Contact the Khidmat team." },
    { status: 403, headers: { "Cache-Control": "no-store" } },
  );
}

/**
 * Resolve the caller from either a Firebase ID token (Authorization: Bearer)
 * or the HTTP-only manual session cookie. Returns a Response on failure.
 */
export async function currentUser(
  request: Request,
): Promise<AuthContext | Response> {
  if (request.headers.has("authorization")) {
    const claims = await verifyGoogle(request);
    if (claims instanceof Response) return claims;
    try {
      const { users } = await collections();
      const user = await users.findOne({ firebaseUid: claims.uid });
      if (!user) {
        return Response.json(
          { error: "Sign in again to continue.", code: "PROFILE_REQUIRED" },
          { status: 401, headers: { "Cache-Control": "no-store" } },
        );
      }
      if (user.isSuspended) return suspended();
      return { user, role: effectiveRole(user), provider: "google" };
    } catch {
      return Response.json(
        { error: "Unable to verify your session. Please try again." },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
  }

  if (
    !["GET", "HEAD", "OPTIONS"].includes(request.method) &&
    !sameOrigin(request)
  ) {
    return Response.json(
      { error: "Invalid request origin." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const user = await manualUserFromRequest(request);
    if (!user) {
      return Response.json(
        { error: "Please sign in to continue." },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (user.isSuspended) return suspended();
    return { user, role: effectiveRole(user), provider: "manual" };
  } catch {
    return Response.json(
      { error: "Unable to check your session. Please try again." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}

/** Best-effort optional authentication for public endpoints. */
export async function optionalUser(
  request: Request,
): Promise<AuthContext | null> {
  if (!request.headers.has("authorization") && !readCookie(request))
    return null;
  try {
    const auth = await currentUser(request);
    return auth instanceof Response ? null : auth;
  } catch {
    return null;
  }
}
