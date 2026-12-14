// Indian-rupee formatting shared by every component.

/** Full amount with Indian digit grouping: ₹1,25,000. */
export const inr = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

/** Lakh / crore with two decimals above ₹1 L, full rupees below: ₹12.50 L, ₹45,000. */
export function lakhs(n: number) {
  const a = Math.abs(n), s = n < 0 ? "−" : "";
  if (a >= 1e7) return `${s}₹${(a / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `${s}₹${(a / 1e5).toFixed(2)} L`;
  return s + inr(a);
}

/** Short label for charts and dense tables: ₹1.8 L, ₹25 L, ₹2 Cr, ₹45k. */
export function compact(n: number) {
  const a = Math.abs(n), s = n < 0 ? "−" : "";
  if (a < 500) return "₹0";
  const d = (v: number) => (v >= 10 ? v.toFixed(0) : v.toFixed(1).replace(/\.0$/, ""));
  if (a >= 1e7) return `${s}₹${d(a / 1e7)} Cr`;
  if (a >= 1e5) return `${s}₹${d(a / 1e5)} L`;
  return `${s}₹${Math.round(a / 1000)}k`;
}
