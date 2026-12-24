export const centres: Record<string, [number, number]> = {
  "Gulshan-e-Iqbal": [24.923, 67.092],
  DHA: [24.805, 67.065],
  Clifton: [24.817, 67.027],
  Saddar: [24.861, 67.026],
  Malir: [24.893, 67.192],
  Korangi: [24.833, 67.129],
  "North Nazimabad": [24.942, 67.043],
  "Gulistan-e-Johar": [24.919, 67.132],
  Nazimabad: [24.912, 67.032],
  Landhi: [24.844, 67.19],
  "North Karachi": [24.986, 67.068],
  PECHS: [24.868, 67.062],
  Bahadurabad: [24.883, 67.067],
  "Scheme 33": [24.99, 67.156],
  "Orangi Town": [24.955, 66.997],
};
export function distance(a: number[], b: number[]) {
  const rad = Math.PI / 180;
  const x =
    Math.sin(((b[0] - a[0]) * rad) / 2) ** 2 +
    Math.cos(a[0] * rad) *
      Math.cos(b[0] * rad) *
      Math.sin(((b[1] - a[1]) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(x)));
}
