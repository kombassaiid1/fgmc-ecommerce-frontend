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
  Page,
  TopBar,
} from "@shopify/polaris";
import {
  Activity, Blocks, Clock, ExternalLink, Globe, LayoutDashboard, Mail, Package, Palette, Send, Settings, ShoppingBag, Star, Truck, User, UserCog,
} from "lucide-react";
import en from "@shopify/polaris/locales/en.json";

import type { AdminUser } from "@/lib/admin-auth";
import { AdminSessionContext } from "@/components/admin/admin-session";
import { can, permissionForPath } from "@/lib/permissions";
import Image from "next/image";
import { AdminSidebar, type SidebarItem } from "@/components/admin/sidebar";
import { AdminUserMenu } from "@/components/admin/user-menu";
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

type NavItem = SidebarItem & { permission: string };

// Every section of the back office, grouped by what one comes to do.
const NAV_GROUPS: Array<{ title?: string; items: NavItem[] }> = [
  {
    items: [
      { label: "Tableau de bord", url: "/admin_ben", icon: LayoutDashboard, exact: true, permission: "dashboard.view" },
      { label: "Analyses", url: "/admin_ben/analytics", icon: Activity, permission: "dashboard.view" }],
  },
  {
    title: "Ventes",
    items: [
      { label: "Commandes", url: "/admin_ben/orders", icon: ShoppingBag, permission: "orders.view" },
      { label: "Clients", url: "/admin_ben/clients", icon: User, permission: "clients.view" },
      { label: "Messages", url: "/admin_ben/messages", icon: Mail, permission: "clients.view" },
      { label: "E-mail", url: "/admin_ben/email", icon: Send, permission: "clients.view" },
      { label: "Avis clients", url: "/admin_ben/reviews", icon: Star, permission: "reviews.view" },
    ],
  },
  {
    title: "Boutique",
    items: [
      {
        label: "Produits",
        url: "/admin_ben/products",
        icon: Package,
        permission: "products.view",
        items: [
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
        icon: Palette,
        permission: "appearance.view",
        items: [
          { label: "Header", url: "/admin_ben/apparence/header" },
          { label: "Footer", url: "/admin_ben/apparence/footer" },
          { label: "Media", url: "/admin_ben/apparence/media" },
          { label: "Page builder", url: "/admin_ben/page-builder" },
        ],
      },
      {
        label: "Livraison",
        url: "/admin_ben/livraison",
        icon: Truck,
        permission: "settings.view",
        items: [
          { label: "Transporteurs", url: "/admin_ben/livraison/transporteurs" },
          { label: "Préférences", url: "/admin_ben/livraison/preferences" },
          { label: "Poids des produits", url: "/admin_ben/livraison/poids" },
        ],
      },
      {
        label: "International",
        url: "/admin_ben/international",
        icon: Globe,
        permission: "settings.view",
        items: [
          { label: "Localisation", url: "/admin_ben/international/localisation" },
          { label: "Zones géographiques", url: "/admin_ben/international/zones" },
          { label: "Taxes", url: "/admin_ben/international/taxes" },
          { label: "Traductions", url: "/admin_ben/international/traductions" },
        ],
      },
    ],
  },
  {
    title: "Réglages",
    items: [
      { label: "Modules", url: "/admin_ben/modules", icon: Blocks, permission: "modules.view" },
      { label: "Utilisateurs", url: "/admin_ben/users", icon: UserCog, permission: "users.view" },
      { label: "Journal d’activité", url: "/admin_ben/journal", icon: Clock, permission: "activity.view" },
      {
        label: "Paramètres",
        url: "/admin_ben/settings",
        icon: Settings,
        permission: "settings.view",
        items: [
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
    ],
  },
];

export function AdminShell({ children, user, agentName }: AdminShellProps) {
  const pathname = usePathname();
  const isAgentPage = pathname === "/admin_ben/agent";
  const [showMobileNavigation, setShowMobileNavigation] = useState(false);
  const [showAgentAdminMenu, setShowAgentAdminMenu] = useState(true);
  const displayName =
    `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() ||
    user.username?.trim() ||
    user.email;

  const permissions = useMemo(() => user.permissions ?? [], [user.permissions]);
  const requiredPermission = permissionForPath(pathname);
  const hasAccess = can(permissions, requiredPermission);

  const navigationMarkup = useMemo(
    () => (
      <AdminSidebar
        groups={NAV_GROUPS.map((group) => ({ ...group, items: group.items.filter((item) => can(permissions, item.permission)) }))}
        pathname={pathname}
        userName={displayName}
        userDetail={user.email}
        onNavigate={() => setShowMobileNavigation(false)}
      />
    ),
    [pathname, permissions, displayName, user.email],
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
      userMenu={<AdminUserMenu name={displayName} detail={user.email} />}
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
          ) : pathname === "/admin_ben/analytics" ? (
            // The globe and the heat maps take the whole width.
            <div className="p-3">{children}</div>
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
