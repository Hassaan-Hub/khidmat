import { ObjectId } from "mongodb";
import { collections, ensureIdentityIndexes } from "@/lib/db";
import { jsonError, readJson } from "@/lib/http";
import { startSession, sameOrigin, toUserDTO, adminEmail } from "@/lib/auth";
import { hashPassword } from "@/lib/password";
import { rateLimit } from "@/lib/rateLimit";
import { notify } from "@/lib/notify";
import { signupSchema, firstIssue } from "@/lib/validation";
import type { UserDoc, VolunteerProfile } from "@/models/types";

export async function POST(request: Request) {
  try {
    await ensureIdentityIndexes();
    if (!sameOrigin(request)) return jsonError("Invalid request origin.", 403);
    const body = await readJson(request);
    if (!body) return jsonError("Expected a JSON request.", 415);
    const parsed = signupSchema.safeParse(body);
    if (!parsed.success) {
      const issue = firstIssue(parsed.error);
      return jsonError(issue.message, 400, { fields: issue.fields });
    }
    const data = parsed.data;
    if (!(await rateLimit(`signup:${clientKey(request)}`, 8, 15 * 60 * 1000))) {
      return jsonError(
        "Too many sign-up attempts. Please try again in a few minutes.",
        429,
      );
    }

    const { users } = await collections();
    const email = data.email.toLowerCase();
    if (email === adminEmail()) {
      return jsonError(
        "This email is reserved. Contact the Khidmat team for account access.",
        409,
      );
    }
    const existing = await users.findOne({ email }, { projection: { _id: 1 } });
    if (existing) {
      return jsonError(
        "An account with this email already exists. Try signing in.",
        409,
        {
          fields: { email: "This email is already registered." },
        },
      );
    }

    const now = new Date();
    const isVolunteer = data.role === "VOLUNTEER";
    const user: UserDoc = {
      _id: new ObjectId(),
      name: data.name,
      email,
      passwordHash: await hashPassword(data.password),
      authProvider: "manual",
      role: data.role,
      phone: data.phone,
      city: data.city || "Karachi",
      area: data.area,
      onboardingCompleted: true,
      isVerified: false,
      isSuspended: false,
      volunteerStatus: isVolunteer ? "PENDING" : "NONE",
      ...(isVolunteer
        ? {
            volunteerProfile: {
              transport: data.transport as VolunteerProfile["transport"],
              availability: data.availability,
              serviceArea: data.area,
            },
          }
        : {}),
      createdAt: now,
      updatedAt: now,
    };
    await users.insertOne(user);
    await notify(
      user._id,
      "ADMIN_MESSAGE",
      "Welcome to Khidmat",
      isVolunteer
        ? "Your volunteer account is ready. An administrator will verify you before you can claim pickups."
        : "Your account is ready. Explore the dashboard to get started.",
      isVolunteer
        ? "/dashboard/volunteer"
        : data.role === "DONOR"
          ? "/dashboard/donor"
          : "/dashboard/receiver",
    ).catch(() => console.warn("Welcome notification unavailable"));
    return startSession(request, user, {
      user: toUserDTO(user),
      email: user.email,
    });
  } catch (error) {
    if (isDuplicateKey(error)) {
      return jsonError("An account with this email already exists.", 409);
    }
    console.error(
      "[khidmat] signup failed",
      error instanceof Error ? error.name : "unknown",
    );
    return jsonError(
      "Could not create your account right now. Please try again.",
      503,
    );
  }
}

function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  return (
    forwarded?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "local"
  );
}

function isDuplicateKey(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: number }).code === 11000
  );
}
