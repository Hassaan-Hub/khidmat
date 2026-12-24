
import { jsonError, jsonOk } from "@/lib/http";
import { currentUser, toUserDTO } from "@/lib/auth";

/** Return the signed-in user for either a cookie session or a Firebase bearer token. */
export async function GET(request: Request) {
  try {

    const auth = await currentUser(request);
    if (auth instanceof Response) return auth;
    return jsonOk({
      user: toUserDTO(auth.user),
      hasPassword: !!auth.user.passwordHash,
    });
  } catch {
    return jsonError("Unable to check your session. Please try again.", 503);
  }
}
