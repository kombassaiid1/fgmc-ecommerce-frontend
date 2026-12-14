/** Sent by instrumentation-client when the router starts moving, heard by the top loader. */
export const ROUTE_START_EVENT = "fgmc:route-start";

/** The page a URL stands for: without the /fr prefix and the #anchor, so that two spellings of the same page compare equal. */
export function routeKey(pathname: string, search: string): string {
  const path = pathname.replace(/^\/fr(?=\/|$)/, "") || "/";
  const query = new URLSearchParams(search).toString();
  return query ? `${path}?${query}` : path;
}
