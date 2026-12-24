import { MongoClient } from "mongodb";

const cache = globalThis as typeof globalThis & {
  sprintDb?: { uri: string; client: MongoClient };
};

export async function database() {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) throw new Error("Missing MONGODB_URI");
  if (cache.sprintDb?.uri !== uri) {
    const previous = cache.sprintDb;
    cache.sprintDb = {
      uri,
      client: new MongoClient(uri, {
        serverSelectionTimeoutMS: 6500,
        connectTimeoutMS: 6000,
        maxPoolSize: 8,
        maxIdleTimeMS: 30000,
      }),
    };
    await previous?.client.close();
  }
  return cache.sprintDb.client.db();
}
