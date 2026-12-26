import { Heart } from "lucide-react";
import { useShopping } from "./context";
export function WishlistButton({
  productId,
  compact = false,
}: {
  productId: string;
  compact?: boolean;
}) {
  const shop = useShopping();
  const saved = shop.state.wishlist.some((x) => x.productId === productId);
  return (
    <button
      type="button"
      className={
        compact
          ? "card-heart " + (saved ? "saved" : "")
          : "outline-button " + (saved ? "saved" : "")
      }
      aria-label={saved ? "Remove from wishlist" : "Save to wishlist"}
      aria-pressed={saved}
      title={saved ? "Remove from wishlist" : "Save to wishlist"}
      disabled={shop.loading || shop.busy || Boolean(shop.error)}
      onClick={() =>
        void shop.change({
          action: saved ? "wish_remove" : "wish_add",
          productId,
        })
      }
    >
      <Heart size={compact ? 18 : 19} fill={saved ? "currentColor" : "none"} />
      {!compact && (saved ? "Saved" : "Wishlist")}
    </button>
  );
}
