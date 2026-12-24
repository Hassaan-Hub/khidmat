import { ObjectId } from "mongodb";
import { collections } from "./db";

/** Record an administrative action. Never include secrets or medical details. */
export async function audit(
  actorId: ObjectId,
  action: string,
  targetType: "USER" | "DONATION" | "REQUEST" | "DELIVERY" | "REPORT" | "MATCH",
  targetId: string,
  reason?: string,
): Promise<void> {
  try {
    const { auditLogs } = await collections();
    await auditLogs.insertOne({
      _id: new ObjectId(),
      actorId,
      action,
      targetType,
      targetId,
      reason: reason?.slice(0, 300),
      createdAt: new Date(),
    });
  } catch {
    /* audit logging is best-effort */
  }
}
