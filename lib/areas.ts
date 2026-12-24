/** Karachi areas with approximate centres (used for area-level privacy + distance fallback). */
export const AREAS: Record<string, [number, number]> = {
  "Gulshan-e-Iqbal": [24.923, 67.092],
  "Gulistan-e-Johar": [24.919, 67.132],
  "North Nazimabad": [24.942, 67.043],
  Nazimabad: [24.912, 67.032],
  DHA: [24.805, 67.065],
  Clifton: [24.817, 67.027],
  Saddar: [24.861, 67.026],
  Korangi: [24.833, 67.129],
  Landhi: [24.844, 67.19],
  Malir: [24.893, 67.192],
  "Federal B Area": [24.925, 67.06],
  Liaquatabad: [24.905, 67.045],
  "North Karachi": [24.986, 67.068],
  "Surjani Town": [24.995, 67.045],
  "Shah Faisal Colony": [24.876, 67.155],
  "Scheme 33": [24.99, 67.156],
  Bahadurabad: [24.883, 67.067],
  PECHS: [24.868, 67.062],
  "Orangi Town": [24.955, 66.997],
  Other: [24.8607, 67.0011],
};

export const AREA_NAMES = Object.keys(AREAS);

export const KARACHI_CENTER: [number, number] = [24.8607, 67.0011];

/** Great-circle distance in kilometres between [lat, lng] pairs. */
export function distanceKm(a: [number, number], b: [number, number]): number {
  const rad = Math.PI / 180;
  const x =
    Math.sin(((b[0] - a[0]) * rad) / 2) ** 2 +
    Math.cos(a[0] * rad) *
      Math.cos(b[0] * rad) *
      Math.sin(((b[1] - a[1]) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(x)));
}

export function areaCentre(area: string): [number, number] {
  return AREAS[area] ?? KARACHI_CENTER;
}

/** Convert a stored GeoJSON point or an area name into a [lat, lng] tuple. */
export function pointOf(
  location: { coordinates?: number[] } | undefined,
  area: string,
): [number, number] {
  if (location?.coordinates && location.coordinates.length === 2) {
    return [location.coordinates[1], location.coordinates[0]];
  }
  return areaCentre(area);
}
