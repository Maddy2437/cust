import { useState, useEffect, useRef, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  SlidersHorizontal,
  Search,
  X,
} from "lucide-react";
import { browse, categories, options } from "./api";
import {
  readFilters,
  filterParams,
  validateFilters,
  type Filters,
} from "./filters";
import { useResource } from "./resource";
import {
  Crumbs,
  Empty,
  LoadError,
  ProductGrid,
  ProductSkeleton,
} from "./components";
const sortOptions = [
  ["newest", "Newest"],
  ["price_asc", "Price: low to high"],
  ["price_desc", "Price: high to low"],
];
function FilterForm({
  filters,
  apply,
  focusSearch,
}: {
  filters: Filters;
  apply: (filters: Filters) => void;
  focusSearch: boolean;
}) {
  const cats = useResource("categories", categories);
  const [category, setCategory] = useState(filters.category);
  const opts = useResource(category, () => options(category));
  const [error, setError] = useState("");
  const [mobile, setMobile] = useState(
    () => window.matchMedia("(max-width: 650px)").matches,
  );
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 650px)");
    const update = () => setMobile(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (mobile && focusSearch && dialog.current && !dialog.current.open)
      dialog.current.showModal();
  }, [mobile, focusSearch]);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const next = readFilters(
      new URLSearchParams(
        [...f.entries()].map(([key, val]) => [key, String(val)]),
      ),
    );
    next.page = 1;
    try {
      validateFilters(next);
      setError("");
      apply(next);
      dialog.current?.close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Invalid filters.");
    }
  }
  const addSelected = (arr: string[], selected: string) =>
    selected && !arr.includes(selected) ? [selected, ...arr] : arr;
  const form = (
    <form className="filter-form" onSubmit={submit}>
      <div className="filter-heading">
        <h2>Filters</h2>
        <Link to="/shop" onClick={() => dialog.current?.close()}>
          Clear all
        </Link>
        {mobile && (
          <button
            className="icon-button"
            type="button"
            aria-label="Close filters"
            onClick={() => dialog.current?.close()}
          >
            <X size={21} />
          </button>
        )}
      </div>
      <label htmlFor="search">Search products</label>
      <div className="search-input">
        <Search size={17} />
        <input
          autoFocus={focusSearch}
          id="search"
          name="q"
          defaultValue={filters.q}
          maxLength={160}
          placeholder="Search styles…"
        />
      </div>
      <fieldset>
        <legend>Category</legend>
        <select
          name="category"
          aria-label="Category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">All categories</option>
          {filters.category &&
            !cats.data?.some((c) => c.slug === filters.category) && (
              <option value={filters.category}>{filters.category}</option>
            )}
          {cats.data?.map((c) => (
            <option key={c.id} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
        {cats.error && (
          <small role="status">
            Category options unavailable.{" "}
            <button type="button" className="text-button" onClick={cats.retry}>
              Retry
            </button>
          </small>
        )}
      </fieldset>
      <fieldset>
        <legend>Price (₹)</legend>
        <div className="price-inputs">
          <label>
            Min
            <input
              name="min"
              inputMode="decimal"
              placeholder="0"
              defaultValue={filters.min}
            />
          </label>
          <label>
            Max
            <input
              name="max"
              inputMode="decimal"
              placeholder="Any"
              defaultValue={filters.max}
            />
          </label>
        </div>
      </fieldset>
      <fieldset>
        <legend>Size</legend>
        <select name="size" aria-label="Size" defaultValue={filters.size}>
          <option value="">All sizes</option>
          {addSelected(opts.data?.sizes ?? [], filters.size).map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </fieldset>
      <fieldset>
        <legend>Colour</legend>
        <select name="color" aria-label="Colour" defaultValue={filters.color}>
          <option value="">All colours</option>
          {addSelected(opts.data?.colors ?? [], filters.color).map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        {opts.error && (
          <small role="status">
            Variant options unavailable.{" "}
            <button type="button" className="text-button" onClick={opts.retry}>
              Retry
            </button>
          </small>
        )}
      </fieldset>
      <label>
        Sort by
        <select name="sort" defaultValue={filters.sort}>
          {sortOptions.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      <button className="primary-button" type="submit">
        Apply filters <ArrowRight size={16} />
      </button>
    </form>
  );
  return (
    <aside className="filters-aside">
      {mobile ? (
        <>
          <button
            className="filter-toggle outline-button"
            type="button"
            aria-haspopup="dialog"
            onClick={() => dialog.current?.showModal()}
          >
            <SlidersHorizontal size={18} /> Filters & search
          </button>
          <dialog
            ref={dialog}
            className="filter-drawer"
            aria-label="Filters and search"
          >
            {form}
          </dialog>
        </>
      ) : (
        form
      )}
    </aside>
  );
}
export function Shop() {
  const [params, setParams] = useSearchParams();
  const filters = readFilters(params);
  const key = JSON.stringify(filters);
  const focus = params.get("focus") === "search";
  const state = useResource(key, () => browse(filters));
  let invalid = "";
  try {
    validateFilters(filters);
  } catch (e) {
    invalid = e instanceof Error ? e.message : "Invalid filters.";
  }
  const go = (page: number) => {
    setParams(filterParams({ ...filters, page }));
    document
      .getElementById("shop-results")
      ?.scrollIntoView({ block: "start", behavior: "instant" });
  };
  const active =
    filters.q ||
    filters.category ||
    filters.min ||
    filters.max ||
    filters.size ||
    filters.color;
  return (
    <div className="page-shell shop-page">
      <Crumbs items={[{ label: "Shop" }]} />
      <div className="page-heading shop-heading">
        <h1>Shop the collection</h1>
        <p>Find your style by category, size, colour and price.</p>
      </div>
      <div className="shop-layout">
        <FilterForm
          key={key + String(focus)}
          filters={filters}
          apply={(f) => setParams(filterParams(f))}
          focusSearch={focus}
        />
        <section
          id="shop-results"
          className="shop-results"
          aria-label="Product results"
        >
          <div className="results-toolbar">
            <span role="status">
              {state.loading
                ? "Finding styles…"
                : state.data
                  ? `${state.data.items.length} style${state.data.items.length === 1 ? "" : "s"} on this page`
                  : "Product results"}
            </span>
            <label>
              Sort by{" "}
              <select
                aria-label="Sort products"
                value={filters.sort}
                onChange={(e) =>
                  setParams(
                    filterParams({
                      ...filters,
                      sort: e.target.value as Filters["sort"],
                      page: 1,
                    }),
                  )
                }
              >
                {sortOptions.map(([v, label]) => (
                  <option key={v} value={v}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {invalid ? (
            <div className="load-error" role="alert">
              {invalid} <Link to="/shop">Reset filters</Link>
            </div>
          ) : state.loading ? (
            <ProductSkeleton count={6} />
          ) : state.error ? (
            <LoadError text={state.error} retry={state.retry} />
          ) : state.data?.items.length ? (
            <ProductGrid items={state.data.items} />
          ) : (
            <Empty
              title={
                active ? "No matching styles" : "The collection is coming soon"
              }
              action={
                active ? (
                  <Link className="outline-button" to="/shop">
                    Clear filters
                  </Link>
                ) : (
                  <Link className="outline-button" to="/">
                    Back to home
                  </Link>
                )
              }
            >
              {active
                ? "Try different filters or a broader search."
                : "Published styles with available stock will appear here."}
            </Empty>
          )}
          <div className="pagination">
            <button
              className="outline-button"
              disabled={filters.page === 1 || state.loading}
              onClick={() => go(filters.page - 1)}
            >
              <ArrowLeft size={16} /> Previous
            </button>
            <span>Page {filters.page}</span>
            <button
              className="outline-button"
              disabled={
                !state.data?.hasNext || state.loading || filters.page >= 8334
              }
              onClick={() => go(filters.page + 1)}
            >
              Next <ArrowRight size={16} />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
