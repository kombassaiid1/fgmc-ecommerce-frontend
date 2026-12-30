import { dehydrate, QueryClient } from "@tanstack/react-query";

import { getBackendBaseUrl } from "@/lib/backend-url";
import { normalizeHeaderConfig, type HeaderConfig } from "@/lib/header-config";

/** Fetches the header settings on the server, so that the header and its logo are in the page as it arrives. */
export async function prefetchHeaderSettings() {
  const queryClient = new QueryClient();
  await queryClient.prefetchQuery({
    queryKey: ["storefront-header-settings"],
    queryFn: async () => {
      // Kept for a minute; a slow backend does not hold the page, the browser then asks itself.
      const response = await fetch(`${getBackendBaseUrl()}/header`, { next: { revalidate: 60 }, signal: AbortSignal.timeout(3000) });
      if (!response.ok) throw new Error(`Header: ${response.status}`);
      return normalizeHeaderConfig((await response.json()) as Partial<HeaderConfig>);
    },
  });
  return dehydrate(queryClient);
}
