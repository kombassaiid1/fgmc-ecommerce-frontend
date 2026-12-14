"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  LogOut,
  Mail,
  Package,
  Paintbrush,
  Pencil,
  Plus,
  Settings,
  ShoppingBag,
  Users,
  type LucideIcon,
} from "lucide-react";

import { can } from "@/lib/permissions";
import { useEditTarget } from "./admin-edit-target";
import "./admin-bar.css";

const LINKS: Array<{ label: string; href: string; icon: LucideIcon; permission: string }> = [
  { label: "Tableau de bord", href: "/admin_ben", icon: LayoutDashboard, permission: "dashboard.view" },
  { label: "Commandes", href: "/admin_ben/orders", icon: ShoppingBag, permission: "orders.view" },
  { label: "Produits", href: "/admin_ben/products", icon: Package, permission: "products.view" },
  { label: "Nouveau produit", href: "/admin_ben/products/add_product", icon: Plus, permission: "products.edit" },
  { label: "Clients", href: "/admin_ben/clients", icon: Users, permission: "clients.view" },
  { label: "Messages", href: "/admin_ben/messages", icon: Mail, permission: "clients.view" },
  { label: "Apparence", href: "/admin_ben/apparence", icon: Paintbrush, permission: "appearance.view" },
  { label: "Paramètres", href: "/admin_ben/settings", icon: Settings, permission: "settings.view" },
];

/** WordPress-like bar above the storefront, for a signed-in administrator only. */
export function AdminBar({ name, permissions }: { name: string; permissions: string[] }) {
  const pathname = usePathname();
  const target = useEditTarget((state) => state.target);

  // The back office has its own navigation.
  if (pathname.startsWith("/admin_ben")) return null;

  return (
    <>
    {/* Makes the sticky storefront header sit below the bar. */}
    <style>{":root{--admin-bar-height:2.5rem}"}</style>
    <div className="admin-bar-space" aria-hidden="true" />
    <nav className="admin-bar" aria-label="Barre d’administration">
      <ul className="admin-bar__links">
        {LINKS.filter((link) => can(permissions, link.permission)).map(({ label, href, icon: Icon }) => (
          <li key={href}>
            <Link href={href} prefetch={false} className="admin-bar__item" title={label}>
              <Icon size={16} aria-hidden="true" />
              <span className="admin-bar__label">{label}</span>
            </Link>
          </li>
        ))}
        {target && can(permissions, target.permission) ? (
          <li>
            <Link href={target.href} prefetch={false} className="admin-bar__item admin-bar__item--edit" title={target.label}>
              <Pencil size={16} aria-hidden="true" />
              <span className="admin-bar__label">{target.label}</span>
            </Link>
          </li>
        ) : null}
      </ul>
      <div className="admin-bar__account">
        {name ? <span className="admin-bar__name">Bonjour, {name}</span> : null}
        {/* A plain link: nothing may prefetch it, visiting it signs out. */}
        <a href="/admin_ben/logout" className="admin-bar__item" title="Se déconnecter de l’administration">
          <LogOut size={16} aria-hidden="true" />
          <span className="admin-bar__label">Déconnexion</span>
        </a>
      </div>
    </nav>
    </>
  );
}
