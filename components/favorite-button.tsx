"use client";

import { Heart } from "lucide-react";

import { useFavorite } from "@/hooks/use-favorites";
import { cn } from "@/lib/utils";

/** The heart of a product: a round button over its image. */
export function FavoriteButton({
  productId,
  productTitle,
  className,
  disabled = false,
}: {
  productId: string;
  productTitle: string;
  className?: string;
  disabled?: boolean;
}) {
  const { isFavorite, toggle } = useFavorite(productId);

  return (
    <button
      type="button"
      className={cn(
        "grid size-11 cursor-pointer place-items-center rounded-full border border-[#d5deee] bg-white text-[#153675] shadow-sm transition-colors duration-200 hover:bg-[#eef2f9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#153675]",
        className,
      )}
      aria-pressed={isFavorite}
      aria-label={`Favori : ${productTitle}`}
      title={isFavorite ? "Retirer des favoris" : "Ajouter aux favoris"}
      disabled={disabled}
      onClick={toggle}>
      <Heart className={cn("size-5", isFavorite && "fill-[#d6202e] text-[#d6202e]")} aria-hidden="true" />
    </button>
  );
}
