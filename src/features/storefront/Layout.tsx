import { useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import {
  Menu,
  X,
  Search,
  UserRound,
  Heart,
  ShoppingBag,
  ArrowUpRight,
} from "lucide-react";
import type { Session } from "@supabase/supabase-js";
import { type Settings } from "./api";
import { useShopping } from "@/features/shopping/context";
const navLinks = [
  { to: "/", label: "Home" },
  { to: "/shop", label: "Shop" },
  { to: "/categories", label: "Categories" },
];
const footerLinks = [
  ["About", "about"],
  ["Contact", "contact"],
  ["Shipping information", "shipping"],
  ["Returns & refunds", "returns"],
  ["Privacy policy", "privacy"],
  ["Terms & conditions", "terms"],
];
export function Header({
  settings,
  session,
}: {
  settings: Settings;
  session: Session | null | undefined;
}) {
  const [mobile, setMobile] = useState(false);
  const shopping = useShopping();
  const count = shopping.state.cart.reduce((n, x) => n + x.quantity, 0);
  const saved = shopping.state.wishlist.length;
  const current = useLocation();
  const activeMenu = mobile;
  return (
    <header className="store-header">
      {settings.announcement && (
        <div className="announcement">{settings.announcement}</div>
      )}
      <div className="header-inner">
        <button
          className="icon-button mobile-toggle"
          aria-label={activeMenu ? "Close menu" : "Open menu"}
          aria-expanded={activeMenu}
          aria-controls="mobile-menu"
          type="button"
          onClick={() => setMobile(!activeMenu)}
        >
          {activeMenu ? <X /> : <Menu />}
        </button>
        <nav aria-label="Main navigation" className="desktop-nav">
          {navLinks.map((x) => (
            <NavLink key={x.to} to={x.to} end={x.to === "/"}>
              {x.label}
            </NavLink>
          ))}
        </nav>
        <Link
          className="wordmark"
          to="/"
          aria-label={`${settings.brand} home`}
          onClick={() => setMobile(false)}
        >
          {settings.brand}
        </Link>
        <div className="header-tools">
          <Link
            className="icon-link"
            aria-label="Search"
            to="/shop?focus=search"
            onClick={() => setMobile(false)}
          >
            <Search size={21} />
          </Link>
          <Link
            className="icon-link"
            aria-label="Account"
            to={session && !session.user.is_anonymous ? "/account" : "/login"}
          >
            <UserRound size={21} />
          </Link>
          <Link
            className="icon-link wishlist-nav"
            aria-label={
              saved ? "Wishlist, " + saved + " saved styles" : "Wishlist"
            }
            to="/wishlist"
          >
            <Heart size={21} />
            {saved > 0 && (
              <span className="shopping-count" aria-hidden>
                {saved}
              </span>
            )}
          </Link>
          <Link
            className="icon-link"
            aria-label={
              count ? "Shopping bag, " + count + " items" : "Shopping bag"
            }
            to="/bag"
          >
            <ShoppingBag size={21} />
            {count > 0 && (
              <span className="shopping-count" aria-hidden>
                {count}
              </span>
            )}
          </Link>
        </div>
      </div>
      {activeMenu && (
        <nav
          id="mobile-menu"
          className="mobile-nav"
          aria-label="Mobile navigation"
          key={current.pathname}
        >
          {navLinks.map((x) => (
            <NavLink
              key={x.to}
              to={x.to}
              end={x.to === "/"}
              onClick={() => setMobile(false)}
            >
              {x.label}
            </NavLink>
          ))}
          <Link to="/wishlist" onClick={() => setMobile(false)}>
            Wishlist
          </Link>
        </nav>
      )}
    </header>
  );
}
export function Footer({ settings }: { settings: Settings }) {
  return (
    <footer className="store-footer">
      <div className="footer-grid">
        <div>
          <Link to="/" className="footer-brand">
            {settings.brand}
          </Link>
          <p>Discover Indian fashion, at your own pace.</p>
        </div>
        <div>
          <h2>Explore</h2>
          <Link to="/shop">Shop all</Link>
          <Link to="/categories">Categories</Link>
          <Link to="/account">Your account</Link>
          <Link to="/orders">My orders</Link>
        </div>
        <div>
          <h2>Customer care</h2>
          {footerLinks.map(([name, key]) => (
            <Link key={key} to={`/information/${key}`}>
              {name}
            </Link>
          ))}
        </div>
        <div>
          <h2>Get in touch</h2>
          {settings.support &&
          /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(settings.support) ? (
            <a href={`mailto:${settings.support}`}>{settings.support}</a>
          ) : (
            <p>Contact details pending.</p>
          )}
          <p className="footer-social">Social links pending.</p>
          <Link to="/information/contact" className="footer-contact">
            Contact information <ArrowUpRight size={13} />
          </Link>
        </div>
      </div>
      <div className="footer-bottom">
        <span>
          © {new Date().getFullYear()} {settings.brand}
        </span>
        <span>India · INR ₹</span>
      </div>
    </footer>
  );
}
export function Layout({
  children,
  settings,
  session,
}: {
  children: ReactNode;
  settings: Settings;
  session: Session | null | undefined;
}) {
  const location = useLocation();
  const shopping = useShopping();
  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <Header key={location.pathname} settings={settings} session={session} />
      <main id="main-content">
        {shopping.error &&
          location.pathname !== "/bag" &&
          location.pathname !== "/wishlist" &&
          !location.pathname.startsWith("/products/") && (
            <div className="shopping-feedback" role="alert">
              {shopping.error}{" "}
              <button
                className="text-button"
                onClick={() => void shopping.refresh()}
              >
                Retry shopping state
              </button>
            </div>
          )}
        {shopping.mergeError &&
          location.pathname !== "/bag" &&
          location.pathname !== "/wishlist" && (
            <div className="shopping-feedback" role="alert">
              Your guest shopping state has not been merged.{" "}
              <Link to="/bag">Review and retry</Link>
            </div>
          )}
        {shopping.notice && (
          <div className="shopping-feedback" role="status">
            {shopping.notice} <Link to="/bag">View bag</Link>
          </div>
        )}
        {children}
      </main>
      <Footer settings={settings} />
    </>
  );
}
