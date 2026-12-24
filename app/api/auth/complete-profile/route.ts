import { collections } from "@/lib/db";
import { jsonError, jsonOk, readJson } from "@/lib/http";
import { route } from "@/lib/route";
import { effectiveRole, sameOrigin, toUserDTO, volunteerStatusOf } from "@/lib/auth";
import { completeProfileSchema, firstIssue } from "@/lib/validation";
import type { UserDoc, VolunteerProfile } from "@/models/types";

/**
 * Finish onboarding for a new account (role selection) or update the
 * volunteer/service details of an existing account. Roles can only be set
 * once by the user; admin is never accepted from client input.
 */
export const POST = route(async (request, auth) => {
  if (!sameOrigin(request)) return jsonError("Invalid request origin.", 403);
  const body = await readJson(request);
  if (!body) return jsonError("Expected a JSON request.", 415);
  const parsed = completeProfileSchema.safeParse(body);
  if (!parsed.success) {
    const issue = firstIssue(parsed.error);
    return jsonError(issue.message, 400, { fields: issue.fields });
  }
  const data = parsed.data;
  const user = auth.user;
  const currentRole = effectiveRole(user);
  const now = new Date();
  const patch: Partial<UserDoc> = { updatedAt: now };

  if (currentRole && currentRole !== "ADMIN") {
    if (data.role && data.role !== currentRole) {
      return jsonError("Your account role cannot be changed here. Contact support if this is a mistake.", 400);
    }
  } else if (!currentRole) {
    if (!data.role) {
      return jsonError("Choose how you would like to use Khidmat.", 400, {
        fields: { role: "Select a role to continue." },
      });
    }
    patch.role = data.role;
    patch.volunteerStatus = data.role === "VOLUNTEER" ? "PENDING" : "NONE";
    patch.onboardingCompleted = true;
    patch.isVerified = false;
  }

  if (data.phone) patch.phone = data.phone;
  if (data.area) patch.area = data.area;
  if (data.city) patch.city = data.city;

  const roleAfter = patch.role ?? currentRole;
  if (roleAfter === "VOLUNTEER") {
    const profile: VolunteerProfile = { ...(user.volunteerProfile ?? {}) };
    if (data.transport) profile.transport = data.transport as VolunteerProfile["transport"];
    if (data.availability !== undefined) profile.availability = data.availability;
    if (data.serviceArea !== undefined) profile.serviceArea = data.serviceArea;
    if (data.area && !profile.serviceArea) profile.serviceArea = data.area;
    patch.volunteerProfile = profile;
    if (!patch.volunteerStatus && volunteerStatusOf(user) === "NONE") {
      patch.volunteerStatus = "PENDING";
    }
  }

  const { users } = await collections();
  await users.updateOne({ _id: user._id }, { $set: patch });
  const updated: UserDoc = { ...user, ...patch };
  return jsonOk({ user: toUserDTO(updated) });
});
