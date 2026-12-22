"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bell, BellRing } from "lucide-react";
import { toast } from "sonner";

import { followProduct, getMyAlerts, unfollowProduct } from "@/lib/api/alerts";
import { getClientSession, subscribeToClientSession } from "@/lib/client-auth";

const tokenSnapshot = () => getClientSession()?.token ?? "";
const serverSnapshot = () => "";

/** "Suivre ce produit": its price drops and restocks then show in Mon compte, Mes alertes. */
export function FollowButton({ productId, variantId = "", disabled = false }: { productId: string; variantId?: string; disabled?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const token = useSyncExternalStore(subscribeToClientSession, tokenSnapshot, serverSnapshot);
  // Which product, options and customer the answer is about, so that an old answer is never shown for another.
  const [followed, setFollowed] = useState({ key: "", value: false });
  const [busy, setBusy] = useState(false);
  const key = `${token}:${productId}:${variantId}`;
  const following = followed.key === key && followed.value;

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    getMyAlerts(token).then(
      (result) => {
        if (!cancelled) setFollowed({ key: `${token}:${productId}:${variantId}`, value: result.data.some((alert) => alert.productId === productId && alert.variantId === variantId) });
      },
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [token, productId, variantId]);

  async function toggle() {
    if (!token) {
      router.push(`/login?returnTo=${encodeURIComponent(pathname)}`);
      return;
    }
    setBusy(true);
    try {
      const result = following ? await unfollowProduct(token, productId, variantId) : await followProduct(token, productId, variantId);
      setFollowed({ key, value: result.following });
      toast.success(result.following ? "Produit suivi" : "Produit retiré de vos alertes", {
        description: result.following ? "Retrouvez ses changements dans Mon compte, Mes alertes." : undefined,
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Impossible de mettre à jour vos alertes.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button type="button" className="pd-follow" aria-pressed={following} disabled={busy || disabled} onClick={() => void toggle()}>
      {following ? <BellRing className="size-4" aria-hidden="true" /> : <Bell className="size-4" aria-hidden="true" />}
      {following ? "Produit suivi" : "Suivre le prix et le stock"}
    </button>
  );
}
