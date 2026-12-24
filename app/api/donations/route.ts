import { ObjectId, type Filter, type Sort } from "mongodb";
import { collections } from "@/lib/db";
import { escapeRegex, jsonError, jsonOk, paginate, readJson, searchParams } from "@/lib/http";
import { route } from "@/lib/route";
import { requireRole, sameOrigin } from "@/lib/auth";
import { rateLimit } from "@/lib/rateLimit";
import { notifyAdmins } from "@/lib/notify";
import { uploadImage } from "@/lib/cloudinary";
import { sweepExpired, toGeoPoint, validateDonationTimes } from "@/lib/donations";
import { hydrateDonations, viewerOf } from "@/lib/hydrate";
import { donationSchema, firstIssue } from "@/lib/validation";
import { DONATION_STATUSES, type DonationDoc, type DonationStatus } from "@/models/types";

const SORTS: Record<string, Sort> = {
  newest: { createdAt: -1 },
  oldest: { createdAt: 1 },
  deadline: { pickupDeadline: 1 },
  servings: { servings: -1 },
};

/** List donations for the signed-in user's scope (own, claimable pickups, or all for admins). */
export const GET = route(async (request, auth) => {
  await sweepExpired();
  const params = searchParams(request);
  const scope = params.get("scope") ?? "mine";
  const { page, limit, skip } = paginate(params, 12, 50);
  const now = new Date();
  const filter: Filter<DonationDoc> = {};

  if (scope === "mine") {
    filter.donorId = auth.user._id;
  } else if (scope === "pickups") {
    if (auth.role !== "VOLUNTEER" && auth.role !== "ADMIN") {
      return jsonError("Only volunteers can browse available pickups.", 403);
    }
    const statuses = (params.get("status") ?? "MATCHED")
      .split(",")
      .filter((s): s is DonationStatus => (DONATION_STATUSES as readonly string[]).includes(s));
    filter.status = { $in: statuses.length ? statuses : ["MATCHED"] };
    filter.availableUntil = { $gt: now };
  } else if (scope === "all") {
    if (auth.role !== "ADMIN") return jsonError("Only administrators can view all donations.", 403);
    const status = params.get("status");
    if (status && (DONATION_STATUSES as readonly string[]).includes(status)) {
      filter.status = status as DonationStatus;
    }
  } else {
    return jsonError("Invalid listing scope.", 400);
  }

  if (scope !== "pickups") {
    const status = params.get("status");
    if (status && (DONATION_STATUSES as readonly string[]).includes(status)) {
      filter.status = status as DonationStatus;
    }
    if (params.get("available") === "1") {
      filter.status = { $in: ["AVAILABLE", "MATCHED"] };
      filter.availableUntil = { $gt: now };
    }
  }
  const category = params.get("category");
  if (category) filter.category = category;
  const area = params.get("area");
  if (area) filter.area = area;
  const search = params.get("search")?.trim();
  if (search) {
    const rx = new RegExp(escapeRegex(search.slice(0, 60)), "i");
    filter.$or = [{ title: rx }, { area: rx }, { description: rx }];
  }
  const sort = SORTS[params.get("sort") ?? "newest"] ?? SORTS.newest;

  const { donations } = await collections();
  const [docs, total] = await Promise.all([
    donations.find(filter).sort(sort).skip(skip).limit(limit).toArray(),
    donations.countDocuments(filter),
  ]);
  const items = await hydrateDonations(docs, viewerOf(auth));
  return jsonOk({ items, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

/** Create a new donation as a donor. Images are uploaded server-side to Cloudinary. */
export const POST = route(async (request, auth) => {
  if (!sameOrigin(request)) return jsonError("Invalid request origin.", 403);
  const denied = requireRole(auth, "DONOR");
  if (denied) return denied;
  const body = await readJson(request);
  if (!body) return jsonError("Expected a JSON request.", 415);
  const parsed = donationSchema.safeParse(body);
  if (!parsed.success) {
    const issue = firstIssue(parsed.error);
    return jsonError(issue.message, 400, { fields: issue.fields });
  }
  if (!(await rateLimit(`donation:create:${auth.user._id.toHexString()}`, 30, 60 * 60 * 1000))) {
    return jsonError("You are posting donations too quickly. Please try again later.", 429);
  }
  const data = parsed.data;
  const now = new Date();
  const timeError = validateDonationTimes(
    {
      preparationTime: data.preparationTime ?? null,
      pickupStart: data.pickupStart,
      pickupDeadline: data.pickupDeadline,
      availableUntil: data.availableUntil,
    },
    now,
  );
  if (timeError) {
    return jsonError(timeError.message, 400, { fields: { [timeError.field]: timeError.message } });
  }

  const images: string[] = [];
  for (const image of data.images) {
    if (image.startsWith("data:")) {
      try {
        const uploaded = await uploadImage(image, "khidmat/donations", 3 * 1024 * 1024);
        images.push(uploaded.url);
      } catch {
        return jsonError("One of the food photos could not be uploaded. Try a smaller image.", 400);
      }
    } else if (image.startsWith("https://res.cloudinary.com/")) {
      images.push(image);
    }
  }

  const doc: DonationDoc = {
    _id: new ObjectId(),
    donorId: auth.user._id,
    title: data.title,
    description: data.description,
    category: data.category,
    images,
    quantity: data.quantity,
    unit: data.unit,
    servings: data.servings,
    preparationTime: data.preparationTime ? new Date(data.preparationTime) : undefined,
    pickupStart: new Date(data.pickupStart),
    pickupDeadline: new Date(data.pickupDeadline),
    availableUntil: new Date(data.availableUntil),
    pickupLocation: toGeoPoint(data.location, data.area),
    pickupAddress: data.pickupAddress,
    area: data.area,
    contactNumber: data.contactNumber,
    packaging: data.packaging || undefined,
    allergens: data.allergens,
    allergensSpecified: data.allergensSpecified || data.allergens.length > 0,
    dietaryInformation: data.dietaryInformation || undefined,
    specialInstructions: data.specialInstructions || undefined,
    status: "AVAILABLE",
    createdAt: now,
    updatedAt: now,
  };
  const { donations } = await collections();
  await donations.insertOne(doc);
  await notifyAdmins(
    "ADMIN_MESSAGE",
    "New donation posted",
    `${doc.title} (${doc.servings} servings) is available in ${doc.area}.`,
    "/dashboard/admin/donations",
    doc._id.toHexString(),
  );
  const [detail] = await hydrateDonations([doc], viewerOf(auth));
  return jsonOk({ donation: detail }, 201);
});
