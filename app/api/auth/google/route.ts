import { ObjectId } from "mongodb";
import { collections, ensureIdentityIndexes } from "@/lib/db";
import { jsonError, jsonOk } from "@/lib/http";
import { adminEmail, toUserDTO } from "@/lib/auth";
import { verifyGoogle } from "@/lib/verifyGoogle";
import { notify } from "@/lib/notify";
import type { UserDoc } from "@/models/types";

/**
 * Exchange a verified Firebase Google ID token for a Khidmat session.
 * Creates the account on first sign-in. Never auto-links to an existing
 * password account and never grants admin rights from client input.
 */
export async function POST(request: Request) {
  const claims = await verifyGoogle(request);
  if (claims instanceof Response) return claims;

  try {
    await ensureIdentityIndexes();
    const { users } = await collections();
    const now = new Date();
    let user = await users.findOne({ firebaseUid: claims.uid });

    if (!user) {
      const existingEmail = await users.findOne({ email: claims.email });
      if (existingEmail) {
        if (
          existingEmail.firebaseUid &&
          existingEmail.firebaseUid !== claims.uid
        ) {
          return jsonError(
            "This email is already linked to another Google account.",
            409,
          );
        }
        return jsonError(
          "An account with this email already exists. Sign in with your email and password instead.",
          409,
          { code: "EMAIL_IN_USE" },
        );
      }
      const isAdmin = !!adminEmail() && claims.email === adminEmail();
      const created: UserDoc = {
        _id: new ObjectId(),
        name: claims.name?.trim().slice(0, 100) || claims.email.split("@")[0]!,
        email: claims.email,
        firebaseUid: claims.uid,
        authProvider: "google",
        avatar: claims.picture,
        role: isAdmin ? "ADMIN" : undefined,
        onboardingCompleted: isAdmin,
        isVerified: isAdmin,
        isSuspended: false,
        volunteerStatus: "NONE",
        createdAt: now,
        updatedAt: now,
      };
      try {
        await users.insertOne(created);
        user = created;
        if (!isAdmin) {
          await notify(
            created._id,
            "ADMIN_MESSAGE",
            "Welcome to Khidmat",
            "Choose how you would like to use Khidmat to finish setting up your account.",
            "/onboarding",
          ).catch(() => console.warn("Welcome notification unavailable"));
        }
      } catch (error) {
        if (isDuplicate(error)) {
          user = await users.findOne({ firebaseUid: claims.uid });
        }
        if (!user) throw error;
      }
    }

    if (user.isSuspended) {
      return jsonError(
        "This account has been suspended. Contact the Khidmat team.",
        403,
      );
    }

    // Normalise legacy records created before roles and providers were stored explicitly.
    const legacyRole = user.khidmatRole?.trim().toUpperCase();
    if (
      (!user.role &&
        (legacyRole === "DONOR" ||
          legacyRole === "VOLUNTEER" ||
          legacyRole === "RECEIVER")) ||
      user.authProvider !== "google"
    ) {
      const patch: Partial<UserDoc> = {
        authProvider: "google",
        updatedAt: now,
      };
      if (
        !user.role &&
        (legacyRole === "DONOR" ||
          legacyRole === "VOLUNTEER" ||
          legacyRole === "RECEIVER")
      ) {
        patch.role = legacyRole;
        patch.onboardingCompleted = true;
        if (legacyRole === "VOLUNTEER") {
          patch.volunteerStatus =
            user.verifiedVolunteer === true ? "VERIFIED" : "PENDING";
        }
      }
      await users.updateOne({ _id: user._id }, { $set: patch });
      user = { ...user, ...patch };
    }

    return jsonOk({ user: toUserDTO(user), email: user.email });
  } catch (error) {
    if (isDuplicate(error)) {
      return jsonError("This email already belongs to another account.", 409);
    }
    console.error(
      "[khidmat] google failed",
      error instanceof Error ? error.name : "unknown",
    );
    return jsonError("Could not save your account. Please try again.", 503);
  }
}

function isDuplicate(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: number }).code === 11000
  );
}
