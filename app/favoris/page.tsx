import type { Metadata } from "next";

import { FavorisClient } from "./favoris-client";

export const metadata: Metadata = {
  title: "Mes favoris",
  robots: { index: false, follow: false },
};

export default function FavorisPage() {
  return <FavorisClient />;
}
