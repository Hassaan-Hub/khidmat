import { ObjectId } from "mongodb";
import { collections } from "./db";
import type { NotificationType } from "../models/types";

/** Persist an in-app notification for a single user. */
export async function notify(
  userId: ObjectId,
  type: NotificationType,
  title: string,
  message: string,
  link?: string,
  relatedRecordId?: string,
): Promise<void> {
  try {
    const { notifications } = await collections();
    await notifications.insertOne({
      _id: new ObjectId(),
      userId,
      type,
      title,
      message,
      link,
      relatedRecordId,
      isRead: false,
      createdAt: new Date(),
    });
  } catch (error) {
    console.error(
      "[khidmat] notification failed:",
      error instanceof Error ? error.message : "unknown",
    );
  }
}

/** Notify every administrator. Messages must never contain sensitive details. */
export async function notifyAdmins(
  type: NotificationType,
  title: string,
  message: string,
  link?: string,
  relatedRecordId?: string,
): Promise<void> {
  try {
    const { users } = await collections();
    const admins = await users
      .find({ role: "ADMIN" }, { projection: { _id: 1 } })
      .toArray();
    for (const admin of admins) {
      await notify(admin._id, type, title, message, link, relatedRecordId);
    }
  } catch {
    /* notifications are best-effort */
  }
}
