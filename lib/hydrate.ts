import type { ObjectId } from "mongodb";
import { collections } from "./db";
import { deliveryDTO, donationDetail, requestDTO } from "./serializers";
import type {
  DeliveryDoc,
  DonationDoc,
  RequestDoc,
  Role,
  UserDoc,
} from "../models/types";
import type { DeliveryDTO, DonationDetail, RequestDTO } from "../models/dto";
import type { AuthContext } from "./auth";

export type Viewer = { userId?: string; role: Role | null };

export function viewerOf(auth: AuthContext | null): Viewer {
  if (!auth) return { role: null };
  return { userId: auth.user._id.toHexString(), role: auth.role };
}

function uniqueIds(ids: (ObjectId | undefined | null)[]): ObjectId[] {
  const map = new Map<string, ObjectId>();
  for (const id of ids) if (id) map.set(id.toHexString(), id);
  return [...map.values()];
}

function latestBy<T extends { createdAt?: Date }>(items: T[], keyOf: (item: T) => string): Map<string, T> {
  const map = new Map<string, T>();
  for (const item of items) {
    const key = keyOf(item);
    const existing = map.get(key);
    if (!existing || (item.createdAt?.getTime() ?? 0) >= (existing.createdAt?.getTime() ?? 0)) {
      map.set(key, item);
    }
  }
  return map;
}

/** Serialize donations with their related donor, volunteer, delivery and match data. */
export async function hydrateDonations(
  donations: DonationDoc[],
  viewer: Viewer,
): Promise<DonationDetail[]> {
  if (!donations.length) return [];
  const c = await collections();
  const donorIds = uniqueIds(donations.map((d) => d.donorId));
  const volunteerIds = uniqueIds(donations.map((d) => d.volunteerId));
  const requestIds = uniqueIds(donations.map((d) => d.matchedRequestId));
  const donationIds = donations.map((d) => d._id);
  const [donors, volunteers, deliveries, requests] = await Promise.all([
    c.users.find({ _id: { $in: donorIds } }, { projection: { name: 1, email: 1 } }).toArray(),
    volunteerIds.length
      ? c.users.find({ _id: { $in: volunteerIds } }, { projection: { name: 1, phone: 1 } }).toArray()
      : Promise.resolve([]),
    c.deliveries.find({ donationId: { $in: donationIds } }).toArray(),
    requestIds.length
      ? c.requests
          .find({ _id: { $in: requestIds } }, { projection: { area: 1, requiredServings: 1, urgency: 1 } })
          .toArray()
      : Promise.resolve([]),
  ]);
  const donorMap = new Map(donors.map((u) => [u._id.toHexString(), u]));
  const volunteerMap = new Map(volunteers.map((u) => [u._id.toHexString(), u]));
  const deliveryMap = latestBy(deliveries, (d) => d.donationId.toHexString());
  const requestMap = new Map(requests.map((r) => [r._id.toHexString(), r]));

  return donations.map((donation) => {
    const id = donation._id.toHexString();
    const delivery = deliveryMap.get(id) ?? null;
    return donationDetail(donation, viewer, {
      donor: donorMap.get(donation.donorId.toHexString()) ?? null,
      volunteer: donation.volunteerId
        ? volunteerMap.get(donation.volunteerId.toHexString()) ?? null
        : null,
      delivery,
      matchedRequest: donation.matchedRequestId
        ? requestMap.get(donation.matchedRequestId.toHexString()) ?? null
        : null,
    });
  });
}

/** Serialize assistance requests with related donation, delivery and receiver data. */
export async function hydrateRequests(
  requests: RequestDoc[],
  viewer: Viewer,
  opts: { assignedVolunteerId?: string } = {},
): Promise<RequestDTO[]> {
  if (!requests.length) return [];
  const c = await collections();
  const receiverIds = uniqueIds(requests.map((r) => r.receiverId));
  const donationIds = uniqueIds(requests.map((r) => r.matchedDonationId));
  const requestIds = requests.map((r) => r._id);
  const [receivers, donations, deliveries] = await Promise.all([
    c.users.find({ _id: { $in: receiverIds } }, { projection: { name: 1, email: 1, phone: 1 } }).toArray(),
    donationIds.length
      ? c.donations
          .find(
            { _id: { $in: donationIds } },
            { projection: { title: 1, area: 1, servings: 1, images: 1, status: 1 } },
          )
          .toArray()
      : Promise.resolve([]),
    c.deliveries.find({ requestId: { $in: requestIds } }).toArray(),
  ]);
  const receiverMap = new Map(receivers.map((u) => [u._id.toHexString(), u]));
  const donationMap = new Map(donations.map((d) => [d._id.toHexString(), d]));
  const deliveryMap = latestBy(deliveries, (d) => d.requestId.toHexString());
  const volunteerIds = uniqueIds([...deliveryMap.values()].map((d) => d.volunteerId));
  const volunteers = volunteerIds.length
    ? await c.users.find({ _id: { $in: volunteerIds } }, { projection: { name: 1 } }).toArray()
    : [];
  const volunteerMap = new Map(volunteers.map((u) => [u._id.toHexString(), u]));

  return requests.map((request) => {
    const id = request._id.toHexString();
    const delivery = deliveryMap.get(id) ?? null;
    const assignedVolunteer =
      !!delivery &&
      delivery.status !== "CANCELLED" &&
      !!opts.assignedVolunteerId &&
      delivery.volunteerId.toHexString() === opts.assignedVolunteerId;
    const volunteer = delivery ? volunteerMap.get(delivery.volunteerId.toHexString()) : null;
    return requestDTO(request, viewer, {
      receiver: receiverMap.get(request.receiverId.toHexString()) ?? null,
      donation: request.matchedDonationId
        ? donationMap.get(request.matchedDonationId.toHexString()) ?? null
        : null,
      delivery,
      volunteerName: volunteer?.name ?? null,
      assignedVolunteer,
    });
  });
}

/** Serialize deliveries with related records, hiding private details from unrelated viewers. */
export async function hydrateDeliveries(
  deliveries: DeliveryDoc[],
  viewer: Viewer,
): Promise<DeliveryDTO[]> {
  if (!deliveries.length) return [];
  const c = await collections();
  const donationIds = uniqueIds(deliveries.map((d) => d.donationId));
  const requestIds = uniqueIds(deliveries.map((d) => d.requestId));
  const volunteerIds = uniqueIds(deliveries.map((d) => d.volunteerId));
  const donorIds = uniqueIds(deliveries.map((d) => d.donorId));
  const receiverIds = uniqueIds(deliveries.map((d) => d.receiverId));
  const deliveryIds = deliveries.map((d) => d._id);
  const [donations, requests, volunteers, donors, receivers, reports] = await Promise.all([
    c.donations.find({ _id: { $in: donationIds } }).toArray(),
    c.requests.find({ _id: { $in: requestIds } }).toArray(),
    c.users
      .find({ _id: { $in: volunteerIds } }, { projection: { name: 1, phone: 1, volunteerProfile: 1 } })
      .toArray(),
    c.users.find({ _id: { $in: donorIds } }, { projection: { name: 1, phone: 1 } }).toArray(),
    c.users.find({ _id: { $in: receiverIds } }, { projection: { name: 1, phone: 1 } }).toArray(),
    c.reports
      .find({ relatedRecordId: { $in: deliveryIds }, status: "OPEN" }, { projection: { relatedRecordId: 1 } })
      .toArray(),
  ]);
  const donationMap = new Map(donations.map((d) => [d._id.toHexString(), d]));
  const requestMap = new Map(requests.map((r) => [r._id.toHexString(), r]));
  const volunteerMap = new Map(volunteers.map((u) => [u._id.toHexString(), u]));
  const donorMap = new Map(donors.map((u) => [u._id.toHexString(), u]));
  const receiverMap = new Map(receivers.map((u) => [u._id.toHexString(), u]));
  const reportedSet = new Set(reports.map((r) => r.relatedRecordId.toHexString()));

  const out: DeliveryDTO[] = [];
  for (const delivery of deliveries) {
    const donation = donationMap.get(delivery.donationId.toHexString());
    const request = requestMap.get(delivery.requestId.toHexString());
    if (!donation || !request) continue;
    out.push(
      deliveryDTO(delivery, viewer, {
        donation,
        request,
        volunteer: volunteerMap.get(delivery.volunteerId.toHexString()) ?? null,
        donor: donorMap.get(delivery.donorId.toHexString()) ?? null,
        receiver: receiverMap.get(delivery.receiverId.toHexString()) ?? null,
        reported: reportedSet.has(delivery._id.toHexString()),
      }),
    );
  }
  return out;
}

export type UserLite = Pick<UserDoc, "_id" | "name" | "email">;
