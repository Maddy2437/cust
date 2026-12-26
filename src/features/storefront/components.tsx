import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ImageOff, PackageOpen } from "lucide-react";
import type { CatalogCard } from "./api";
import { imageUrls, invalidateImage } from "./api";
import { currency } from "./filters";
import { WishlistButton } from "@/features/shopping/WishlistButton";
import { useResource, type Resource } from "./resource";

export function Empty({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <PackageOpen size={30} strokeWidth={1.2} aria-hidden />
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}
export function LoadError({
  retry,
  text,
}: {
  retry: () => void;
  text: string;
}) {
  return (
    <div className="load-error" role="alert">
      <p>{text}</p>
      <button type="button" className="text-button" onClick={retry}>
        Try again <ArrowRight size={15} />
      </button>
    </div>
  );
}
export function ProductSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="product-grid" role="status" aria-label="Loading products">
      {Array.from({ length: count }, (_, i) => (
        <div className="skeleton-card" key={i}>
          <div className="skeleton image-ratio" />
          <div className="skeleton line" />
          <div className="skeleton line short" />
        </div>
      ))}
    </div>
  );
}
export function useImages(paths: readonly string[]) {
  const key = JSON.stringify([...new Set(paths.filter(Boolean))].sort());
  const state = useResource(key, () => imageUrls(JSON.parse(key)));
  return {
    ...state,
    refresh: (path: string) => {
      invalidateImage(path);
      state.retry();
    },
  };
}
export function SecureImage({
  path,
  alt,
  url,
  refresh,
  eager = false,
  loading = false,
}: {
  path?: string | null;
  alt: string;
  url?: string | null;
  refresh: (path: string) => void;
  eager?: boolean;
  loading?: boolean;
}) {
  // Each distinct signed URL may be attempted once. Retry manually after a
  // missing/expired URL; no automatic retry loop on permanently missing files.
  const [broken, setBroken] = useState<string | null>(null);
  if (url && broken !== url)
    return (
      <img
        src={url}
        alt={alt}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        onError={() => setBroken(url)}
      />
    );
  if (loading)
    return <div className="skeleton image-fill" aria-label="Loading image" />;
  return (
    <div className="image-placeholder">
      <ImageOff size={25} strokeWidth={1.2} aria-hidden />
      <span>Image unavailable</span>
      {path && (
        <button
          type="button"
          className="text-button image-retry"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setBroken(null);
            refresh(path);
          }}
        >
          Retry image
        </button>
      )}
    </div>
  );
}
export function Price({
  effective,
  regular,
  from = false,
}: {
  effective: number;
  regular: number;
  from?: boolean;
}) {
  return (
    <div className="price-line">
      {from && <span className="muted">From </span>}
      <strong>{currency(effective)}</strong>
      {regular > effective && (
        <del aria-label={`Regular price ${currency(regular)}`}>
          {currency(regular)}
        </del>
      )}
    </div>
  );
}
export function ProductGrid({ items }: { items: CatalogCard[] }) {
  const photos = useImages(items.map((p) => p.image_path ?? ""));
  return (
    <div className="product-grid">
      {items.map((p) => (
        <div className="product-card" key={p.product_id}>
          <div className="product-photo image-ratio">
            <SecureImage
              path={p.image_path}
              alt={p.image_alt ?? p.name}
              url={p.image_path ? photos.data?.[p.image_path] : null}
              loading={photos.loading}
              refresh={photos.refresh}
            />
            <Link
              className="photo-link"
              aria-label={`View ${p.name}`}
              to={`/products/${p.slug}`}
            />
            <WishlistButton productId={p.product_id} compact />
          </div>
          <div className="product-card-copy">
            <small>{p.category_name}</small>
            <Link className="product-name" to={`/products/${p.slug}`}>
              {p.name}
            </Link>
            <Price
              effective={p.effective_price_paise}
              regular={p.regular_price_paise}
              from={p.price_varies}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
export function ProductShelf({
  title,
  subtitle,
  state,
  link,
}: {
  title: string;
  subtitle?: string;
  state: Resource<CatalogCard[]>;
  link?: string;
}) {
  return (
    <section className="store-section">
      <div className="section-heading">
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {link && (
          <Link className="text-link" to={link}>
            View all <ArrowRight size={16} />
          </Link>
        )}
      </div>
      {state.loading ? (
        <ProductSkeleton />
      ) : state.error ? (
        <LoadError retry={state.retry} text={state.error} />
      ) : state.data?.length ? (
        <ProductGrid items={state.data} />
      ) : (
        <Empty title="Nothing to display yet">
          Published styles will appear here when they are available.
        </Empty>
      )}
    </section>
  );
}
export function Crumbs({ items }: { items: { label: string; to?: string }[] }) {
  return (
    <nav className="breadcrumbs" aria-label="Breadcrumb">
      <Link to="/">Home</Link>
      {items.map((item, i) => (
        <span key={i}>
          <span aria-hidden>/</span>
          {item.to ? (
            <Link to={item.to}>{item.label}</Link>
          ) : (
            <span aria-current="page">{item.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
