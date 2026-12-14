import { ROUTE_START_EVENT } from "@/components/top-loader/route-events";

export function onRouterTransitionStart(url: string) {
  // Deferred: the router may call this while React is rendering, when no state may change.
  setTimeout(() => window.dispatchEvent(new CustomEvent(ROUTE_START_EVENT, { detail: url })), 0);
}
