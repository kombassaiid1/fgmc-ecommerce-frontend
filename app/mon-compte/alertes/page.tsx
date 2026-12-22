import type { Metadata } from "next";

import { AlertesClient } from "./alertes-client";

export const metadata: Metadata = {
  title: "Mes alertes",
  robots: { index: false, follow: false },
};

export default function MonCompteAlertesPage() {
  return <AlertesClient />;
}
