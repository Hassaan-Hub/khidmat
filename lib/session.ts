import { createHash, randomBytes } from "node:crypto";
import type { ObjectId, WithId } from "mongodb";
import { NextRequest, NextResponse } from "next/server";
import { database } from "./mongodb";
import { verifyGoogle } from "./verifyGoogle";
import type { User } from "../models/User";

type Session = { _id: string; userId: ObjectId; credential: string; expiresAt: Date };
const cookieName = "sprint_session";
const lifetime = 7 * 24 * 60 * 60;
const digest = (value: string) => createHash("sha256").update(value).digest("hex");

async function sessions() {
  return (await database()).collection<Session>("sessions");
}

function cookie(request: Request) {
  return new NextRequest(request.url, { headers: request.headers }).cookies.get(cookieName)?.value;
}

export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return (!origin || origin === new URL(request.url).origin) &&
    ["same-origin", "none", null].includes(request.headers.get("sec-fetch-site"));
}

function sessionResponse(request: Request, token: string, email: string) {
  const response = NextResponse.json({ email }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(cookieName, token, {
    httpOnly: true, secure: new URL(request.url).protocol === "https:" || process.env.NODE_ENV === "production",
    sameSite: "strict", path: "/", maxAge: token ? lifetime : 0,
  });
  return response;
}

export async function logout(request: Request) {
  const token = cookie(request);
  if (token) await (await sessions()).deleteOne({ _id: digest(token) });
  return sessionResponse(request, "", "");
}

export async function createSession(request: Request, user: WithId<User>) {
  if (!user.passwordHash || user.firebaseUid) throw new Error("Manual account required");
  const collection = await sessions();
  await collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  const token = randomBytes(32).toString("hex");
  await collection.insertOne({
    _id: digest(token), userId: user._id, credential: digest(user.passwordHash),
    expiresAt: new Date(Date.now() + lifetime * 1000),
  });
  return sessionResponse(request, token, user.email);
}

export async function manualUser(request: Request) {
  const token = cookie(request);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const session = await (await sessions()).findOne({ _id: digest(token), expiresAt: { $gt: new Date() } });
  if (!session) return null;
  const user = await (await database()).collection<User>("users").findOne({ _id: session.userId });
  if (!user?.passwordHash || user.firebaseUid || digest(user.passwordHash) !== session.credential) return null;
  return user;
}

export async function authenticate(request: Request) {
  if (request.headers.has("authorization")) {
    const claims = await verifyGoogle(request);
    if (claims instanceof Response) return claims;
    return { provider: "google" as const, id: claims.uid };
  }
  if (!sameOrigin(request)) return Response.json({ error: "Invalid origin." }, { status: 403 });
  try {
    const user = await manualUser(request);
    if (user) return { provider: "manual" as const, id: user._id };
    return Response.json({ error: "Sign in to continue." }, { status: 401 });
  } catch {
    return Response.json({ error: "Unable to check your session." }, { status: 503 });
  }
}
