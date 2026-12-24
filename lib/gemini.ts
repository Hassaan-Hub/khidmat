import { GoogleGenAI } from "@google/genai";
import type { ObjectId } from "mongodb";
import { z } from "zod";
import { distanceKm, pointOf } from "./areas";
import { isCompatible } from "./foodOptions";
import type { DonationDoc, RequestDoc, Urgency } from "../models/types";

export type ScoredCandidate = {
  candidateId: string;
  requestId: ObjectId;
  request: RequestDoc;
  distanceKm: number;
  requiredServings: number;
  urgency: Urgency;
  area: string;
  waitingMinutes: number;
  minutesUntilNeeded: number | null;
  reasons: string[];
};

export const MAX_MATCH_DISTANCE_KM = 15;

function buildReasons(
  donation: DonationDoc,
  request: RequestDoc,
  km: number,
  now: Date,
): string[] {
  const reasons: string[] = [];
  if (km <= 3) reasons.push("Very close to the pickup area");
  else if (km <= 8) reasons.push("Nearby delivery area");
  else reasons.push("Within the same city zone");
  if (request.urgency === "URGENT") reasons.push("Marked as urgent");
  if (request.requiredServings === donation.servings) {
    reasons.push("Needs exactly the available servings");
  } else {
    reasons.push("Serving quantity fits within this donation");
  }
  if (request.requiredDate) {
    const hours = (request.requiredDate.getTime() - now.getTime()) / 3_600_000;
    if (hours <= 6) reasons.push("Needed within the next few hours");
    else if (hours <= 24) reasons.push("Needed today or tomorrow");
  }
  if (!request.dietaryRestrictions.length) {
    reasons.push("No dietary conflicts declared");
  } else {
    reasons.push("Dietary restrictions compatible with declared allergens");
  }
  return reasons;
}

/**
 * Deterministically shortlist eligible, compatible food requests for a donation.
 * All distances are calculated server-side; nothing here is AI-generated.
 */
export function shortlistCandidates(
  donation: DonationDoc,
  requests: RequestDoc[],
  now = new Date(),
): ScoredCandidate[] {
  const origin = pointOf(donation.pickupLocation, donation.area);
  return requests
    .filter((request) => request.requestType === "FOOD" && request.status === "APPROVED")
    .filter((request) => !request.matchedDonationId)
    .filter((request) => (request.requiredServings ?? 1) <= donation.servings)
    .filter((request) => !request.requiredDate || request.requiredDate.getTime() > now.getTime())
    .filter((request) => isCompatible(donation, request))
    .map((request) => {
      const km =
        Math.round(distanceKm(origin, pointOf(request.privateLocation, request.area)) * 10) / 10;
      const waitingMinutes = Math.max(
        0,
        Math.floor((now.getTime() - new Date(request.createdAt).getTime()) / 60_000),
      );
      const minutesUntilNeeded = request.requiredDate
        ? Math.floor((new Date(request.requiredDate).getTime() - now.getTime()) / 60_000)
        : null;
      return {
        candidateId: "",
        requestId: request._id,
        request,
        distanceKm: km,
        requiredServings: request.requiredServings ?? 1,
        urgency: request.urgency ?? "NORMAL",
        area: request.area,
        waitingMinutes,
        minutesUntilNeeded,
        reasons: buildReasons(donation, request, km, now),
      };
    })
    .filter((candidate) => candidate.distanceKm <= MAX_MATCH_DISTANCE_KM)
    .sort(
      (a, b) =>
        Number(b.urgency === "URGENT") - Number(a.urgency === "URGENT") ||
        a.distanceKm - b.distanceKm ||
        b.waitingMinutes - a.waitingMinutes,
    )
    .slice(0, 8)
    .map((candidate, index) => ({
      ...candidate,
      candidateId: `candidate_${String(index + 1).padStart(2, "0")}`,
    }));
}

function fallbackScore(candidate: ScoredCandidate, availableServings: number): number {
  let score = 0;
  if (candidate.urgency === "URGENT") score += 50;
  score += Math.max(0, MAX_MATCH_DISTANCE_KM - candidate.distanceKm) * 2;
  score += Math.min(candidate.waitingMinutes, 720) / 60;
  if (candidate.requiredServings === availableServings) score += 5;
  if (candidate.minutesUntilNeeded !== null && candidate.minutesUntilNeeded <= 360) score += 4;
  return score;
}

export function fallbackChoice(
  candidates: ScoredCandidate[],
  availableServings: number,
): ScoredCandidate {
  return [...candidates].sort(
    (a, b) => fallbackScore(b, availableServings) - fallbackScore(a, availableServings),
  )[0]!;
}

export type MatchRecommendation = {
  source: "GEMINI" | "FALLBACK";
  aiConfigured: boolean;
  model: string | null;
  fallbackReason?: string;
  recommended: ScoredCandidate;
  matchReasons: string[];
  explanation: string;
};

const aiResponseSchema = z.object({
  recommendedCandidateId: z.string().trim(),
  matchReasons: z.array(z.string().trim().min(1).max(160)).min(1).max(5),
  explanation: z.string().trim().min(10).max(600),
});

function fallback(
  candidates: ScoredCandidate[],
  availableServings: number,
  aiConfigured: boolean,
  model: string | null,
  fallbackReason: string,
): MatchRecommendation {
  const recommended = fallbackChoice(candidates, availableServings);
  const explanation =
    `Distance-based match: ${recommended.requiredServings} servings requested in ${recommended.area}, ` +
    `about ${recommended.distanceKm} km from the pickup area` +
    (recommended.urgency === "URGENT" ? ", marked urgent" : "") +
    `. The request has been waiting ${recommended.waitingMinutes} minutes.`;
  return {
    source: "FALLBACK",
    aiConfigured,
    model,
    fallbackReason,
    recommended,
    matchReasons: recommended.reasons.slice(0, 5),
    explanation,
  };
}

/**
 * Ask Gemini to pick the best candidate from a server-validated shortlist.
 * Only anonymized, non-identifying fields are sent. Any AI failure falls
 * back to a transparent distance-based recommendation.
 */
export async function recommendMatch(
  donation: DonationDoc,
  candidates: ScoredCandidate[],
): Promise<MatchRecommendation> {
  const key = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  const availableServings = donation.servings;

  if (!candidates.length) throw new Error("No eligible candidates.");
  if (!key) {
    return fallback(candidates, availableServings, false, null, "AI matching is not configured; showing a distance-based recommendation.");
  }

  try {
    const ai = new GoogleGenAI({ apiKey: key, httpOptions: { timeout: 9000 } });
    const payload = {
      donation: {
        category: donation.category,
        servings: donation.servings,
        area: donation.area,
      },
      candidates: candidates.map((candidate) => ({
        candidateId: candidate.candidateId,
        area: candidate.area,
        distanceKm: candidate.distanceKm,
        requiredServings: candidate.requiredServings,
        urgency: candidate.urgency,
        waitingMinutes: candidate.waitingMinutes,
        minutesUntilNeeded: candidate.minutesUntilNeeded,
      })),
    };
    const response = await ai.models.generateContent({
      model,
      contents: [
        "You are the matching assistant for Khidmat, a food rescue platform in Karachi.",
        "Choose the single best assistance request for this available food donation.",
        "Rules:",
        "- Only choose from the provided candidates, using their candidateId exactly.",
        "- Prefer urgent requests, then closer distance, then requests that have waited longer, then a serving count that closely matches the donation.",
        "- For equally suitable requests, prefer the closest one.",
        "- Never invent candidates, locations, distances, people or numbers.",
        '- Respond with JSON only: {"recommendedCandidateId": string, "matchReasons": string[], "explanation": string}',
        JSON.stringify(payload),
      ].join("\n"),
      config: { responseMimeType: "application/json", temperature: 0 },
    });
    const text = (response.text ?? "")
      .trim()
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "");
    const parsed = aiResponseSchema.safeParse(JSON.parse(text));
    if (!parsed.success) {
      return fallback(candidates, availableServings, true, model, "AI returned an unexpected response; showing a distance-based recommendation.");
    }
    const recommended = candidates.find(
      (candidate) => candidate.candidateId === parsed.data.recommendedCandidateId,
    );
    if (!recommended) {
      return fallback(candidates, availableServings, true, model, "AI selected an unknown candidate; showing a distance-based recommendation.");
    }
    return {
      source: "GEMINI",
      aiConfigured: true,
      model,
      recommended,
      matchReasons: parsed.data.matchReasons,
      explanation: parsed.data.explanation,
    };
  } catch {
    return fallback(candidates, availableServings, true, model, "AI service is temporarily unavailable; showing a distance-based recommendation.");
  }
}
