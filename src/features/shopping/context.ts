import { createContext, useContext } from "react";
import type { Change, ShoppingState } from "./api";
export type ShoppingContextValue = {
  state: ShoppingState;
  loading: boolean;
  busy: boolean;
  error: string;
  notice: string;
  mergeError: boolean;
  refresh: () => Promise<void>;
  change: (c: Change) => Promise<boolean>;
  dismissMerge: () => void;
};
export const ShoppingContext = createContext<ShoppingContextValue | null>(null);
export function useShopping() {
  const value = useContext(ShoppingContext);
  if (!value) throw Error("ShoppingProvider missing");
  return value;
}
