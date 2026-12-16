import type { Metadata } from "next";

import { VacationNotice } from "@/components/vacation-notice";

// Private or transactional page: it must never appear in search results.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <VacationNotice>{children}</VacationNotice>;
}
