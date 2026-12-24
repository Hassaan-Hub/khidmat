import { clearSession, sameOrigin } from "@/lib/auth";
import { jsonError } from "@/lib/http";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return jsonError("Invalid request origin.", 403);
  try {
    return await clearSession(request);
  } catch {
    return jsonError("Could not sign you out. Please try again.", 503);
  }
}
