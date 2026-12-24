import { GoogleGenAI } from "@google/genai";
import type { Document } from "mongodb";

export async function matchFood(donation: Document, candidates: Document[]) {
  const key = process.env.GEMINI_API_KEY;
  const fallback = { index: 0, method: "Urgency, distance and waiting time" };
  if (!key || !candidates.length) return fallback;
  try {
    const ai = new GoogleGenAI({ apiKey: key, httpOptions: { timeout: 6500 } });
    const data = candidates.map((r, index) => ({
      index,
      urgent: r.urgency === "Urgent",
      distanceKm: Number(r.km.toFixed(1)),
      servings: r.count,
      minutesLeft: Math.floor((+r.end - Date.now()) / 60000),
    }));
    const response = await ai.models.generateContent({
      model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
      contents:
        "Choose one nearby food request for " +
        donation.count +
        " portions. Prioritize urgent requests, short distance, urgent deadlines and serving fit. Lower index means longer wait. Return JSON with index only. " +
        JSON.stringify(data),
      config: { responseMimeType: "application/json", temperature: 0 },
    });
    const { index } = JSON.parse(response.text || "{}");
    if (Number.isInteger(index) && candidates[index])
      return { index, method: "Gemini" };
  } catch {
    return fallback;
  }
  return fallback;
}
