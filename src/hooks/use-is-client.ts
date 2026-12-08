"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** false during SSR/prerender, true in the browser. Hydration-safe. */
export function useIsClient() {
  return useSyncExternalStore(subscribe, () => true, () => false);
}
