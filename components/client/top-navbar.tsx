/* eslint-disable @next/next/no-img-element */
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { CSSProperties, ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  PiCaretDownBold as ChevronDown,
  PiClockDuotone as Clock,
  PiEnvelopeSimpleDuotone as Mail,
  PiHeadsetDuotone as Headset,
  PiListBold as Menu,
  PiNeedleDuotone,
  PiPhoneDuotone as Phone,
  PiHeartDuotone as Heart,
  PiShoppingCartSimpleDuotone as ShoppingCart,
  PiSignOutDuotone as LogOut,
  PiSquaresFourDuotone as LayoutDashboard,
  PiTruckDuotone as Truck,
  PiUserCircleDuotone as User,
  PiXBold as X,
} from "react-icons/pi";

import { NavbarSearch } from "@/components/client/navbar-search";
import { OptimizedImage } from "@/components/shared/optimized-image";
import { Button } from "@/components/ui/button";
import { useFavorites } from "@/hooks/use-favorites";
import { getImageUrl } from "@/lib/api";
import { getPublicHeaderSettings } from "@/lib/api/header";
import { getCategories, type Category } from "@/lib/api/categories";
import {
  clearClientSession,
  getClientSession,
  subscribeToClientSession,
  type ClientSession,
} from "@/lib/client-auth";
import {
  DEFAULT_HEADER_CONFIG,
  type HeaderConfig,
  type HeaderLink,
} from "@/lib/header-config";
import { cartLineTtc, useCartStore } from "@/lib/stores/cart-store";
import { cn } from "@/lib/utils";

import "./header.css";

type ParentWithChildren = Category & { children: ParentWithChildren[] };

const SITE_SETTINGS = {
  siteName: "FGMC",
  logo: "/logo.png",
  mobileLogo: "/logo.png",
};

function subscribeToScroll(onStoreChange: () => void) {
  window.addEventListener("scroll", onStoreChange, { passive: true });
  return () => window.removeEventListener("scroll", onStoreChange);
}

/**
 * The header shrinks once the page is scrolled, and shrinking makes the page ~28px shorter. With a single threshold,
 * a visitor stopped right at it saw the header flip back and forth (the shrink moved the scroll position across the
 * threshold, which expanded it, which moved it back). Two thresholds, further apart than that jump, end the flicker:
 * it shrinks past 60px and only expands again near the very top.
 */
const SHRINK_AT = 60;
const EXPAND_AT = 8;
let headerShrunk = false;

function getScrollSnapshot() {
  const y = window.scrollY;
  if (!headerShrunk && y > SHRINK_AT) headerShrunk = true;
  else if (headerShrunk && y < EXPAND_AT) headerShrunk = false;
  return headerShrunk;
}

function getServerScrollSnapshot() {
  return false;
}

function useClientSessionState() {
  const [session, setSession] = useState<ClientSession | null>(null);

  useEffect(() => {
    const syncSession = () => setSession(getClientSession());

    syncSession();
    return subscribeToClientSession(syncSession);
  }, []);

  return session;
}

function telHref(phone: string | null | undefined): string {
  if (!phone?.trim()) return "tel:";
  const digits = phone.replace(/\s/g, "").replace(/[^\d+]/g, "");
  return `tel:${digits.startsWith("+") ? digits : `+216${digits}`}`;
}

function formatOpeningHours(config: HeaderConfig): string {
  const days = config.openingDays.trim();
  const openingTime = config.openingTime.trim();
  const closingTime = config.closingTime.trim();
  const timeRange = [openingTime, closingTime].filter(Boolean).join("-");

  if (days && timeRange) return `${days}: ${timeRange}`;
  return days || timeRange || "Horaires non renseignes";
}

function useCategoryTree() {
  const { data: categories = [] } = useQuery({
    queryKey: ["navbar-categories"],
    queryFn: () => getCategories(),
  });

  return useMemo(() => {
    const nodes = new Map<string, ParentWithChildren>();
    categories.forEach((category) => {
      nodes.set(category.id, { ...category, children: [] });
    });

    const roots: ParentWithChildren[] = [];
    categories.forEach((category) => {
      const node = nodes.get(category.id);
      if (!node) return;
      const parent = category.parentCategoryId
        ? nodes.get(category.parentCategoryId)
        : undefined;
      if (parent) parent.children.push(node);
      else roots.push(node);
    });

    const sortTree = (items: ParentWithChildren[]): ParentWithChildren[] =>
      items.sort(sortCategoryByDate).map((item) => ({
        ...item,
        children: sortTree(item.children),
      }));

    return sortTree(roots);
  }, [categories]);
}

function sortCategoryByDate(a: Category, b: Category) {
  return (
    new Date(a.createdAt ?? 0).getTime() - new Date(b.createdAt ?? 0).getTime()
  );
}

export function TopNavBar() {
  const pathname = usePathname();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const clientSession = useClientSessionState();
  const isScrolled = useSyncExternalStore(
    subscribeToScroll,
    getScrollSnapshot,
    getServerScrollSnapshot,
  );
  const parentCategories = useCategoryTree();
  const headerSettingsQuery = useQuery({
    queryKey: ["storefront-header-settings"],
    queryFn: getPublicHeaderSettings,
    staleTime: 30_000,
  });
  const headerConfig = headerSettingsQuery.data ?? DEFAULT_HEADER_CONFIG;
  const headerRef = useRef<HTMLElement>(null);

  // The thread along the foot of the header fills as the page scrolls.
  useEffect(() => {
    const update = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const progress = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      headerRef.current?.style.setProperty("--p", progress.toFixed(4));
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  if (pathname.startsWith("/admin_ben")) {
    return null;
  }

  if (headerSettingsQuery.isLoading && !headerSettingsQuery.data) {
    return <TopNavBarSkeleton isScrolled={isScrolled} />;
  }

  const headerVars = {
    "--header-bg": headerConfig.backgroundColor,
    "--header-text": headerConfig.textColor,
    "--header-accent": headerConfig.accentColor,
    "--header-height": `${headerConfig.headerHeight}px`,
    "--header-logo-width": `${headerConfig.logoWidth}px`,
  } as CSSProperties;

  return (
    <header
      ref={headerRef}
      className={cn(
        "hd-mat z-[9999] text-[#142c5b] transition-shadow",
        headerConfig.sticky ? "sticky top-[var(--admin-bar-height,0px)]" : "relative",
        isScrolled && "shadow-lg",
      )}
      style={headerVars}>
      <div className="flex h-[3px]" aria-hidden="true">
        <span className="flex-1 bg-[#0A224F]" />
        <span className="flex-1 bg-[#FFFFFF]" />
        <span className="flex-1 bg-[#D6202E]" />
      </div>
      {headerConfig.showUtilityBar ? <div
        className="hidden h-9 bg-[#10295f] text-xs text-white lg:block"
        style={{ backgroundColor: headerConfig.utilityColor, color: headerConfig.utilityTextColor }}>
        <div className="mx-auto flex h-full max-w-[1500px] items-center justify-end gap-6 px-4">
          <div className="flex shrink-0 items-center gap-5 font-medium">
            <Link href={telHref(headerConfig.phoneNumber)} className="inline-flex items-center gap-1.5 transition-opacity hover:opacity-80">
              <Phone className="size-4" aria-hidden="true" /> {headerConfig.phoneNumber}
            </Link>
            <Link href={`mailto:${headerConfig.contactEmail}`} className="inline-flex items-center gap-1.5 transition-opacity hover:opacity-80">
              <Mail className="size-4" aria-hidden="true" /> Nous contacter
            </Link>
            <Link href="/informations" className="inline-flex items-center gap-1.5 transition-opacity hover:opacity-80">
              <Headset className="size-4" aria-hidden="true" /> Aide &amp; SAV
            </Link>
          </div>
        </div>
      </div> : null}

      <div
        className={cn(
          "mx-auto flex max-w-[1500px] flex-wrap items-center justify-between gap-x-4 gap-y-2.5 px-4 transition-[padding] duration-200 lg:flex-nowrap lg:justify-start lg:gap-7",
          isScrolled ? "py-2" : "py-3.5",
        )}>
        <HeaderLogo config={headerConfig} compact={isScrolled} />
        <div className="order-3 flex min-w-0 basis-full items-stretch lg:order-none lg:flex-1 lg:basis-0">
          {headerConfig.showSearch ? (
            <NavbarSearch className="min-w-0 flex-1" />
          ) : null}
        </div>
        <HeaderActions
          config={headerConfig}
          session={clientSession}
        />
      </div>

      <nav
        className="hd-tape pt-2 text-white"
        style={{ "--header-text": "#ffffff", "--header-accent": "#ffffff" } as CSSProperties}
        aria-label="Navigation principale">
        <div className="mx-auto flex min-h-[48px] max-w-[1500px] items-center justify-between gap-6 px-4">
          <div className="hidden min-w-0 items-center gap-8 lg:flex">
            <DesktopHeaderLinks links={headerConfig.links} categories={parentCategories} />
          </div>
          <span className="hidden shrink-0 items-center gap-2 rounded-full border border-dashed border-white/40 bg-white/10 px-3.5 py-1 text-xs font-semibold lg:inline-flex"><Truck className="size-4" aria-hidden="true" />Livraison France &amp; Europe</span>
          <button
            type="button"
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-semibold lg:hidden"
            onClick={() => setIsMobileMenuOpen((open) => !open)}>
            <Menu className="size-5" aria-hidden="true" /> Menu
          </button>
        </div>
        <MobileMenu
          isOpen={isMobileMenuOpen}
          onClose={() => setIsMobileMenuOpen(false)}
          categories={parentCategories}
          session={clientSession}
          config={headerConfig}
        />
      </nav>
      <div className="hd-thread" aria-hidden="true">
        <div className="hd-thread-line" />
        <PiNeedleDuotone className="hd-needle size-[22px] -rotate-45" />
      </div>
    </header>
  );
}

function TopNavBarSkeleton({ isScrolled }: { isScrolled: boolean }) {
  return (
    <header className={cn("sticky top-[var(--admin-bar-height,0px)] z-[9999] bg-white", isScrolled && "shadow-lg")} aria-busy="true" aria-label="Header loading">
      <div className="flex h-[3px]" aria-hidden="true">
        <span className="flex-1 bg-[#0A224F]" />
        <span className="flex-1 bg-[#FFFFFF]" />
        <span className="flex-1 bg-[#D6202E]" />
      </div>
      <div className="hidden h-9 bg-[#10295f] lg:block" />
      <div className="mx-auto flex min-h-[96px] max-w-[1500px] items-center gap-6 px-4 py-3">
        <SkeletonBar className="h-12 w-56 rounded-md" />
        <SkeletonBar className="h-12 min-w-0 flex-1 rounded-md" />
        <SkeletonBar className="h-10 w-36 rounded-md" />
      </div>
      <div className="flex min-h-[50px] items-center gap-8 bg-[#153675] px-8">
        <SkeletonBar className="h-4 w-28 bg-white/30" />
        <SkeletonBar className="h-4 w-28 bg-white/30" />
        <SkeletonBar className="h-4 w-24 bg-white/30" />
      </div>
    </header>
  );
}

function SkeletonBar({ className }: { className: string }) {
  return (
    <span
      className={cn(
        "block animate-pulse rounded-full bg-muted-foreground/15",
        className,
      )}
    />
  );
}

function HeaderLogo({ config, compact = false }: { config: HeaderConfig; compact?: boolean }) {
  return (
    <div className="shrink-0">
      <Link
        href="/"
        className="flex items-center gap-2 text-xl font-bold text-[var(--header-text)]">
        {/* Resized by Next.js to the size it is shown at; one picture for phone and desktop, so it is downloaded once. */}
        <OptimizedImage
          src={resolveHeaderLogo(config.logoUrl || SITE_SETTINGS.mobileLogo)}
          alt={config.logoAlt || SITE_SETTINGS.siteName}
          width={1452}
          height={460}
          sizes={`(min-width: 1024px) ${config.logoWidth}px, 128px`}
          loading="eager"
          fetchPriority="high"
          className={cn(
            "h-auto max-h-12 w-[min(var(--header-logo-width),8rem)] object-contain transition-[max-height] duration-200 lg:w-[var(--header-logo-width)]",
            compact ? "lg:max-h-10" : "lg:max-h-14",
          )}
        />
      </Link>
    </div>
  );
}

function HeaderActions({
  config,
  session,
}: {
  config: HeaderConfig;
  session: ClientSession | null;
}) {
  return (
    <div className="flex shrink-0 items-center gap-3">
      <div className="flex items-center gap-2">
        <FavoritesActionButton />
        {config.showCart ? <CartActionButton /> : null}

        {config.showAccount ? <DesktopClientAuth session={session} /> : null}
      </div>
    </div>
  );
}

function resolveHeaderLogo(src: string | null | undefined) {
  const value = src?.trim();
  if (!value) return SITE_SETTINGS.logo;
  if (value.startsWith("/") || /^https?:\/\//i.test(value)) return value;
  return getImageUrl(value);
}

function isCategoriesLink(link: HeaderLink) {
  const normalizedLabel = link.label.trim().toLowerCase();
  const normalizedUrl = link.url.trim().replace(/\/$/, "");
  return (
    normalizedLabel === "categories" ||
    normalizedLabel === "catégories" ||
    normalizedLabel === "catÃ©gories" ||
    normalizedUrl === "/categorie-produit"
  );
}

function DesktopHeaderLinks({
  links,
  categories,
}: {
  links: HeaderLink[];
  categories: ParentWithChildren[];
}) {
  return (
    <>
      {links.slice(0, 6).map((link) =>
        isCategoriesLink(link) ? (
          <CategoriesDropdown key={`${link.label}-${link.url}`} categories={categories} />
        ) : (
          <NavLink key={`${link.label}-${link.url}`} href={link.url || "/"}>
            {link.label || "Link"}
          </NavLink>
        ),
      )}
    </>
  );
}

function getClientDisplayName(session: ClientSession | null) {
  const user = session?.user;
  const fullName = [user?.firstName, user?.lastName]
    .filter(Boolean)
    .join(" ")
    .trim();

  return fullName || user?.username || user?.email || "Profil";
}

function DesktopClientAuth({ session }: { session: ClientSession | null }) {
  if (session) {
    return (
      <div className="hidden items-center gap-2 md:flex">
        <Button
        asChild
        variant="outline"
        size="sm"
          className="min-h-11 max-w-48 rounded-xl border-2 border-[#153675]/20 bg-transparent px-3 text-[#153675] hover:border-[#153675]/50 hover:bg-[#153675]/5">
          <Link href="/mon-compte" title={getClientDisplayName(session)}>
            <User className="size-5 text-[#d3202b]" />
            <span className="truncate">{getClientDisplayName(session)}</span>
          </Link>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          onClick={clearClientSession}
          aria-label="Se deconnecter">
          <LogOut className="size-4" />
        </Button>
      </div>
    );
  }

  return (
    <div className="hidden items-center gap-2 md:flex">
      <Button asChild variant="ghost" size="sm" className="h-auto gap-2.5 rounded-xl border-2 border-[#153675]/20 px-3 py-1.5 text-left text-[#153675] hover:border-[#153675]/50 hover:bg-[#153675]/5">
        <Link href="/login">
          <User className="size-7 text-[#d3202b]" aria-hidden="true" />
          <span className="flex flex-col text-[11px] leading-tight"><span className="text-[#5b6b8c]">Bonjour</span><strong className="text-[13px]">Se connecter</strong></span>
        </Link>
      </Button>
    </div>
  );
}

function CategoriesDropdown({
  categories,
}: {
  categories: ParentWithChildren[];
}) {
  const [open, setOpen] = useState(false);
  const [activeAudience, setActiveAudience] = useState<"professionnels" | "particuliers">("professionnels");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuId = "store-category-menu-nav";
  const audienceRoot = findAudienceRoot(categories, activeAudience);
  const audienceCategories = audienceRoot?.children ?? categories;
  const selectedCategory =
    audienceCategories.find((category) => category.id === selectedCategoryId) ??
    audienceCategories[0] ??
    null;

  useEffect(() => {
    if (!open) return;
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <Button
        type="button"
        variant="ghost"
        className="flex items-center gap-1 text-[var(--header-text)] hover:bg-current/10"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={menuId}
        aria-haspopup="menu">
        <Menu className="size-4" />
        <span>Categories</span>
        <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
      </Button>

      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label="Store categories"
          className="absolute top-full left-0 z-[10000] mt-2 w-[min(560px,calc(100vw-2rem))] overflow-hidden rounded-lg border border-[#dce3ee] bg-white text-[#263954] shadow-xl">
          <button
            type="button"
            className="w-full border-b border-[#e6ebf2] px-4 py-3 text-left text-sm font-bold uppercase text-[#153675] hover:bg-[#f1f5fb]"
            onClick={() => setOpen(false)}>
            Tout le magasin
          </button>
          <div className="grid grid-cols-2 border-b border-[#e6ebf2]" role="tablist" aria-label="Audience">
            {(["professionnels", "particuliers"] as const).map((audience) => (
              <button
                key={audience}
                type="button"
                role="tab"
                aria-selected={activeAudience === audience}
                className={cn(
                  "min-h-11 border-b-2 border-transparent px-3 text-xs font-bold uppercase text-[#929db0] transition-colors hover:text-[#153675]",
                  activeAudience === audience && "border-[#2456b1] text-[#2456b1]",
                )}
                onClick={() => {
                  setActiveAudience(audience);
                  setSelectedCategoryId(null);
                }}>
                {audience}
              </button>
            ))}
          </div>

          <div className="grid min-h-[320px] max-h-[min(520px,calc(100vh-12rem))] grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
            <ul className="overflow-y-auto border-r border-[#e6ebf2] py-2">
              {audienceCategories.map((category) => (
                <li key={category.id}>
                  <Link
                    href={`/${category.slug}`}
                    role="menuitem"
                    onMouseEnter={() => setSelectedCategoryId(category.id)}
                    onClick={() => setOpen(false)}
                    className={cn(
                      "flex min-h-[38px] items-center justify-between gap-2 px-4 py-2 text-sm transition-colors hover:bg-[#f1f5fb] hover:text-[#2456b1]",
                      selectedCategory?.id === category.id && "bg-[#f1f5fb] text-[#2456b1]",
                    )}>
                    <span>{category.title}</span>
                    {category.children.length > 0 ? <span aria-hidden="true" className="text-xs text-[#7787a1]">&rsaquo;</span> : null}
                  </Link>
                </li>
              ))}
            </ul>

            <div className="overflow-y-auto px-5 py-4">
              {selectedCategory ? (
                <>
                  <h3 className="mb-3 text-xs font-bold uppercase tracking-wide text-[#929db0]">
                    {selectedCategory.title}
                  </h3>
                  <ul className="space-y-2">
                    {selectedCategory.children.map((child) => (
                      <li key={child.id}>
                        <Link
                          href={`/${child.slug}`}
                          onClick={() => setOpen(false)}
                          className="block py-1 text-sm hover:text-[#2456b1]">
                          {child.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function findAudienceRoot(
  categories: ParentWithChildren[],
  audience: "professionnels" | "particuliers",
): ParentWithChildren | null {
  for (const category of categories) {
    const normalize = (value: string) =>
      value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const title = normalize(category.title.trim());
    const slug = normalize(category.slug.trim());
    const matches = audience === "professionnels"
      ? ["professionnel", "professionnels"].includes(title) || ["professionnel", "professionnels", "pro"].includes(slug)
      : ["particulier", "particuliers"].includes(title) || ["particulier", "particuliers"].includes(slug);
    if (matches) return category;
    const nested = findAudienceRoot(category.children, audience);
    if (nested) return nested;
  }
  return null;
}
function NavLink({ href, children }: { href: string; children: ReactNode }) {
  // The storefront lives under /fr: compare the path without that prefix.
  const pathname = usePathname().replace(/^\/fr(?=\/|$)/, "") || "/";
  const active =
    pathname === href || (href !== "/" && pathname.startsWith(href));

  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "hd-link relative my-2.5 rounded-[7px] px-3.5 py-1.5 text-sm font-semibold tracking-wide transition-colors focus-visible:outline-2 focus-visible:outline-white",
        active ? "text-white" : "text-white/85 hover:text-white",
      )}>
      <span aria-hidden="true" className="hd-patch" />
      <span className="relative">{children}</span>
    </Link>
  );
}

function FavoritesActionButton() {
  const count = useFavorites().ids.length;

  return (
    <Link href="/favoris" aria-label={`Mes favoris${count > 0 ? `, ${count} produit${count > 1 ? "s" : ""}` : ""}`} title="Mes favoris" className="relative grid size-11 shrink-0 place-items-center rounded-xl border-2 border-[#153675]/20 text-[#153675] transition-colors hover:border-[#153675]/50 hover:bg-[#153675]/5">
      <Heart className="size-6" aria-hidden="true" />
      {count > 0 ? (
        <span className="absolute -top-2 -right-2 grid min-w-[18px] place-items-center rounded-full bg-[#d3202b] px-1 text-[10px] leading-[18px] font-bold text-white ring-2 ring-white">{count}</span>
      ) : null}
    </Link>
  );
}

function CartActionButton() {
  const [mounted, setMounted] = useState(false);
  const totalItems = useCartStore((state) => state.totalItems());
  // Tax included, like every price the shop shows (the server's price once the cart has been checked).
  const totalAmount = useCartStore((state) =>
    Math.round(Object.values(state.items).reduce((sum, item) => sum + cartLineTtc(item), 0) * 100) / 100,
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
  }, []);

  return (
    <Link href="/cart" aria-label={`Panier${mounted && totalItems > 0 ? `, ${totalItems} article${totalItems > 1 ? "s" : ""}` : ""}`} className="relative inline-flex min-h-11 items-center gap-2.5 rounded-xl bg-[#153675] px-4 py-2 text-white shadow-[0_8px_18px_-10px_rgba(11,31,77,0.9)] transition-colors hover:bg-[#10295f]">
      <span className="relative">
        <ShoppingCart className="size-6" aria-hidden="true" />
        {mounted && totalItems > 0 ? (
          <span className="absolute -top-2 -right-2.5 grid min-w-[18px] place-items-center rounded-full bg-[#d3202b] px-1 text-[10px] leading-[18px] font-bold text-white ring-2 ring-[#153675]">{totalItems}</span>
        ) : null}
      </span>
      <span className="hidden flex-col text-[11px] leading-tight sm:flex">
        <span className="text-white/75">Panier</span>
        <strong className="text-[13px]">
          {new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(mounted ? totalAmount : 0)}
          <small className="ml-1 text-[10px] font-medium text-white/75">TTC</small>
        </strong>
      </span>
    </Link>
  );
}

function MobileMenu({
  isOpen,
  onClose,
  categories,
  session,
  config,
}: {
  isOpen: boolean;
  onClose: () => void;
  categories: ParentWithChildren[];
  session: ClientSession | null;
  config: HeaderConfig;
}) {
  if (!isOpen) return null;

  return (
    <>
      <div
        className="fixed inset-0 z-[10000] bg-black/50 lg:hidden"
        onClick={onClose}
        aria-hidden
      />
      <div className="fixed top-0 right-0 z-[10001] h-full w-[min(20rem,88vw)] overflow-y-auto border-l border-border bg-white text-[#142c5b] shadow-xl lg:hidden">
        <div className="p-6">
          <div className="mb-6 flex items-center justify-between border-b-2 border-dashed border-[#d3202b]/40 pb-3">
            <h2 className="!text-2xl font-bold text-[#153675]">Menu</h2>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClose}
              aria-label="Fermer le menu">
              <X className="size-5" />
            </Button>
          </div>

          {config.showAccount && session ? (
            <div className="mb-6 rounded-lg border border-border bg-primary/5 p-3">
              <Link
                href="/mon-compte"
                onClick={onClose}
                className="flex items-center gap-3 rounded-md p-1 transition-colors hover:bg-primary/10 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
                <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                  <User className="size-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">
                    {getClientDisplayName(session)}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {session.user?.email ?? "Compte client"}
                  </p>
                </div>
              </Link>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-3 w-full justify-center text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={() => {
                  clearClientSession();
                  onClose();
                }}>
                <LogOut className="size-4" />
                Se deconnecter
              </Button>
            </div>
          ) : config.showAccount ? (
            <div className="mb-6 flex gap-2">
              <Button asChild variant="outline" size="sm" className="flex-1">
                <Link href="/login" onClick={onClose}>
                  Connexion
                </Link>
              </Button>
              <Button asChild size="sm" className="flex-1">
                <Link href="/signup" onClick={onClose}>
                  Inscription
                </Link>
              </Button>
            </div>
          ) : null}

          <div className="mb-6 space-y-4">
            {config.mobileLinks.map((link) => (
              <MobileNavLink
                key={`${link.label}-${link.url}`}
                href={link.url || "/"}
                onClick={onClose}>
                {link.label || "Link"}
              </MobileNavLink>
            ))}
            <MobileNavLink href="/admin_ben/login" onClick={onClose}>
              <span className="inline-flex items-center gap-2">
                <LayoutDashboard className="size-4" />
                Administration
              </span>
            </MobileNavLink>
          </div>

          <div className="mb-6">
            <h3 className="mb-3 !text-lg font-semibold text-[#153675]">
              Catégories
            </h3>
            <div className="space-y-2">
              {categories.slice(0, 8).map((category) => (
                <Link
                  key={category.id}
                  href={`/${category.slug}`}
                  onClick={onClose}
                  className="flex items-center gap-3 rounded-lg p-2 font-medium text-[#142c5b] hover:bg-[#153675]/8">
                  {category.image ? (
                    <img
                      src={getImageUrl(category.image)}
                      alt=""
                      className="size-6 rounded-full object-cover"
                    />
                  ) : null}
                  <span>{category.title}</span>
                </Link>
              ))}
            </div>
          </div>

          <div className="rounded-xl border-2 border-dashed border-[#153675]/25 bg-[#153675]/5 p-4">
            <h3 className="mb-2 flex items-center gap-2 font-semibold text-[#153675]"><Headset className="size-5" aria-hidden="true" />Service client</h3>
            <div className="space-y-2 text-sm">
              <div className="flex items-center gap-2">
                <Phone className="size-4" />
                <Link
                  href={telHref(config.phoneNumber)}
                  className="text-primary">
                  {config.phoneNumber}
                </Link>
              </div>
              <div className="flex items-center gap-2">
                <Mail className="size-4" />
                <Link href={`mailto:${config.contactEmail}`} className="text-primary">
                  {config.contactEmail}
                </Link>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="size-4" />
                <span>{formatOpeningHours(config)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function MobileNavLink({
  href,
  children,
  onClick,
}: {
  href: string;
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={onClick}
      className="block rounded-lg p-3 font-medium text-[#142c5b] hover:bg-[#153675]/8">
      {children}
    </Link>
  );
}
