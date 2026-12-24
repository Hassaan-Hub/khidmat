import { collections } from "@/lib/db";
import { jsonError, jsonOk, readJson } from "@/lib/http";
import { route } from "@/lib/route";
import { sameOrigin, toUserDTO } from "@/lib/auth";
import { uploadImage } from "@/lib/cloudinary";
import { firstIssue, profileSchema } from "@/lib/validation";
import type { UserDoc, VolunteerProfile } from "@/models/types";

/** Return the signed-in user's own profile. */
export const GET = route(async (_request, auth) => {
  return jsonOk({
    user: toUserDTO(auth.user),
    hasPassword: !!auth.user.passwordHash,
  });
});

/** Update the signed-in user's own profile. Role can never be changed here. */
export const PATCH = route(async (request, auth) => {
  if (!sameOrigin(request)) return jsonError("Invalid request origin.", 403);
  const body = await readJson(request);
  if (!body) return jsonError("Expected a JSON request.", 415);
  const parsed = profileSchema.safeParse(body);
  if (!parsed.success) {
    const issue = firstIssue(parsed.error);
    return jsonError(issue.message, 400, { fields: issue.fields });
  }
  const data = parsed.data;
  const now = new Date();
  const patch: Partial<UserDoc> = { name: data.name, updatedAt: now };
  if (data.phone) patch.phone = data.phone;
  if (data.area) patch.area = data.area;
  if (data.city) patch.city = data.city;

  if (typeof data.avatar === "string" && data.avatar.length > 0) {
    if (data.avatar.startsWith("data:")) {
      try {
        const uploaded = await uploadImage(data.avatar, "khidmat/avatars", 2 * 1024 * 1024);
        patch.avatar = uploaded.url;
      } catch {
        return jsonError("Could not upload your profile photo. Try a smaller image.", 400);
      }
    } else if (data.avatar.startsWith("https://res.cloudinary.com/")) {
      patch.avatar = data.avatar;
    } else {
      return jsonError("Invalid profile photo.", 400);
    }
  }

  if (data.transport || data.availability !== undefined || data.serviceArea !== undefined) {
    const profile: VolunteerProfile = { ...(auth.user.volunteerProfile ?? {}) };
    if (data.transport) profile.transport = data.transport as VolunteerProfile["transport"];
    if (data.availability !== undefined) profile.availability = data.availability;
    if (data.serviceArea !== undefined) profile.serviceArea = data.serviceArea;
    patch.volunteerProfile = profile;
  }

  const { users } = await collections();
  await users.updateOne({ _id: auth.user._id }, { $set: patch });
  return jsonOk({ user: toUserDTO({ ...auth.user, ...patch }) });
});
