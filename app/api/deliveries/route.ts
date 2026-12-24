import type { Filter } from "mongodb";
import { collections } from "@/lib/db";
import { jsonError, jsonOk, paginate, searchParams } from "@/lib/http";
import { route } from "@/lib/route";
import { hydrateDeliveries, viewerOf } from "@/lib/hydrate";
import { ACTIVE_DELIVERY_STATUSES, DELIVERY_STATUSES, type DeliveryDoc, type DeliveryStatus } from "@/models/types";

/** List deliveries visible to the signed-in user (own role scope; admins see all). */
export const GET = route(async (request, auth) => {
  const params = searchParams(request);
  const { page, limit, skip } = paginate(params, 10, 50);
  const filter: Filter<DeliveryDoc> = {};
  if (auth.role === "DONOR") filter.donorId = auth.user._id;
  else if (auth.role === "VOLUNTEER") filter.volunteerId = auth.user._id;
  else if (auth.role === "RECEIVER") filter.receiverId = auth.user._id;
  else if (auth.role !== "ADMIN") return jsonError("You do not have access to deliveries.", 403);

  const scope = params.get("scope");
  if (scope === "active") filter.status = { $in: ACTIVE_DELIVERY_STATUSES };
  else if (scope === "history") filter.status = { $in: ["DELIVERED", "CONFIRMED", "CANCELLED"] };
  else if (scope === "delivered") filter.status = "DELIVERED";
  const status = params.get("status");
  if (status && (DELIVERY_STATUSES as readonly string[]).includes(status)) {
    filter.status = status as DeliveryStatus;
  }

  const { deliveries } = await collections();
  const [docs, total] = await Promise.all([
    deliveries.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
    deliveries.countDocuments(filter),
  ]);
  const items = await hydrateDeliveries(docs, viewerOf(auth));
  return jsonOk({ items, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});
