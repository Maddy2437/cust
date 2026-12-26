import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { catalog, categories, type Settings } from "./api";
import { Empty, LoadError, ProductShelf } from "./components";
import { useResource } from "./resource";

export function CategoryGrid() {
  const state = useResource("categories", categories);
  return state.loading ? (
    <div
      className="category-grid"
      role="status"
      aria-label="Loading categories"
    >
      {Array.from({ length: 3 }, (_, i) => (
        <div key={i} className="skeleton category-tile" />
      ))}
    </div>
  ) : state.error ? (
    <LoadError text={state.error} retry={state.retry} />
  ) : state.data?.length ? (
    <div className="category-grid">
      {state.data.map((cat) => (
        <Link
          to={`/shop?category=${encodeURIComponent(cat.slug)}`}
          className="category-tile"
          key={cat.id}
        >
          <span>{cat.name}</span>
          <ArrowUpRight size={21} strokeWidth={1.5} />
        </Link>
      ))}
    </div>
  ) : (
    <Empty title="Collections coming soon">
      Categories will appear once the store catalogue is published.
    </Empty>
  );
}
export function CategoriesPage() {
  return (
    <div className="page-shell">
      <div className="page-heading">
        <h1>Shop by category</h1>
        <p>Explore the available collections.</p>
      </div>
      <CategoryGrid />
    </div>
  );
}
export function Home({ settings }: { settings: Settings }) {
  const featured = useResource("featured", () =>
    catalog({ p_featured: true, p_limit: 4 }),
  );
  const arrivals = useResource("arrivals", () =>
    catalog({ p_sort: "newest", p_limit: 4 }),
  );
  return (
    <>
      <section className="hero">
        <div className="hero-content">
          <h1>
            Everyday elegance.
            <br />
            <em>Indian at heart.</em>
          </h1>
          <p>
            Discover Indian silhouettes and clothing that fit the way you live,
            from timeless traditions to everyday essentials.
          </p>
          <Link to="/shop" className="primary-button">
            Shop now <ArrowRight size={18} />
          </Link>
        </div>
        <picture className="hero-photo">
          <source
            media="(max-width: 650px)"
            srcSet="/images/editorial-mobile.webp"
          />
          <img
            src="/images/editorial.webp"
            alt="Editorial still life of draped Indian-inspired textiles in a sunlit alcove"
            width="1500"
            height="1000"
            fetchPriority="high"
          />
        </picture>
      </section>
      <div className="page-shell home-content">
        <section className="store-section">
          <div className="section-heading">
            <div>
              <h2>Explore the collections</h2>
            </div>
            <Link className="text-link" to="/categories">
              All categories <ArrowRight size={16} />
            </Link>
          </div>
          <CategoryGrid />
        </section>
        <ProductShelf title="Featured styles" state={featured} link="/shop" />
        <section className="editorial-banner">
          <div className="banner-content">
            <h2>{settings.promotionTitle || "Find your next favourite."}</h2>
            <p>
              {settings.promotionCopy ||
                "Explore the collections and discover a style that feels like you."}
            </p>
            <Link to="/shop" className="outline-button">
              Explore the shop <ArrowRight size={17} />
            </Link>
          </div>
          <div
            className="banner-photo"
            role="img"
            aria-label="Editorial textile detail"
          />
        </section>
        <ProductShelf
          title="New arrivals"
          state={arrivals}
          link="/shop?sort=newest"
        />
      </div>
    </>
  );
}
