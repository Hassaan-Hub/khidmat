import { collections } from "@/lib/db";
import { jsonError, jsonOk, readJson } from "@/lib/http";
import { route } from "@/lib/route";
import {
  invalidateUserSessions,
  isGoogleUser,
  sameOrigin,
  startSession,
} from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/password";
import { rateLimit } from "@/lib/rateLimit";
import { changePasswordSchema, firstIssue } from "@/lib/validation";
import type { UserDoc } from "@/models/types";

/** Change the password of a manual account; all other sessions are invalidated. */
export const POST = route(async (request, auth) => {
  if (!sameOrigin(request)) return jsonError("Invalid request origin.", 403);
  const user = auth.user;
  if (!user.passwordHash || isGoogleUser(user)) {
    return jsonError("Password change is only available for email and password accounts.", 400);
  }
  if (!(await rateLimit(`change-pw:${user._id.toHexString()}`, 5, 15 * 60 * 1000))) {
    return jsonError("Too many attempts. Please try again later.", 429);
  }
  const body = await readJson(request);
  if (!body) return jsonError("Expected a JSON request.", 415);
  const parsed = changePasswordSchema.safeParse(body);
  if (!parsed.success) {
    const issue = firstIssue(parsed.error);
    return jsonError(issue.message, 400, { fields: issue.fields });
  }
  const ok = await verifyPassword(parsed.data.currentPassword, user.passwordHash);
  if (!ok) {
    return jsonError("Your current password is incorrect.", 400, {
      fields: { currentPassword: "Incorrect password." },
    });
  }
  const passwordHash = await hashPassword(parsed.data.newPassword);
  const { users } = await collections();
  await users.updateOne({ _id: user._id }, { $set: { passwordHash, updatedAt: new Date() } });
  await invalidateUserSessions(user._id);
  const updated: UserDoc = { ...user, passwordHash };
  return startSession(request, updated, { ok: true });
});
