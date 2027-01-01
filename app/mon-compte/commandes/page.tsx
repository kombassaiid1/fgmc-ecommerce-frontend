import type { Metadata } from "next";
import { Suspense } from "react";

import { CommandesClient } from "./commandes-client";

export const metadata: Metadata = {
  title: "Commandes",
  robots: { index: false, follow: false },
};

export default function MonCompteCommandesPage() {
  return (
    <Suspense>
      <CommandesClient />
    </Suspense>
  );
}
