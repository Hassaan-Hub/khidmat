import { collections } from "./db";
import { areaCentre } from "./areas";
import type { GeoPoint } from "../models/types";

/** Convert a client lat/lng (or area fallback) into a stored GeoJSON point. */
export function toGeoPoint(
  location: { lat: number; lng: number } | null | undefined,
  area: string,
): GeoPoint {
  if (location && Number.isFinite(location.lat) && Number.isFinite(location.lng)) {
    return { type: "Point", coordinates: [location.lng, location.lat] };
  }
  const [lat, lng] = areaCentre(area);
  return { type: "Point", coordinates: [lng, lat] };
}

export type TimeCheck = { field: string; message: string } | null;

/** Logical validation for donation timestamps. */
export function validateDonationTimes(
  input: {
    preparationTime?: Date | string | null;
    pickupStart: Date | string;
    pickupDeadline: Date | string;
    availableUntil: Date | string;
  },
  now = new Date(),
): TimeCheck {
  const prep = input.preparationTime ? new Date(input.preparationTime) : null;
  const start = new Date(input.pickupStart);
  const deadline = new Date(input.pickupDeadline);
  const until = new Date(input.availableUntil);
  if ([start, deadline, until].some((d) => Number.isNaN(d.getTime()))) {
    return { field: "pickupStart", message: "Enter valid pickup and availability times." };
  }
  if (deadline.getTime() <= now.getTime()) {
    return { field: "pickupDeadline", message: "The pickup deadline must be in the future." };
  }
  if (start.getTime() >= deadline.getTime()) {
    return { field: "pickupDeadline", message: "Pickup deadline must be after the pickup start time." };
  }
  if (until.getTime() <= now.getTime()) {
    return { field: "availableUntil", message: "Availability must end in the future." };
  }
  if (until.getTime() < deadline.getTime()) {
    return {
      field: "availableUntil",
      message: "Availability must last until at least the pickup deadline.",
    };
  }
  if (prep && prep.getTime() > deadline.getTime()) {
    return {
      field: "preparationTime",
      message: "Preparation time cannot be after the pickup deadline.",
    };
  }
  return null;
}

/**
 * Expire stale donations. Matched donations that pass their availability
 * window are expired and their request is released back to the approved pool.
 */
export async function sweepExpired(now = new Date()): Promise<void> {
  const { donations, requests } = await collections();
  await donations.updateMany(
    { status: "AVAILABLE", availableUntil: { $lt: now } },
    { $set: { status: "EXPIRED", updatedAt: now } },
  );
  const stale = await donations
    .find(
      { status: "MATCHED", availableUntil: { $lt: now } },
      { projection: { _id: 1, matchedRequestId: 1 } },
    )
    .limit(100)
    .toArray();
  for (const donation of stale) {
    const result = await donations.updateOne(
      { _id: donation._id, status: "MATCHED" },
      { $set: { status: "EXPIRED", updatedAt: now } },
    );
    if (result.modifiedCount && donation.matchedRequestId) {
      await requests.updateOne(
        { _id: donation.matchedRequestId, status: "MATCHED", matchedDonationId: donation._id },
        { $set: { status: "APPROVED", updatedAt: now }, $unset: { matchedDonationId: "" } },
      );
    }
  }
}
