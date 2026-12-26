import { Link, useParams } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Empty, Crumbs } from "./components";
import type { Settings } from "./api";
export function EntryPage({ kind }: { kind: "bag" | "wishlist" }) {
  return (
    <div className="page-shell entry-page">
      <Crumbs
        items={[{ label: kind === "bag" ? "Shopping bag" : "Wishlist" }]}
      />
      <div className="page-heading">
        <h1>{kind === "bag" ? "Your shopping bag" : "Your wishlist"}</h1>
      </div>
      <Empty
        title={
          kind === "bag" ? "Shopping bag coming soon" : "Wishlist coming soon"
        }
        action={
          <Link className="primary-button" to="/shop">
            Continue exploring <ArrowRight size={17} />
          </Link>
        }
      >
        You can browse the collection while we prepare this feature.
      </Empty>
    </div>
  );
}
export function NotFound() {
  return (
    <div className="page-shell entry-page">
      <Empty
        title="Page not found"
        action={
          <Link className="primary-button" to="/">
            Back to home
          </Link>
        }
      >
        This page is unavailable.
      </Empty>
    </div>
  );
}
export function Information({ settings }: { settings: Settings }) {
  const { topic = "" } = useParams();
  const pages: Record<string, { title: string; text: string }> = {
    about: {
      title: "About the store",
      text: "Explore Indian clothing and discover the collections. The store's brand story will be added when confirmed.",
    },
    contact: {
      title: "Contact",
      text: settings.support
        ? `Support email: ${settings.support}`
        : "Contact details have not yet been provided.",
    },
    shipping: {
      title: "Shipping information",
      text:
        settings.shipping ||
        "Shipping locations, costs and delivery timelines have not yet been confirmed.",
    },
    returns: {
      title: "Returns & refunds",
      text:
        settings.returns ||
        "Return eligibility, timelines and refund conditions are awaiting the store owner's approved policy.",
    },
    privacy: {
      title: "Privacy policy",
      text: "The final privacy policy has not yet been supplied by the store owner.",
    },
    terms: {
      title: "Terms & conditions",
      text: "The final store terms and conditions have not yet been supplied by the store owner.",
    },
  };
  const p = pages[topic];
  if (!p) return <NotFound />;
  return (
    <div className="page-shell information-page">
      <Crumbs items={[{ label: p.title }]} />
      <h1>{p.title}</h1>
      <p>{p.text}</p>
      <Link className="text-link" to="/">
        Back to home <ArrowRight size={16} />
      </Link>
    </div>
  );
}
