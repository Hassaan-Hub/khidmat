import { MongoServerError } from "mongodb";
import { createSession, logout, manualUser, sameOrigin } from "../../../../lib/session";
import { passwordMatches, userFields, users, ValidationError } from "../../../../models/User";

function fail(error: string, status: number) {
  return Response.json({ error }, { status });
}

async function handle(request: Request) {
  if (!sameOrigin(request)) return fail("Invalid origin.", 403);
  try {
    if (request.method === "DELETE") return await logout(request);
    if (request.method === "GET") {
      const user = await manualUser(request);
      return Response.json({ email: user?.email ?? "" }, { headers: { "Cache-Control": "no-store" } });
    }

    if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
      return fail("Expected JSON.", 415);
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return fail("Invalid form data.", 400);
    const collection = await users();
    if (body.action === "signup") {
      const fields = await userFields(body, true);
      const user = { ...fields, createdAt: fields.updatedAt };
      const { insertedId } = await collection.insertOne(user);
      return await createSession(request, { ...user, _id: insertedId });
    }

    const { email, password } = body;
    if (body.action !== "login" || typeof email !== "string" || email.length > 254 ||
        typeof password !== "string" || !password || password.length > 128)
      return fail("Enter your email and password.", 400);
    const user = await collection.findOne({ email: email.trim().toLowerCase(), firebaseUid: { $exists: false } });
    const matches = await passwordMatches(password, user?.passwordHash);
    if (!user || !matches) return fail("Incorrect email or password.", 401);
    return await createSession(request, user);
  } catch (error) {
    if (error instanceof ValidationError) return fail(error.message, 400);
    if (error instanceof MongoServerError && error.code === 11000)
      return fail("Email must be unique. Try signing in.", 409);
    return fail("Couldn’t access your account. Please try again.", 503);
  }
}

export { handle as POST, handle as GET, handle as DELETE };
