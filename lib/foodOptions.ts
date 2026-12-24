export const FOOD_CATEGORIES = [
  "Cooked Meals",
  "Rice and Biryani",
  "Bread and Bakery",
  "Fresh Fruits",
  "Vegetables",
  "Packaged Food",
  "Beverages",
  "Grocery and Ration",
  "Other",
] as const;

export const QUANTITY_UNITS = [
  "Servings",
  "Boxes",
  "Kilograms",
  "Litres",
  "Packages",
] as const;

export const ALLERGENS = [
  "Milk",
  "Eggs",
  "Peanuts",
  "Tree nuts",
  "Wheat",
  "Soy",
  "Fish",
  "Shellfish",
  "Sesame",
] as const;

export const MEDICAL_CATEGORIES = [
  "Medicine Support",
  "Hospital Assistance",
  "Financial Assistance",
  "Medical Equipment",
  "Other",
] as const;

export const PACKAGING_OPTIONS = [
  "Sealed boxes",
  "Covered trays",
  "Original packets",
  "Foiled containers",
  "Other",
] as const;

export const TRANSPORT_OPTIONS = [
  { value: "WALKING", label: "Walking" },
  { value: "BICYCLE", label: "Bicycle" },
  { value: "MOTORCYCLE", label: "Motorcycle" },
  { value: "CAR", label: "Car" },
  { value: "VAN", label: "Van" },
] as const;

export const MAX_DONATION_IMAGES = 4;
export const MAX_MEDICAL_DOCUMENTS = 2;

/**
 * A donor's food can serve a request when the request has no specific
 * preference (or matches the category) and none of the receiver's dietary
 * restrictions appear among the donor's declared allergens.
 * If the receiver has restrictions, the donor must have explicitly declared
 * allergens; otherwise we cannot guarantee safety.
 */
export function isCompatible(
  donation: { category?: string; allergens?: string[]; allergensSpecified?: boolean },
  request: { preferences?: string; dietaryRestrictions?: string[] },
): boolean {
  const pref = request.preferences?.trim();
  if (pref && pref !== "Any suitable food" && pref !== donation.category) {
    return false;
  }
  const avoid = request.dietaryRestrictions ?? [];
  if (!avoid.length) return true;
  if (donation.allergensSpecified !== true) return false;
  return !avoid.some((a) => donation.allergens?.includes(a));
}
