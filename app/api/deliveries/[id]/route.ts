import { collections } from "@/lib/db";
import { jsonError, jsonOk, parseObjectId } from "@/lib/http";
import { route } from "@/lib/route";
import { hydrateDeliveries, viewerOf } from "@/lib/hydrate";
import { isViewerAllowedForDelivery } from "@/lib/serializers";

type Params = { id: string };

/** Delivery detail for its donor, volunteer, receiver or an administrator. */
export const GET = route<Params>(async (_request, auth, params) => {
  const id = parseObjectId(params.id);
  if (!id) return jsonError("Delivery not found.", 404);
  const { deliveries } = await collections();
  const delivery = await deliveries.findOne({ _id: id });
  if (!delivery) return jsonError("Delivery not found.", 404);
  const viewer = viewerOf(auth);
  if (!isViewerAllowedForDelivery(delivery, viewer)) {
    return jsonError("Delivery not found.", 404);
  }
  const [dto] = await hydrateDeliveries([delivery], viewer);
  if (!dto) return jsonError("Delivery not found.", 404);
  return jsonOk({ delivery: dto });
});
