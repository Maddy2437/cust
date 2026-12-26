import { useCallback, useEffect, useState } from "react";
export type Resource<T> = {
  data: T | null;
  loading: boolean;
  error: string;
  retry: () => void;
};
export function useResource<T>(
  key: string,
  load: () => Promise<T>,
): Resource<T> {
  const [revision, bump] = useState(0);
  const [state, set] = useState<{
    key: string;
    data: T | null;
    loading: boolean;
    error: string;
  }>({ key: "", data: null, loading: true, error: "" });
  useEffect(() => {
    let active = true;
    Promise.resolve().then(async () => {
      if (!active) return;
      set({ key, data: null, loading: true, error: "" });
      try {
        const data = await load();
        if (active) set({ key, data, loading: false, error: "" });
      } catch {
        if (active)
          set({
            key,
            data: null,
            loading: false,
            error: "We couldn't load this part of the store. Please try again.",
          });
      }
    });
    return () => {
      active = false;
    };
    // The key defines the request identity; load captures only that key's inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, revision]);
  return {
    ...(state.key === key ? state : { data: null, loading: true, error: "" }),
    retry: useCallback(() => bump((x) => x + 1), []),
  };
}
