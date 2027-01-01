/* eslint-disable @next/next/no-img-element */
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  PiCaretDownBold,
  PiCaretRightBold,
  PiClockDuotone,
  PiEnvelopeSimpleDuotone,
  PiHeadsetDuotone,
  PiHouseDuotone,
  PiLinkDuotone,
  PiPhoneDuotone,
  PiSignOutDuotone,
  PiNeedleDuotone,
  PiSquaresFourDuotone,
  PiUserCircleDuotone,
  PiXBold,
} from "react-icons/pi";

import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { getImageUrl } from "@/lib/api";
import type { Category } from "@/lib/api/categories";
import { clearClientSession, type ClientSession } from "@/lib/client-auth";
import type { HeaderConfig } from "@/lib/header-config";
import { cn } from "@/lib/utils";

export type MobileMenuCategory = Category & { children: MobileMenuCategory[] };

const FOCUS = "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#2456b1]";

export function telHref(phone: string | null | undefined): string {
  if (!phone?.trim()) return "tel:";
  const digits = phone.replace(/\s/g, "").replace(/[^\d+]/g, "");
  return `tel:${digits.startsWith("+") ? digits : `+216${digits}`}`;
}

export function getClientDisplayName(session: ClientSession | null) {
  const user = session?.user;
  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim();

  return fullName || user?.username || user?.email || "Profil";
}

function formatOpeningHours(config: HeaderConfig): string {
  const days = config.openingDays.trim();
  const timeRange = [config.openingTime.trim(), config.closingTime.trim()].filter(Boolean).join("-");

  if (days && timeRange) return `${days} : ${timeRange}`;
  return days || timeRange;
}

function linkIcon(url: string) {
  if (url === "/") return PiHouseDuotone;
  if (url.startsWith("/categorie")) return PiSquaresFourDuotone;
  if (url.startsWith("/contact")) return PiEnvelopeSimpleDuotone;
  if (url.startsWith("/mon-compte")) return PiUserCircleDuotone;
  return PiLinkDuotone;
}

export function MobileMenu({
  isOpen,
  onClose,
  categories,
  session,
  config,
  logoSrc,
}: {
  isOpen: boolean;
  onClose: () => void;
  categories: MobileMenuCategory[];
  session: ClientSession | null;
  config: HeaderConfig;
  logoSrc: string;
}) {
  // The storefront lives under /fr: compare the path without that prefix.
  const pathname = usePathname().replace(/^\/fr(?=\/|$)/, "") || "/";
  const menu = config.mobileMenu;
  const hours = formatOpeningHours(config);

  // The button that opens the menu is hidden on wide screens, so the menu closes with it.
  useEffect(() => {
    if (!isOpen) return;
    const wide = window.matchMedia("(min-width: 1024px)");
    const closeWhenWide = () => {
      if (wide.matches) onClose();
    };
    wide.addEventListener("change", closeWhenWide);
    return () => wide.removeEventListener("change", closeWhenWide);
  }, [isOpen, onClose]);

  return (
    <Sheet open={isOpen} onOpenChange={(open) => (open ? undefined : onClose())}>
      <SheetContent
        side="right"
        showCloseButton={false}
        className="w-[min(22rem,90vw)] gap-0 bg-white p-0 text-[#142c5b] data-[state=open]:duration-300 data-[state=closed]:duration-200 motion-reduce:animate-none sm:max-w-none">
        <SheetDescription className="sr-only">Navigation, catégories et contact</SheetDescription>

        <div className="flex shrink-0 items-center justify-between gap-3 border-b-2 border-dashed border-[#d3202b]/30 py-2.5 pr-3 pl-5">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <Link href="/" onClick={onClose} className={cn("rounded-md", FOCUS)}>
            <img src={logoSrc} alt={config.logoAlt || "Accueil"} className="h-auto max-h-11 w-32 object-contain object-left" />
          </Link>
          <SheetClose
            aria-label="Fermer le menu"
            className={cn("grid size-11 shrink-0 cursor-pointer place-items-center rounded-full bg-[#153675]/5 text-[#153675] transition-colors hover:bg-[#153675]/10 active:bg-[#153675]/15", FOCUS)}>
            <PiXBold className="size-5" aria-hidden="true" />
          </SheetClose>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {config.showAccount ? <Account session={session} onClose={onClose} /> : null}

          <nav aria-label="Menu principal">
            <ul className="space-y-0.5">
              {config.mobileLinks.map((link) => {
                const href = link.url || "/";
                const Icon = linkIcon(href);
                const active = pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));
                return (
                  <li key={`${link.label}-${link.url}`}>
                    <Link
                      href={href}
                      onClick={onClose}
                      target={link.openInNewTab ? "_blank" : undefined}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex min-h-12 items-center gap-3 rounded-xl px-3 text-base font-semibold transition-colors hover:bg-[#153675]/5 active:bg-[#153675]/10",
                        active && "bg-[#153675]/8 text-[#153675]",
                        FOCUS,
                      )}>
                      <Icon className={cn("size-5 shrink-0", active ? "text-[#d3202b]" : "text-[#153675]/70")} aria-hidden="true" />
                      <span className="min-w-0 flex-1">{link.label || "Lien"}</span>
                      <PiCaretRightBold className="size-3.5 shrink-0 text-[#153675]/40" aria-hidden="true" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>

          {menu.showCategories && categories.length > 0 ? (
            <section className="mt-5 border-t border-[#e6ebf2] pt-4" aria-labelledby="mobile-menu-categories">
              <h3 id="mobile-menu-categories" className="mb-1.5 px-3 !text-xs font-bold tracking-wider text-[#5b6b8c] uppercase">
                {menu.categoriesTitle}
              </h3>
              <ul>
                {categories.slice(0, menu.maxCategories).map((category) => (
                  <CategoryRow key={category.id} category={category} showImage={menu.showCategoryImages} onClose={onClose} />
                ))}
              </ul>
              {categories.length > menu.maxCategories ? (
                <Link href="/categorie-produit" onClick={onClose} className={cn("flex min-h-11 items-center rounded-xl px-3 text-sm font-bold text-[#2456b1] underline-offset-4 hover:underline", FOCUS)}>
                  Voir toutes les catégories
                </Link>
              ) : null}
            </section>
          ) : null}

          {menu.showContact ? (
            <section className="mt-5 rounded-2xl border-2 border-dashed border-[#153675]/20 bg-[#153675]/5 p-2" aria-labelledby="mobile-menu-contact">
              <h3 id="mobile-menu-contact" className="flex items-center gap-2 px-2 py-1.5 !text-base font-bold text-[#153675]">
                <PiHeadsetDuotone className="size-5" aria-hidden="true" />
                {menu.contactTitle}
              </h3>
              {config.phoneNumber.trim() ? (
                <a href={telHref(config.phoneNumber)} className={cn("flex min-h-11 items-center gap-2.5 rounded-lg px-2 text-sm font-semibold hover:bg-white", FOCUS)}>
                  <PiPhoneDuotone className="size-5 shrink-0 text-[#d3202b]" aria-hidden="true" />
                  {config.phoneNumber}
                </a>
              ) : null}
              {config.contactEmail.trim() ? (
                <a href={`mailto:${config.contactEmail}`} className={cn("flex min-h-11 items-center gap-2.5 rounded-lg px-2 text-sm font-semibold hover:bg-white", FOCUS)}>
                  <PiEnvelopeSimpleDuotone className="size-5 shrink-0 text-[#d3202b]" aria-hidden="true" />
                  <span className="min-w-0 break-all">{config.contactEmail}</span>
                </a>
              ) : null}
              {hours ? (
                <p className="flex items-center gap-2.5 px-2 py-2 text-sm text-[#5b6b8c]">
                  <PiClockDuotone className="size-5 shrink-0" aria-hidden="true" />
                  {hours}
                </p>
              ) : null}
            </section>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function Account({ session, onClose }: { session: ClientSession | null; onClose: () => void }) {
  if (!session) {
    return (
      <div className="mb-4 grid grid-cols-2 gap-2">
        <Link href="/login" onClick={onClose} className={cn("flex min-h-11 items-center justify-center rounded-xl border-2 border-[#153675]/25 text-sm font-bold text-[#153675] transition-colors hover:bg-[#153675]/5", FOCUS)}>
          Connexion
        </Link>
        <Link href="/signup" onClick={onClose} className={cn("flex min-h-11 items-center justify-center rounded-xl bg-[#153675] text-sm font-bold text-white transition-colors hover:bg-[#10295f]", FOCUS)}>
          Inscription
        </Link>
      </div>
    );
  }

  return (
    <div className="mb-4 flex items-center gap-2 rounded-2xl bg-[#153675]/5 p-2">
      <Link href="/mon-compte" onClick={onClose} className={cn("flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-xl px-1", FOCUS)}>
        <PiUserCircleDuotone className="size-10 shrink-0 text-[#153675]" aria-hidden="true" />
        <span className="min-w-0">
          <span className="block truncate text-sm font-bold">{getClientDisplayName(session)}</span>
          <span className="block truncate text-xs text-[#5b6b8c]">{session.user?.email ?? "Compte client"}</span>
        </span>
      </Link>
      <button
        type="button"
        aria-label="Se déconnecter"
        onClick={() => {
          clearClientSession();
          onClose();
        }}
        className={cn("grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl text-[#d3202b] transition-colors hover:bg-[#d3202b]/10", FOCUS)}>
        <PiSignOutDuotone className="size-5" aria-hidden="true" />
      </button>
    </div>
  );
}

/** A category, with its subcategories folded under a button of their own: the name still opens the category. */
function CategoryRow({ category, showImage, onClose }: { category: MobileMenuCategory; showImage: boolean; onClose: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const listId = `mobile-menu-category-${category.id}`;

  return (
    <li>
      <div className="flex items-center gap-1">
        <Link href={`/${category.slug}`} onClick={onClose} className={cn("flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-xl px-3 text-sm font-semibold transition-colors hover:bg-[#153675]/5 active:bg-[#153675]/10", FOCUS)}>
          {showImage ? (
            <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-[#153675]/8 text-[#153675]/60">
              {category.image && !imageFailed ? (
                <img src={getImageUrl(category.image)} alt="" loading="lazy" onError={() => setImageFailed(true)} className="size-full object-cover" />
              ) : (
                <PiNeedleDuotone className="size-5" aria-hidden="true" />
              )}
            </span>
          ) : null}
          <span className="min-w-0 flex-1 py-1.5">{category.title}</span>
        </Link>
        {category.children.length > 0 ? (
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={listId}
            aria-label={`Sous-catégories de ${category.title}`}
            onClick={() => setExpanded((value) => !value)}
            className={cn("grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl text-[#153675] transition-colors hover:bg-[#153675]/5", FOCUS)}>
            <PiCaretDownBold className={cn("size-4 transition-transform motion-reduce:transition-none", expanded && "rotate-180")} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      {expanded ? (
        <ul id={listId} className={cn("mb-1 border-l-2 border-dashed border-[#153675]/20 pl-2", showImage ? "ml-7.5" : "ml-3")}>
          {category.children.map((child) => (
            <li key={child.id}>
              <Link href={`/${child.slug}`} onClick={onClose} className={cn("flex min-h-11 items-center rounded-lg px-3 text-sm text-[#33466f] hover:bg-[#153675]/5", FOCUS)}>
                {child.title}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}
