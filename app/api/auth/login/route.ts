import { collections, ensureIdentityIndexes } from "@/lib/db";
import { jsonError, readJson } from "@/lib/http";
import { isGoogleUser, sameOrigin, startSession, toUserDTO } from "@/lib/auth";
import { verifyPassword } from "@/lib/password";
import { rateLimit } from "@/lib/rateLimit";
import { loginSchema, firstIssue } from "@/lib/validation";

export async function POST(request: Request) {
  try {
    if (!sameOrigin(request)) return jsonError("Invalid request origin.", 403);
    const body = await readJson(request);
    if (!body) return jsonError("Expected a JSON request.", 415);
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      const issue = firstIssue(parsed.error);
      return jsonError(issue.message, 400, { fields: issue.fields });
    }
    const { email, password, remember } = parsed.data;
    const forwarded = request.headers.get("x-forwarded-for");
    const ip =
      forwarded?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      "local";
    const normalized = email.toLowerCase();
    await ensureIdentityIndexes();
    const [ipOk, accountOk] = await Promise.all([
      rateLimit(`login:ip:${ip}`, 30, 15 * 60 * 1000),
      rateLimit(`login:acct:${ip}:${normalized}`, 8, 15 * 60 * 1000),
    ]);
    if (!ipOk || !accountOk) {
      return jsonError(
        "Too many sign-in attempts. Please wait a few minutes and try again.",
        429,
      );
    }

    const { users } = await collections();
    const user = await users.findOne({ email: normalized });
    const matches = await verifyPassword(password, user?.passwordHash);
    if (!user || !matches || isGoogleUser(user) || !user.passwordHash) {
      return jsonError("Incorrect email or password.", 401);
    }
    if (user.isSuspended) {
      return jsonError(
        "This account has been suspended. Contact the Khidmat team.",
        403,
      );
    }
    return startSession(
      request,
      user,
      { user: toUserDTO(user), email: user.email },
      remember,
    );
  } catch (error) {
    console.error(
      "[khidmat] login failed",
      error instanceof Error ? error.name : "unknown",
    );
    return jsonError(
      "The account database is unavailable. Please retry shortly.",
      503,
    );
  }
}
