"use client";

import { useRouter } from "next/navigation";
import { AppProvider } from "@shopify/polaris";
import fr from "@shopify/polaris/locales/fr.json";

import { RemoteAssistViewer } from "@/components/admin/remote-assist-viewer";

export function RemoteClient({ clientId }: { clientId: string }) {
  const router = useRouter();

  return (
    <AppProvider i18n={fr}>
      <RemoteAssistViewer
        clientId={clientId}
        onClose={() => {
          window.close();
          // A tab opened by hand cannot be closed by the page.
          router.push("/admin_ben/clients");
        }}
      />
    </AppProvider>
  );
}
