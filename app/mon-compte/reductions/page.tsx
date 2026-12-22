import type { Metadata } from "next";

import { ReductionsClient } from "./reductions-client";

export const metadata: Metadata = {
  title: "Bons de réduction",
  robots: { index: false, follow: false },
};

export default function MonCompteReductionsPage() {
  return <ReductionsClient />;
}
