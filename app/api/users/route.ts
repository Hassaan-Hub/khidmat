import { authenticate, logout } from "../../../lib/session";
import { MongoServerError, ObjectId, type WithId } from "mongodb";
import { users, userFields, ValidationError, type User } from "../../../models/User";

function publicUser({ _id, name, email, createdAt, firebaseUid }: WithId<User>) {
  return { id: _id.toHexString(), name, email, createdAt, google: !!firebaseUid };
}

function fail(error: string, status: number) {
  return Response.json({ error }, { status });
}

async function handle(request: Request) {
  const claims = await authenticate(request);
  if (claims instanceof Response) return claims;

  const id = new URL(request.url).searchParams.get("id");
  const method = request.method;
  const manual = claims.provider === "manual";
  if (manual && (method === "POST" || (id !== null && id !== claims.id.toHexString())))
    return fail("You can only manage your own profile.", 403);
  if ((method === "PUT" || method === "DELETE" || id !== null) && (!id || !ObjectId.isValid(id)))
    return fail("Invalid user ID.", 400);
  if (method === "POST" && id !== null) return fail("Remove the ID to create a user.", 400);
  if (!process.env.MONGODB_URI?.trim()) return fail("Set MONGODB_URI in .env to connect to MongoDB.", 503);

  try {
    const collection = await users();
    const filter = { _id: manual ? claims.id : new ObjectId(id ?? undefined) };
    if (method === "GET" && id === null) {
      const rows = await collection.find(manual ? filter : {}, { projection: { name: 1, email: 1, createdAt: 1, firebaseUid: 1 } })
        .sort({ _id: -1 }).toArray();
      return Response.json(rows.map(publicUser));
    }
    const missing = () => fail("User not found.", 404);
    if (method === "GET") {
      const user = await collection.findOne(filter);
      return user ? Response.json(publicUser(user)) : missing();
    }
    if (method === "DELETE") {
      const result = await collection.deleteOne(filter);
      if (manual && result.deletedCount) await logout(request);
      return result.deletedCount ? new Response(null, { status: 204 }) : missing();
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return fail("Invalid user data.", 400);
    const fields = await userFields(body, method === "POST");
    if (method === "POST") {
      if (!("passwordHash" in fields)) return fail("Password is required.", 400);
      const user = { ...fields, createdAt: fields.updatedAt };
      const { insertedId } = await collection.insertOne(user);
      return Response.json(publicUser({ ...user, _id: insertedId }), { status: 201 });
    }
    const current = await collection.findOne(filter);
    if (!current) return missing();
    if (current.firebaseUid && (fields.email !== current.email || "passwordHash" in fields))
      return fail("Google manages this email and password.", 400);
    const updated = await collection.findOneAndUpdate(filter, { $set: fields }, { returnDocument: "after" });
    return updated ? Response.json(publicUser(updated)) : missing();
  } catch (error) {
    if (error instanceof ValidationError) return fail(error.message, 400);
    if (error instanceof MongoServerError && error.code === 11000) return fail("Email must be unique.", 409);
    return fail("Unable to access users. Check your MongoDB connection and permissions.", 503);
  }
}

export { handle as GET, handle as POST, handle as PUT, handle as DELETE };
