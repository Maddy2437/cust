import { useState } from "react";
import {
  Link,
  useParams,
  useSearchParams,
  useNavigate,
} from "react-router-dom";
import { ShoppingBag, Minus, Plus, ArrowRight } from "lucide-react";
import {
  catalog,
  productDetail,
  type ProductDetail,
  type Settings,
  type Variant,
} from "./api";
import { effectivePrice } from "./filters";
import { useResource } from "./resource";
import { useShopping } from "@/features/shopping/context";
import { WishlistButton } from "@/features/shopping/WishlistButton";
import {
  Crumbs,
  Empty,
  LoadError,
  Price,
  ProductShelf,
  SecureImage,
  useImages,
} from "./components";
function Gallery({
  images,
  name,
}: {
  images: ProductDetail["images"];
  name: string;
}) {
  const [selected, setSelected] = useState(0);
  const photos = useImages(images.map((x) => x.object_path));
  const current = images[selected] ?? images[0];
  return (
    <div className="gallery">
      <div className="gallery-main image-ratio">
        <SecureImage
          key={current?.object_path ?? "none"}
          path={current?.object_path}
          alt={current?.alt_text ?? name}
          url={current ? photos.data?.[current.object_path] : null}
          loading={photos.loading}
          refresh={photos.refresh}
          eager
        />
      </div>
      {images.length > 1 && (
        <div className="gallery-thumbnails" aria-label="Product images">
          {images.map((img, index) => (
            <button
              type="button"
              key={img.object_path}
              className={index === selected ? "active" : ""}
              aria-label={`View image ${index + 1}: ${img.alt_text}`}
              aria-pressed={index === selected}
              onClick={() => setSelected(index)}
            >
              {photos.data?.[img.object_path] ? (
                <img
                  src={photos.data[img.object_path]!}
                  alt=""
                  loading="lazy"
                  onError={(e) => {
                    e.currentTarget.hidden = true;
                  }}
                />
              ) : (
                <span>{index + 1}</span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
function Selector({
  variants,
  productId,
}: {
  variants: Variant[];
  productId: string;
}) {
  const shopping = useShopping();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const move =
    search.get("from") === "wishlist" &&
    shopping.state.wishlist.some((x) => x.productId === productId);
  const available = variants.filter((v) => v.quantity_limit > 0);
  const [selected, setSelected] = useState<string>(
    available[0]?.variant_id ?? variants[0]?.variant_id ?? "",
  );
  const [quantity, setQuantity] = useState(1);
  const v =
    variants.find((v) => v.variant_id === selected) ??
    available[0] ??
    variants[0];
  const sizes = [...new Set(variants.map((v) => v.size))];
  const colors = [...new Set(variants.map((v) => v.color))];
  const cap = v?.quantity_limit ?? 0;
  const qty = cap > 0 ? Math.min(quantity, cap) : 0;
  function pick(next: Variant | undefined) {
    if (next && next.quantity_limit > 0) {
      setSelected(next.variant_id);
      setQuantity(1);
    }
  }
  return (
    <div className="variant-selector">
      {v ? (
        <>
          <Price effective={effectivePrice(v)} regular={v.price_paise} />
          {effectivePrice(v) < v.price_paise && (
            <p className="sale-info">
              {Math.floor((1 - effectivePrice(v) / v.price_paise) * 100)}% below
              regular price
            </p>
          )}
        </>
      ) : (
        <p>Pricing unavailable.</p>
      )}
      <div className={`availability ${cap > 0 ? "in-stock" : "sold-out"}`}>
        <span />
        {cap > 0 ? "In stock" : "Sold out"}
      </div>
      <fieldset>
        <legend>Size{v ? `: ${v.size}` : ""}</legend>
        <div className="variant-options">
          {sizes.map((size) => (
            <button
              key={size}
              type="button"
              aria-pressed={v?.size === size}
              disabled={!available.some((x) => x.size === size)}
              onClick={() =>
                pick(
                  available.find(
                    (x) => x.size === size && x.color === v?.color,
                  ) ?? available.find((x) => x.size === size),
                )
              }
            >
              {size}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Colour{v ? `: ${v.color}` : ""}</legend>
        <div className="variant-options">
          {colors.map((color) => (
            <button
              key={color}
              type="button"
              aria-pressed={v?.color === color}
              disabled={
                !available.some((x) => x.size === v?.size && x.color === color)
              }
              onClick={() =>
                pick(
                  available.find(
                    (x) => x.size === v?.size && x.color === color,
                  ),
                )
              }
            >
              {color}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="quantity-area">
        <span id="quantity-label">Quantity</span>
        <div
          className="quantity-stepper"
          role="group"
          aria-labelledby="quantity-label"
        >
          <button
            type="button"
            aria-label="Decrease quantity"
            disabled={qty <= 1}
            onClick={() => setQuantity((q) => q - 1)}
          >
            <Minus size={17} />
          </button>
          <output aria-live="polite">{qty}</output>
          <button
            type="button"
            aria-label="Increase quantity"
            disabled={qty >= cap}
            onClick={() => setQuantity((q) => q + 1)}
          >
            <Plus size={17} />
          </button>
        </div>
      </div>
      <div className="product-actions">
        <button
          className="primary-button"
          type="button"
          disabled={
            !cap || shopping.loading || shopping.busy || Boolean(shopping.error)
          }
          onClick={async () => {
            if (
              v &&
              (await shopping.change({
                action: move ? "wish_move" : "add",
                productId,
                variantId: v.variant_id,
                quantity: qty,
              })) &&
              move
            )
              navigate("/bag");
          }}
        >
          <ShoppingBag size={19} />{" "}
          {shopping.busy ? "Updating…" : move ? "Move to bag" : "Add to bag"}
        </button>
        <WishlistButton productId={productId} />
      </div>
      {shopping.error && (
        <LoadError
          text={shopping.error}
          retry={() => void shopping.refresh()}
        />
      )}
      {move && (
        <p className="entry-notice">
          Select a size and colour. This style will be removed from your
          wishlist only after it is added to the bag.
        </p>
      )}
      {v && <small className="sku">SKU: {v.sku}</small>}
    </div>
  );
}
function Related({ category, slug }: { category: string; slug: string }) {
  const state = useResource(category + ":" + slug, () =>
    catalog({ p_category: category, p_exclude_slug: slug, p_limit: 4 }),
  );
  if (!state.loading && !state.error && !state.data?.length) return null;
  return (
    <ProductShelf
      title="You may also like"
      state={state}
      link={`/shop?category=${encodeURIComponent(category)}`}
    />
  );
}
function Details({
  data,
  settings,
}: {
  data: ProductDetail;
  settings: Settings;
}) {
  const { product: p, images, variants } = data;
  return (
    <>
      <Crumbs
        items={[
          { label: "Shop", to: "/shop" },
          {
            label: p.categories.name,
            to: `/shop?category=${encodeURIComponent(p.categories.slug)}`,
          },
          { label: p.name },
        ]}
      />
      <div className="product-detail">
        <Gallery key={p.id} images={images} name={p.name} />
        <section className="product-info">
          <Link
            className="category-link"
            to={`/shop?category=${encodeURIComponent(p.categories.slug)}`}
          >
            {p.categories.name}
          </Link>
          <h1>{p.name}</h1>
          <Selector
            key={p.id + JSON.stringify(variants)}
            variants={variants}
            productId={p.id}
          />
          <div className="product-description">
            <h2>Product details</h2>
            <p>{p.description}</p>
          </div>
          <details>
            <summary>Shipping information</summary>
            <p>
              {settings.shipping ||
                "Shipping details will be confirmed when the store is ready."}
            </p>
            <Link to="/information/shipping">
              More information <ArrowRight size={14} />
            </Link>
          </details>
          <details>
            <summary>Returns & refunds</summary>
            <p>
              {settings.returns ||
                "The store's return and refund policy is awaiting confirmation."}
            </p>
            <Link to="/information/returns">
              More information <ArrowRight size={14} />
            </Link>
          </details>
        </section>
      </div>
      <Related category={p.categories.slug} slug={p.slug} />
    </>
  );
}
export function ProductPage({ settings }: { settings: Settings }) {
  const { slug = "" } = useParams();
  const state = useResource(slug, () => productDetail(slug));
  return (
    <div className="page-shell product-page">
      {state.loading ? (
        <div role="status" className="detail-loading">
          <div className="skeleton image-ratio" />
          <div>
            <div className="skeleton line" />
            <div className="skeleton line short" />
          </div>
        </div>
      ) : state.error ? (
        <LoadError retry={state.retry} text={state.error} />
      ) : state.data ? (
        <Details data={state.data} settings={settings} />
      ) : (
        <Empty
          title="Product not found"
          action={
            <Link className="primary-button" to="/shop">
              Explore the shop <ArrowRight size={17} />
            </Link>
          }
        >
          This style may no longer be available or the link may be incorrect.
        </Empty>
      )}
    </div>
  );
}
