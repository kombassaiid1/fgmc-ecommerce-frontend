/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import Link from "next/link";
import { forwardRef, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import {
  AppProvider,
  Box,
  Card,
  Frame,
  Navigation,
  Page,
  TopBar,
} from "@shopify/polaris";
import {
  AppsIcon,
  ClockIcon,
  ColorIcon,
  EmailIcon,
  SendIcon,
  DeliveryIcon,
  GlobeIcon,
  HomeIcon,
  ImageIcon,
  MenuHorizontalIcon,
  OrderIcon,
  PersonIcon,
  ProductIcon,
  SettingsIcon,
  StarIcon,
  LayoutFooterIcon,
} from "@shopify/polaris-icons";
import { ExternalLink } from "lucide-react";
import en from "@shopify/polaris/locales/en.json";

import type { AdminUser } from "@/lib/admin-auth";
import { AdminSessionContext } from "@/components/admin/admin-session";
import { can, permissionForPath } from "@/lib/permissions";
import Image from "next/image";
import { NotificationBell } from "@/components/admin/notification-bell";
import { AgentFloatingButton } from "@/components/agent/agent-floating-button";
import { AgentAdminNavigationContext } from "@/components/agent/agent-admin-navigation-context";

type AdminShellProps = {
  children: React.ReactNode;
  user: AdminUser;
  agentName: string;
};

type PolarisLinkProps = {
  url?: string;
  children?: React.ReactNode;
  external?: boolean;
  target?: string;
  onClick?: () => void;
  [key: string]: any;
};

const PolarisNextLink = forwardRef<HTMLAnchorElement, PolarisLinkProps>(
  function PolarisNextLink({ url, external, children, ...rest }, ref) {
    const href = typeof url === "string" ? url : "#";

    if (external || href.startsWith("http")) {
      return (
        <a href={href} ref={ref} {...rest}>
          {children}
        </a>
      );
    }

    return (
      <Link href={href} ref={ref} {...rest}>
        {children}
      </Link>
    );
  },
);

const NAV_ITEMS = [
  {
    label: "Tableau de bord",
    url: "/admin_ben",
    icon: HomeIcon,
    exactMatch: true,
    permission: "dashboard.view",
  },
  {
    label: "Produits",
    url: "/admin_ben/products",
    icon: ProductIcon,
    permission: "products.view",
    subNavigationItems: [
      { label: "Categories", url: "/admin_ben/products/categories" },
      { label: "Classer les produits", url: "/admin_ben/products/classer" },
      { label: "Attributs", url: "/admin_ben/products/attributs" },
      { label: "Marques", url: "/admin_ben/products/marques" },
      { label: "Codes promo", url: "/admin_ben/products/coupon" },
    ],
  },
  {
    label: "Apparence",
    url: "/admin_ben/apparence",
    icon: ColorIcon,
    permission: "appearance.view",
    subNavigationItems: [
      { label: "Header", url: "/admin_ben/apparence/header", icon: MenuHorizontalIcon },
      { label: "Footer", url: "/admin_ben/apparence/footer", icon: LayoutFooterIcon },
      { label: "Media", url: "/admin_ben/apparence/media", icon: ImageIcon },
      { label: "Page builder", url: "/admin_ben/page-builder", icon: AppsIcon },
    ],
  },
  { label: "Commandes", url: "/admin_ben/orders", icon: OrderIcon, permission: "orders.view" },
  {
    label: "Livraison",
    url: "/admin_ben/livraison",
    icon: DeliveryIcon,
    permission: "settings.view",
    subNavigationItems: [
      { label: "Transporteurs", url: "/admin_ben/livraison/transporteurs" },
      { label: "Préférences", url: "/admin_ben/livraison/preferences" },
      { label: "Poids des produits", url: "/admin_ben/livraison/poids" },
    ],
  },
  {
    label: "International",
    url: "/admin_ben/international",
    icon: GlobeIcon,
    permission: "settings.view",
    subNavigationItems: [
      { label: "Localisation", url: "/admin_ben/international/localisation" },
      { label: "Zones géographiques", url: "/admin_ben/international/zones" },
      { label: "Taxes", url: "/admin_ben/international/taxes" },
      { label: "Traductions", url: "/admin_ben/international/traductions" },
    ],
  },
  { label: "Modules", url: "/admin_ben/modules", icon: AppsIcon, permission: "modules.view" },
  { label: "Avis clients", url: "/admin_ben/reviews", icon: StarIcon, permission: "reviews.view" },
  { label: "Clients", url: "/admin_ben/clients", icon: PersonIcon, permission: "clients.view" },
  { label: "E-mail", url: "/admin_ben/email", icon: SendIcon, permission: "clients.view" },
  { label: "Messages", url: "/admin_ben/messages", icon: EmailIcon, permission: "clients.view" },
  { label: "Utilisateurs", url: "/admin_ben/users", icon: PersonIcon, permission: "users.view" },
  { label: "Journal d’activité", url: "/admin_ben/journal", icon: ClockIcon, permission: "activity.view" },
  {
    label: "Paramètres de la boutique",
    url: "/admin_ben/settings",
    icon: SettingsIcon,
    permission: "settings.view",
    subNavigationItems: [
      { label: "Commandes", url: "/admin_ben/settings/orders" },
      { label: "E-mails", url: "/admin_ben/settings/email" },
      { label: "Thème des e-mails", url: "/admin_ben/settings/theme-email" },
      { label: "États de commandes", url: "/admin_ben/settings/order-states" },
      { label: "Factures pro-forma", url: "/admin_ben/settings/pro-forma" },
      { label: "Bons de livraison", url: "/admin_ben/settings/delivery-slips" },
      { label: "Avoirs", url: "/admin_ben/settings/credit-notes" },
      { label: "Paramètres produit", url: "/admin_ben/settings/products" },
    ],
  },
];

export function AdminShell({ children, user, agentName }: AdminShellProps) {
  const pathname = usePathname();
  const isAgentPage = pathname === "/admin_ben/agent";
  const [showMobileNavigation, setShowMobileNavigation] = useState(false);
  const [showAgentAdminMenu, setShowAgentAdminMenu] = useState(true);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const displayName =
    `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() ||
    user.username?.trim() ||
    user.email;

  const permissions = useMemo(() => user.permissions ?? [], [user.permissions]);
  const requiredPermission = permissionForPath(pathname);
  const hasAccess = can(permissions, requiredPermission);

  const navigationMarkup = useMemo(
    () => (
      <Navigation location={pathname}>
        <Navigation.Section
          title="Menu administration"
          items={NAV_ITEMS.filter((item) => can(permissions, item.permission)).map(
            ({ permission: _permission, ...item }) => ({
              ...item,
              onClick: () => setShowMobileNavigation(false),
            }),
          )}
        />
      </Navigation>
    ),
    [pathname, permissions],
  );

  const topBarMarkup = (
    <TopBar
      showNavigationToggle={!isAgentPage}
      onNavigationToggle={() => setShowMobileNavigation((prev) => !prev)}
      secondaryMenu={
        <div className="flex items-center gap-3">
          <NotificationBell permissions={permissions} />
          <a
            href="/fr"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-lg border border-white/30 px-3 py-1.5 text-sm font-medium text-white no-underline transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <ExternalLink className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">Voir la boutique</span>
            <span className="sr-only sm:hidden">Voir la boutique</span>
            <span className="sr-only">(s’ouvre dans un nouvel onglet)</span>
          </a>
        </div>
      }
      userMenu={
        <TopBar.UserMenu
          name={displayName}
          detail={user.email}
          initials={displayName
            .split(" ")
            .filter(Boolean)
            .slice(0, 2)
            .map((part) => part[0]?.toUpperCase() ?? "")
            .join("")}
          open={isUserMenuOpen}
          onToggle={() => setIsUserMenuOpen((prev) => !prev)}
          actions={[
            {
              items: [
                {
                  content: "Se deconnecter",
                  onAction: () => {
                    window.location.assign("/admin_ben/logout");
                  },
                },
              ],
            },
          ]}
        />
      }
      contextControl={
        <Box paddingInlineStart="300">
          <Image alt="logo" src="/logo-black.png" width={150} height={40} />
        </Box>
      }
    />
  );

  return (
    <AppProvider i18n={en} linkComponent={PolarisNextLink}>
      <AdminSessionContext.Provider value={{ userId: user.id, name: user.firstName?.trim() || user.username?.trim() || "", permissions }}>
      <AgentAdminNavigationContext.Provider
        value={{
          isVisible: showAgentAdminMenu,
          toggle: () => setShowAgentAdminMenu((visible) => !visible),
        }}
      >
        <Frame
          topBar={topBarMarkup}
          navigation={isAgentPage && !showAgentAdminMenu ? undefined : navigationMarkup}
          showMobileNavigation={showMobileNavigation}
          onNavigationDismiss={() => setShowMobileNavigation(false)}>
          {!hasAccess ? (
            <Page>
              <Card roundedAbove="sm">
                <div role="alert" className="py-8 text-center">
                  <h2 className="text-lg font-semibold">Accès refusé</h2>
                  <p className="mt-1 text-sm text-slate-600">
                    Votre rôle ne vous autorise pas à accéder à cette section.
                  </p>
                </div>
              </Card>
            </Page>
          ) : pathname === "/admin_ben/agent" ? (
            <div className="px-4 py-3">{children}</div>
          ) : pathname === "/admin_ben/apparence/media" ? (
            // The media library is a desktop window over the whole free area.
            <div className="p-3">{children}</div>
          ) : pathname === "/admin_ben/products" || pathname === "/admin_ben/products/add_product" ? (
            // The product list and editor lay out their own panels, over the full width.
            <div className="p-4">{children}</div>
          ) : pathname === "/admin_ben" ? (
            // The dashboard lays out its own panels, over the full width.
            <Page fullWidth>{children}</Page>
          ) : (
            <Page>
              <Card roundedAbove="sm">{children}</Card>
            </Page>
          )}
        </Frame>
      </AgentAdminNavigationContext.Provider>
      {pathname !== "/admin_ben/agent" && hasAccess && can(permissions, "agent.view") && <AgentFloatingButton agentName={agentName} />}
      </AdminSessionContext.Provider>
    </AppProvider>
  );
}
