import { collections } from "@/lib/db";
import { jsonError, jsonOk, searchParams } from "@/lib/http";
import { publicRoute } from "@/lib/route";
import { areaCentre, distanceKm } from "@/lib/areas";
import { sweepExpired } from "@/lib/donations";
import { hydrateDonations, viewerOf } from "@/lib/hydrate";
import type { DonationDoc } from "@/models/types";

/** Public nearby search using MongoDB geospatial queries (privacy-safe fields only). */
export const GET = publicRoute(async (request) => {
  const params = searchParams(request);
  const latRaw = Number.parseFloat(params.get("lat") ?? "");
  const lngRaw = Number.parseFloat(params.get("lng") ?? "");
  const area = params.get("area") ?? "";
  let origin: [number, number] | null = null;
  if (Number.isFinite(latRaw) && Number.isFinite(lngRaw) && Math.abs(latRaw) <= 90 && Math.abs(lngRaw) <= 180) {
    origin = [latRaw, lngRaw];
  } else if (area) {
    origin = areaCentre(area);
  }
  if (!origin) return jsonError("Provide a location (lat and lng) or an area.", 400);

  const radiusKm = Math.min(50, Math.max(1, Number.parseFloat(params.get("radiusKm") ?? "10") || 10));
  const limit = Math.min(30, Math.max(1, Number.parseInt(params.get("limit") ?? "12", 10) || 12));
  const category = params.get("category");
  const now = new Date();
  await sweepExpired(now);

  const { donations } = await collections();
  const query: Record<string, unknown> = {
    status: { $in: ["AVAILABLE", "MATCHED"] },
    availableUntil: { $gt: now },
  };
  if (category) query.category = category;

  let docs: (DonationDoc & { distMeters?: number })[];
  try {
    docs = (await donations
      .aggregate([
        {
          $geoNear: {
            near: { type: "Point", coordinates: [origin[1], origin[0]] },
            distanceField: "distMeters",
            maxDistance: radiusKm * 1000,
            spherical: true,
            query,
          },
        },
        { $limit: limit },
      ])
      .toArray()) as (DonationDoc & { distMeters?: number })[];
  } catch {
    // Fallback if a legacy record lacks a valid location: compute distance in memory.
    const all = await donations.find(query).limit(200).toArray();
    docs = all
      .map((d) => {
        const coords = d.pickupLocation?.coordinates;
        const point: [number, number] = coords && coords.length === 2
          ? [coords[1]!, coords[0]!]
          : areaCentre(d.area);
        return { ...d, distMeters: distanceKm(origin!, point) * 1000 };
      })
      .filter((d) => (d.distMeters ?? Infinity) <= radiusKm * 1000)
      .sort((a, b) => (a.distMeters ?? 0) - (b.distMeters ?? 0))
      .slice(0, limit);
  }

  const hydrated = await hydrateDonations(docs, viewerOf(null));
  const items = hydrated.map((item, index) => ({
    ...item,
    distanceKm: Math.round(((docs[index]?.distMeters ?? 0) / 1000) * 10) / 10,
  }));
  return jsonOk({ items, origin: { lat: origin[0], lng: origin[1] }, radiusKm });
});
