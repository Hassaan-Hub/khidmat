"use client";
import { useState, useEffect } from "react";
export function useLanguage() {
  const [roman, setRoman] = useState(false);
  useEffect(() => setRoman(localStorage.getItem("language") === "ur"), []);
  return {
    t: (en: string, ur: string) => (roman ? ur : en),
    roman,
    toggleLanguage: () => {
      localStorage.setItem("language", roman ? "en" : "ur");
      setRoman(!roman);
    },
  };
}
export const urduWords: Record<string, string> = {
  Donor: "Khana dene wala",
  Volunteer: "Razakar",
  Receiver: "Madad lene wala",
  Admin: "Muntazim",
  Donation: "Khanay ka atiya",
  Food: "Khana",
  Medical: "Tibbi madad",
  Available: "Dastiyab",
  Claimed: "Zimma le liya",
  "Picked up": "Khana le liya",
  "In transit": "Rastay mein",
  Delivered: "Pohanch gaya",
  Confirmed: "Tasdeeq ho gayi",
  Pending: "Intezaar mein",
  Matched: "Jor mil gaya",
  Expired: "Waqt khatam",
  Cancelled: "Mansookh",
  Approved: "Manzoor",
  Rejected: "Rad",
  Completed: "Mukammal",
  "Match & claim": "Jor dhoond kar zimma lein",
  "Confirm pickup": "Pickup ki tasdeeq",
  "Start delivery": "Delivery shuru karein",
  "Mark delivered": "Pohanch gaya",
  "Confirm receipt": "Mil gaya",
  Cancel: "Mansookh karein",
  Approve: "Manzoor karein",
  Complete: "Mukammal karein",
};
