import { supabase } from "@/lib/supabase";
import type { Database } from "@/types/database";
import { PAGE_SIZE, validateFilters, type Filters } from "./filters";
type Functions = Database["public"]["Functions"];
type CardRow = Functions["storefront_catalog"]["Returns"][number];
export type CatalogCard = Omit<CardRow, "image_path" | "image_alt"> & {
  image_path: string | null;
  image_alt: string | null;
};
type VariantRow = Functions["storefront_variants"]["Returns"][number];
export type Variant = Omit<VariantRow, "sale_price_paise"> & {
  sale_price_paise: number | null;
};
export type ImageMeta = {
  object_path: string;
  alt_text: string;
  position: number;
};
function client() {
  if (!supabase) throw Error("Store connection is not configured.");
  return supabase;
}
function unwrap<T>(r: {
  data: T | null;
  error: { message: string } | null;
}): NonNullable<T> {
  if (r.error) throw Error(r.error.message);
  if (r.data === null) throw Error("The store returned no data.");
  return r.data as NonNullable<T>;
}
export async function categories() {
  return unwrap(
    await client()
      .from("categories")
      .select("id,name,slug")
      .eq("active", true)
      .order("name")
      .limit(100),
  );
}
export type Settings = {
  brand: string;
  support: string;
  shipping: string;
  announcement: string;
  promotionTitle: string;
  promotionCopy: string;
  returns: string;
};
const setting = (value: unknown) =>
  typeof value === "string" ? value.trim() : "";
const env = import.meta.env;
export const defaultSettings: Settings = {
  brand: setting(env.VITE_STORE_NAME) || "Storefront",
  support: setting(env.VITE_STORE_SUPPORT_EMAIL),
  shipping: setting(env.VITE_STORE_SHIPPING_NOTICE),
  announcement: setting(env.VITE_STORE_ANNOUNCEMENT),
  promotionTitle: setting(env.VITE_STORE_PROMOTION_TITLE),
  promotionCopy: setting(env.VITE_STORE_PROMOTION_COPY),
  returns: setting(env.VITE_STORE_RETURNS_NOTICE),
};
export async function settings(): Promise<Settings> {
  const rows = unwrap(
    await client()
      .from("store_settings")
      .select("setting_key,value")
      .in("setting_key", ["store_name", "support_email", "shipping_notice"]),
  );
  const values = Object.fromEntries(
    rows.map((r) => [r.setting_key, setting(r.value)]),
  );
  return {
    ...defaultSettings,
    brand: values.store_name || defaultSettings.brand,
    support: values.support_email || defaultSettings.support,
    shipping: values.shipping_notice || defaultSettings.shipping,
  };
}
// A migration may be awaiting production approval. Only return an empty
// catalogue if the existing published-products endpoint confirms no products.
// Never invent availability or silently hide a populated catalogue.
async function confirmedEmpty() {
  const result = await client()
    .from("products")
    .select("id", { count: "exact", head: true })
    .eq("status", "published")
    .lte("published_at", new Date().toISOString());
  return !result.error && result.count === 0;
}
const missingRpc = (error: { code: string }) =>
  error.code === "PGRST202" || error.code === "42883";
export async function catalog(args: Functions["storefront_catalog"]["Args"]) {
  const result = await client().rpc("storefront_catalog", args);
  if (result.error && missingRpc(result.error)) {
    if (await confirmedEmpty()) return [];
    throw Error(
      "Product availability is being configured. Please try again later.",
    );
  }
  return unwrap(result);
}
export async function browse(f: Filters) {
  const { min, max } = validateFilters(f);
  const rows = await catalog({
    p_search: f.q,
    p_category: f.category,
    p_min_paise: min,
    p_max_paise: max,
    p_size: f.size,
    p_color: f.color,
    p_sort: f.sort,
    p_offset: (f.page - 1) * PAGE_SIZE,
    p_limit: PAGE_SIZE + 1,
  });
  return { items: rows.slice(0, PAGE_SIZE), hasNext: rows.length > PAGE_SIZE };
}
export async function options(category: string) {
  const r = await client().rpc("storefront_options", { p_category: category });
  if (r.error && missingRpc(r.error) && (await confirmedEmpty()))
    return { sizes: [], colors: [] };
  const rows = unwrap(r);
  return {
    sizes: rows.filter((r) => r.kind === "size").map((r) => r.value),
    colors: rows.filter((r) => r.kind === "color").map((r) => r.value),
  };
}
export async function productDetail(slug: string) {
  const db = client();
  const r = await db
    .from("products")
    .select(
      "id,slug,name,description,featured,published_at,categories!inner(name,slug,active)",
    )
    .eq("slug", slug)
    .eq("status", "published")
    .eq("categories.active", true)
    .lte("published_at", new Date().toISOString())
    .maybeSingle();
  if (r.error) throw Error(r.error.message);
  if (!r.data) return null;
  const p = r.data;
  const [variants, images] = await Promise.all([
    db.rpc("storefront_variants", { p_slug: slug }),
    db
      .from("product_images")
      .select("object_path,alt_text,position")
      .eq("product_id", p.id)
      .order("position")
      .limit(60),
  ]);
  return { product: p, variants: unwrap(variants), images: unwrap(images) };
}
export type ProductDetail = NonNullable<
  Awaited<ReturnType<typeof productDetail>>
>;
const urlCache = new Map<string, { url: string; until: number }>();
const pending = new Map<string, Promise<string | null>>();
const EXPIRE = 120;
export function invalidateImage(path: string) {
  urlCache.delete(path);
}
export async function imageUrls(paths: readonly string[]) {
  const unique = [...new Set(paths.filter(Boolean))];
  const need = unique.filter(
    (p) =>
      !pending.has(p) &&
      !(urlCache.get(p) && urlCache.get(p)!.until > Date.now()),
  );
  if (need.length) {
    const batch = (async () => {
      try {
        const result = await client()
          .storage.from("product-images")
          .createSignedUrls(need, EXPIRE);
        if (result.error) return new Map<string, string>();
        return new Map(
          (result.data ?? [])
            .filter((r) => r.path && r.signedUrl && !r.error)
            .map((r) => [r.path!, r.signedUrl!]),
        );
      } catch {
        return new Map<string, string>();
      }
    })();
    for (const path of need) {
      const promise = batch
        .then((urls) => {
          const url = urls.get(path) ?? null;
          if (url)
            urlCache.set(path, {
              url,
              until: Date.now() + (EXPIRE - 20) * 1000,
            });
          return url;
        })
        .finally(() => pending.delete(path));
      pending.set(path, promise);
    }
  }
  const entries = await Promise.all(
    unique.map(async (path) => {
      const active = pending.get(path);
      const cached = urlCache.get(path);
      return [
        path,
        active
          ? await active
          : cached && cached.until > Date.now()
            ? cached.url
            : null,
      ] as const;
    }),
  );
  // Bound in-memory cache. Never persist signed URLs.
  for (const [key, value] of urlCache)
    if (value.until <= Date.now()) urlCache.delete(key);
  while (urlCache.size > 200) {
    const key = urlCache.keys().next().value;
    if (key === undefined) break;
    urlCache.delete(key);
  }
  return Object.fromEntries(entries) as Record<string, string | null>;
}
