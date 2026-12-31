"use client";

/** The account button of the top bar and its menu. */
import { DropdownMenu } from "radix-ui";
import { ChevronDown, LogOut } from "lucide-react";

import { pmFonts } from "@/app/admin_ben/(dashboard)/products/fonts";
import "./user-menu.css";

export function AdminUserMenu({ name, detail }: { name: string; detail: string }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]?.toUpperCase()).join("") || "?";

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button type="button" className={`um-trigger ${pmFonts}`} aria-label={`Compte de ${name}`}>
          <span className="um-who">
            <strong>{name}</strong>
            <small>{detail}</small>
          </span>
          <ChevronDown aria-hidden="true" />
          <span className="um-avatar" aria-hidden="true">{initials}</span>
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className={`um-menu ${pmFonts}`} align="end" sideOffset={10}>
          <div className="um-card">
            <span className="um-avatar" aria-hidden="true">{initials}</span>
            <strong>{name}</strong>
            <small>{detail}</small>
          </div>
          <DropdownMenu.Item className="um-item" onSelect={() => window.location.assign("/admin_ben/logout")}>
            <LogOut aria-hidden="true" />
            Se déconnecter
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
