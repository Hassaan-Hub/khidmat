import type { Collection, Db, ObjectId } from "mongodb";
import { database } from "./mongodb";
import type {
  AuditLogDoc,
  DeliveryDoc,
  DonationDoc,
  MatchDoc,
  NotificationDoc,
  ReportDoc,
  RequestDoc,
  SessionDoc,
  UserDoc,
} from "../models/types";

export type Collections = {
  users: Collection<UserDoc>;
  donations: Collection<DonationDoc>;
  requests: Collection<RequestDoc>;
  deliveries: Collection<DeliveryDoc>;
  matches: Collection<MatchDoc>;
  notifications: Collection<NotificationDoc>;
  sessions: Collection<SessionDoc>;
  reports: Collection<ReportDoc>;
  auditLogs: Collection<AuditLogDoc>;
  rateLimits: Collection<{ _id: string; count: number; expiresAt: Date }>;
};

export async function collections(): Promise<Collections> {
  const db: Db = await database();
  return {
    users: db.collection<UserDoc>("users"),
    donations: db.collection<DonationDoc>("donations"),
    requests: db.collection<RequestDoc>("requests"),
    deliveries: db.collection<DeliveryDoc>("deliveries"),
    matches: db.collection<MatchDoc>("matches"),
    notifications: db.collection<NotificationDoc>("notifications"),
    sessions: db.collection<SessionDoc>("sessions"),
    reports: db.collection<ReportDoc>("reports"),
    auditLogs: db.collection<AuditLogDoc>("auditLogs"),
    rateLimits: db.collection("rateLimits"),
  };
}

const cache = globalThis as typeof globalThis & {
  khidmatIndexes?: Promise<void>;
};

/** Create indexes once per server process. Safe to call repeatedly. */
let identityIndexes: Promise<void> | undefined;
export function ensureIdentityIndexes() {
  if (!identityIndexes) {
    identityIndexes = collections()
      .then(async (c) => {
        await Promise.all([
          c.users.createIndex({ email: 1 }, { unique: true }),
          c.users.createIndex(
            { firebaseUid: 1 },
            { unique: true, sparse: true },
          ),
          c.sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
          c.rateLimits.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
        ]);
      })
      .catch((error) => {
        identityIndexes = undefined;
        throw error;
      });
  }
  return identityIndexes;
}
export function ensureIndexes(): Promise<void> {
  if (!cache.khidmatIndexes) {
    cache.khidmatIndexes = (async () => {
      const c = await collections();
      await Promise.all([
        c.users.createIndex({ email: 1 }, { unique: true, name: "email_1" }),
        c.users.createIndex(
          { firebaseUid: 1 },
          { unique: true, sparse: true, name: "firebaseUid_1" },
        ),
        c.users.createIndex({ role: 1 }),
        c.donations.createIndex({ donorId: 1, createdAt: -1 }),
        c.donations.createIndex({ status: 1, availableUntil: 1 }),
        c.donations.createIndex({ status: 1, area: 1 }),
        c.donations.createIndex({ createdAt: -1 }),
        c.donations.createIndex({ pickupLocation: "2dsphere" }),
        c.requests.createIndex({ receiverId: 1, createdAt: -1 }),
        c.requests.createIndex({ requestType: 1, status: 1, requiredDate: 1 }),
        c.requests.createIndex({ matchedDonationId: 1 }, { sparse: true }),
        c.requests.createIndex({ area: 1, status: 1 }),
        c.deliveries.createIndex({ donationId: 1 }),
        c.deliveries.createIndex({ requestId: 1 }),
        c.deliveries.createIndex({ volunteerId: 1, createdAt: -1 }),
        c.deliveries.createIndex({ receiverId: 1, createdAt: -1 }),
        c.deliveries.createIndex({ donorId: 1, createdAt: -1 }),
        c.deliveries.createIndex(
          { donationId: 1 },
          {
            name: "one_active_delivery_per_donation",
            unique: true,
            partialFilterExpression: {
              status: { $in: ["CLAIMED", "PICKED_UP", "IN_TRANSIT"] },
            },
          },
        ),
        c.deliveries.createIndex(
          { volunteerId: 1 },
          {
            name: "one_active_delivery_per_volunteer",
            unique: true,
            partialFilterExpression: {
              status: { $in: ["CLAIMED", "PICKED_UP", "IN_TRANSIT"] },
            },
          },
        ),
        c.matches.createIndex({ donationId: 1, createdAt: -1 }),
        c.matches.createIndex({ status: 1 }),
        c.notifications.createIndex({ userId: 1, createdAt: -1 }),
        c.notifications.createIndex({ userId: 1, isRead: 1 }),
        c.sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
        c.sessions.createIndex({ userId: 1 }),
        c.reports.createIndex({ status: 1, createdAt: -1 }),
        c.auditLogs.createIndex({ createdAt: -1 }),
        c.auditLogs.createIndex({ actorId: 1 }),
        c.rateLimits.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      ]);
    })().catch((error) => {
      cache.khidmatIndexes = undefined;
      throw error;
    });
  }
  return cache.khidmatIndexes;
}

export function idString(value: ObjectId | string): string {
  return typeof value === "string" ? value : value.toHexString();
}
