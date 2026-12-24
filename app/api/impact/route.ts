import { database } from "../../../lib/mongodb";

export async function GET() {
  try {
    const data = (await database()).collection("assistance");
    const [impact] = await data
      .aggregate([
        { $match: { kind: "Donation", state: "Confirmed" } },
        {
          $group: {
            _id: null,
            servings: { $sum: "$servings" },
            deliveries: { $sum: 1 },
          },
        },
      ])
      .toArray();
    const [families] = await data
      .aggregate([
        { $match: { kind: "Food", state: "Matched" } },
        {
          $lookup: {
            from: "assistance",
            let: { ref: { $toString: "$_id" } },
            pipeline: [
              {
                $match: {
                  state: "Confirmed",
                  $expr: { $eq: ["$requestId", "$$ref"] },
                },
              },
              { $project: { _id: 1 } },
            ],
            as: "delivery",
          },
        },
        { $match: { "delivery.0": { $exists: true } } },
        { $group: { _id: "$owner" } },
        { $count: "total" },
      ])
      .toArray();
    return Response.json(
      {
        servings: impact?.servings ?? 0,
        deliveries: impact?.deliveries ?? 0,
        families: families?.total ?? 0,
      },
      { headers: { "Cache-Control": "public, max-age=30" } },
    );
  } catch {
    return Response.json(
      { error: "Community totals unavailable." },
      { status: 503 },
    );
  }
}
