export const foodTypes = [
  "Cooked meal",
  "Rice & biryani",
  "Bread & bakery",
  "Fruit",
  "Vegetables",
  "Packaged food",
  "Drinks",
  "Groceries",
  "Other",
];
export const restrictions = [
  "Milk",
  "Eggs",
  "Peanuts",
  "Tree nuts",
  "Wheat",
  "Soy",
  "Fish",
  "Shellfish",
  "Sesame",
];
export const needs = ["Any suitable food", ...foodTypes];
export function compatible(
  donation: { category?: string; allergens?: string[]; specified?: boolean },
  request: { category?: string; allergens?: string[] },
) {
  if (
    request.category &&
    request.category !== needs[0] &&
    donation.category !== request.category
  )
    return false;
  if (!request.allergens?.length) return true;
  return (
    donation.specified === true &&
    !request.allergens.some((a) => donation.allergens?.includes(a))
  );
}
