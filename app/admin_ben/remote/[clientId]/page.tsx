import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { getAdminUserFromSession } from "@/lib/admin-auth";

import { RemoteClient } from "./remote-client";

export const metadata: Metadata = {
  title: "Assistance à distance",
  robots: { index: false, follow: false },
};

// Lives outside the (dashboard) route group on purpose: no sidebar, no top bar.
export default async function RemoteAssistPage({ params }: { params: Promise<{ clientId: string }> }) {
  const adminUser = await getAdminUserFromSession();

  if (!adminUser) {
    redirect("/admin_ben/login");
  }

  const { clientId } = await params;

  return <RemoteClient key={clientId} clientId={clientId} />;
}
