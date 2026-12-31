import Link from "next/link";
import { ArrowRight, Check, ShoppingBag } from "lucide-react";
import { toast } from "sonner";

import { getImageUrl } from "@/lib/api";

/**
 * The shop's « added to cart » notification: the product's photo with a check on it, what was added, and the way
 * to the cart. Adding again replaces it, so notifications never pile up over the products.
 */
export function cartToast({ detail, image, title = "Ajouté au panier" }: { detail: string; image?: string | null; title?: string }) {
  const id = "cart-added";
  const photo = image?.trim() ? getImageUrl(image) : null;

  toast.success(title, {
    id,
    icon: (
      <span className="relative block">
        <span className="grid size-14 place-items-center overflow-hidden rounded-xl bg-[#f2f5fa] text-[#153675]">
          {photo ? (
            // Already on screen a moment ago, so the plain file comes from the browser's cache.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photo} alt="" className="size-full object-contain" />
          ) : (
            <ShoppingBag className="size-5" aria-hidden="true" />
          )}
        </span>
        <span className="absolute -right-1.5 -bottom-1.5 grid size-5 place-items-center rounded-full bg-[#153675] text-[#ffd23f] ring-2 ring-white">
          <Check className="size-3" strokeWidth={4} aria-hidden="true" />
        </span>
      </span>
    ),
    description: (
      <>
        <span className="line-clamp-2 block">{detail}</span>
        <Link
          href="/cart"
          onClick={() => toast.dismiss(id)}
          className="mt-2 inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full bg-[#153675] px-3.5 text-xs font-semibold !text-white no-underline transition-colors hover:bg-[#d6202e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#153675]"
        >
          Voir le panier
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      </>
    ),
  });
}
