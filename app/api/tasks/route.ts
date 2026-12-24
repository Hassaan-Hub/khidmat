import { authenticate } from "../../../lib/session";
import { ObjectId } from "mongodb";
import { database } from "../../../lib/mongodb";
import { categories, priorities, statuses, type Task } from "../../tasks";

async function handle(request: Request) {
  const claims = await authenticate(request);
  if (claims instanceof Response) return claims;

  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) return new Response("Set MONGODB_URI in .env to load tasks.", { status: 503 });

  try {
    const tasks = (await database()).collection<Omit<Task, "id"> & { ownerId?: ObjectId }>("tasks");
    const scope = claims.provider === "manual" ? { ownerId: claims.id } : {};

    if (request.method !== "GET") {
      const body = await request.json().catch(() => null);
      const invalid = () => new Response("Check the task details.", { status: 400 });
      if (!body) return invalid();
      const { id, title, category, priority, status } = body;
      if (request.method !== "POST" && (typeof id !== "string" || !ObjectId.isValid(id))) return invalid();

      if (request.method === "DELETE") {
        const result = await tasks.deleteOne({ ...scope, _id: new ObjectId(id) });
        if (!result.deletedCount) return new Response("Task missing", { status: 404 });
      } else {
        if (typeof title !== "string" || !title.trim() || title.length > 120 ||
            !categories.includes(category) || !priorities.includes(priority) ||
            !statuses.includes(status)) return invalid();
        const task = { title: title.trim(), category, priority, status };
        if (request.method === "POST") {
          await tasks.insertOne({ ...scope, ...task });
        } else {
          const result = await tasks.updateOne({ ...scope, _id: new ObjectId(id) }, { $set: task });
          if (!result.matchedCount) return new Response("Task missing", { status: 404 });
        }
      }
    }
    const rows = await tasks.find(scope).sort({ _id: -1 }).toArray();
    return Response.json(rows.map(({ _id, title, category, priority, status }) =>
      ({ id: _id.toHexString(), title, category, priority, status })));
  } catch {
    return new Response("Couldn’t connect to MongoDB. Check the connection and database access.", { status: 503 });
  }
}

export { handle as GET, handle as POST, handle as PUT, handle as DELETE };
