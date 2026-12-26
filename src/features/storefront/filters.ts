export const PAGE_SIZE = 12;
export const SORTS = ["newest", "price_asc", "price_desc"] as const;
export type Sort = (typeof SORTS)[number];
export type Filters = {
  q: string;
  category: string;
  min: string;
  max: string;
  size: string;
  color: string;
  sort: Sort;
  page: number;
};
export function pricePaise(value: string): number | undefined {
  if (!value.trim()) return undefined;
  if (!/^\d+(\.\d{1,2})?$/.test(value.trim()) || value.length > 18)
    throw Error(
      "Enter a valid price in rupees, with up to two decimal places.",
    );
  const [whole, fraction = ""] = value.trim().split(".");
  const n = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  if (n > BigInt(Number.MAX_SAFE_INTEGER))
    throw Error("Price is outside the supported range.");
  return Number(n);
}
export function readFilters(params: URLSearchParams): Filters {
  const sort = params.get("sort") ?? "newest";
  const rawPage = Number(params.get("page") ?? 1);
  const page =
    Number.isInteger(rawPage) && rawPage >= 1 && rawPage <= 8334 ? rawPage : 1;
  return {
    q: (params.get("q") ?? "").trim().slice(0, 160),
    category: (params.get("category") ?? "").slice(0, 120),
    min: (params.get("min") ?? "").slice(0, 18),
    max: (params.get("max") ?? "").slice(0, 18),
    size: (params.get("size") ?? "").slice(0, 60),
    color: (params.get("color") ?? "").slice(0, 60),
    sort: SORTS.includes(sort as Sort) ? (sort as Sort) : "newest",
    page,
  };
}
export function validateFilters(f: Filters) {
  const min = pricePaise(f.min);
  const max = pricePaise(f.max);
  if (min !== undefined && max !== undefined && min > max)
    throw Error("Minimum price must not exceed maximum price.");
  return { min, max };
}
export function filterParams(f: Filters) {
  const p = new URLSearchParams();
  for (const [key, value] of Object.entries(f)) {
    if (
      value !== "" &&
      !(key === "sort" && value === "newest") &&
      !(key === "page" && value === 1)
    )
      p.set(key, String(value));
  }
  return p;
}
export function currency(paise: number | bigint) {
  const n = BigInt(paise);
  const whole = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(n / 100n);
  return n % 100n === 0n
    ? whole
    : whole + "." + (n % 100n).toString().padStart(2, "0");
}
export function effectivePrice(v: {
  price_paise: number;
  sale_price_paise: number | null;
}) {
  return v.sale_price_paise !== null &&
    v.sale_price_paise > 0 &&
    v.sale_price_paise < v.price_paise
    ? v.sale_price_paise
    : v.price_paise;
}
