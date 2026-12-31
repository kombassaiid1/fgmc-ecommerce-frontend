"use client";

/**
 * The back office menu: navy cloth, a red thread along the open section, and a box to jump anywhere (Ctrl + K).
 * On a wide screen it folds into a rail of icons (Ctrl + B), and the browser remembers it.
 * Folded, it opens over the page while the mouse is on it.
 */
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, LogOut, PanelLeftClose, PanelLeftOpen, Search, type LucideIcon } from "lucide-react";
import { DropdownMenu } from "radix-ui";

import { pmFonts } from "@/app/admin_ben/(dashboard)/products/fonts";
import "./sidebar.css";

export type SidebarItem = { label: string; url: string; icon: LucideIcon; exact?: boolean; items?: Array<{ label: string; url: string }> };
export type SidebarGroup = { title?: string; items: SidebarItem[] };

const within = (pathname: string, url: string) => pathname === url || pathname.startsWith(`${url}/`);
const plain = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

const STORE = "admin-sidebar";
const CHANGED = "admin-sidebar-change";
/** Below this width the menu is a drawer, which is never folded. */
const WIDE = "(min-width: 48em)";

const isFolded = () => {
  try {
    return localStorage.getItem(STORE) === "mini" && window.matchMedia(WIDE).matches;
  } catch {
    return false;
  }
};
const watchFold = (notify: () => void) => {
  const media = window.matchMedia(WIDE);
  media.addEventListener("change", notify);
  window.addEventListener(CHANGED, notify);
  window.addEventListener("storage", notify);
  return () => {
    media.removeEventListener("change", notify);
    window.removeEventListener(CHANGED, notify);
    window.removeEventListener("storage", notify);
  };
};
const setFolded = (folded: boolean) => {
  try {
    localStorage.setItem(STORE, folded ? "mini" : "full");
  } catch {
    // Private mode: nothing to remember it in.
  }
  window.dispatchEvent(new Event(CHANGED));
};

type Props = { groups: SidebarGroup[]; pathname: string; userName: string; userDetail: string; onNavigate: () => void };

export function AdminSidebar({ groups, pathname, userName, userDetail, onNavigate }: Props) {
  const router = useRouter();
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const folded = useSyncExternalStore(watchFold, isFolded, () => false);
  const [peek, setPeek] = useState(false);
  // Shown as a rail of icons: folded, and the mouse elsewhere.
  const rail = folded && !peek;
  const hoverTimer = useRef<number | undefined>(undefined);
  // A short wait both ways, so that crossing the edge does not make the menu jump.
  const hover = (inside: boolean) => {
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => setPeek(inside), inside ? 100 : 220);
  };
  useEffect(() => () => window.clearTimeout(hoverTimer.current), []);

  // Set when the search icon of the rail is pressed: the box takes the focus once it is there.
  const wantsSearch = useRef(false);

  const openSearch = useCallback(() => {
    if (!isFolded()) {
      search.current?.focus();
      return;
    }
    wantsSearch.current = true;
    setFolded(false);
  }, []);

  // The frame reads its menu width from a variable on the page itself.
  useEffect(() => {
    document.documentElement.classList.toggle("ash-mini", folded);
    if (!folded && wantsSearch.current) {
      wantsSearch.current = false;
      search.current?.focus();
    }
    return () => document.documentElement.classList.remove("ash-mini");
  }, [folded]);

  const isActive = (item: SidebarItem) => (item.exact ? pathname === item.url : within(pathname, item.url) || Boolean(item.items?.some((child) => within(pathname, child.url))));
  const current = groups.flatMap((group) => group.items).find(isActive)?.url ?? null;
  // The section of the page shown is open; a click on an arrow opens another until the page changes.
  const [opened, setOpened] = useState({ path: pathname, url: current });
  if (opened.path !== pathname) setOpened({ path: pathname, url: current });

  const wanted = plain(query.trim());
  const found = wanted
    ? groups.flatMap((group) => group.items).flatMap((item) => [
        { label: item.label, url: item.url, icon: item.icon, parent: "" },
        ...(item.items ?? []).map((child) => ({ ...child, icon: item.icon, parent: item.label })),
      ]).filter((entry) => plain(`${entry.parent} ${entry.label}`).includes(wanted))
    : [];

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const key = event.key.toLowerCase();
      if (key === "k") {
        event.preventDefault();
        openSearch();
      }
      // In a text field Ctrl + B means bold.
      if (key === "b" && !(event.target as HTMLElement).closest?.("input, textarea, [contenteditable]")) {
        event.preventDefault();
        setFolded(!isFolded());
      }
    };
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, [openSearch]);

  const go = () => {
    setQuery("");
    onNavigate();
  };
  const initials = userName.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]?.toUpperCase()).join("");

  return (
    <nav
      className={`ash ${rail ? "is-mini " : ""}${folded && peek ? "is-peek " : ""}${pmFonts}`}
      onPointerEnter={(event) => { if (folded && event.pointerType === "mouse") hover(true); }}
      // Kept open while something is being typed in the jump box.
      onPointerLeave={(event) => { if (event.pointerType === "mouse" && !(query && document.activeElement === search.current)) hover(false); }}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget) && !event.currentTarget.matches(":hover")) setPeek(false); }} aria-label="Menu administration">
      <div className="ash-top">
        {rail ? (
          <button type="button" className="ash-square" aria-label="Aller à une page" title="Aller à… (Ctrl K)" onClick={openSearch}>
            <Search aria-hidden="true" />
          </button>
        ) : (
          <div className="ash-search">
            <Search aria-hidden="true" />
            <input
              ref={search}
              type="search"
              aria-label="Aller à une page"
              placeholder="Aller à…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") setQuery("");
                if (event.key === "Enter" && found[0]) {
                  router.push(found[0].url);
                  go();
                }
              }}
            />
            {query ? null : <kbd aria-hidden="true">Ctrl K</kbd>}
          </div>
        )}
        <button type="button" className="ash-square ash-fold-button" aria-label={folded ? "Ouvrir le menu" : "Réduire le menu"} title={folded ? "Ouvrir le menu (Ctrl B)" : "Réduire le menu (Ctrl B)"} onClick={() => setFolded(!folded)}>
          {folded ? <PanelLeftOpen aria-hidden="true" /> : <PanelLeftClose aria-hidden="true" />}
        </button>
      </div>

      <div className="ash-scroll">
        {wanted && !rail ? (
          <ul className="ash-results">
            {found.map((entry, index) => (
              <li key={entry.url}>
                <Link href={entry.url} className={index === 0 ? "ash-link is-first" : "ash-link"} onClick={go}>
                  <entry.icon aria-hidden="true" />
                  <span>
                    {entry.label}
                    {entry.parent ? <small>{entry.parent}</small> : null}
                  </span>
                </Link>
              </li>
            ))}
            {found.length === 0 ? <li className="ash-none">Aucune page de ce nom.</li> : null}
          </ul>
        ) : (
          groups.map((group, position) =>
            group.items.length ? (
              <section key={group.title ?? position}>
                {group.title ? <h2>{group.title}</h2> : null}
                <ul>
                  {group.items.map((item) => {
                    const active = isActive(item);
                    const open = Boolean(item.items) && opened.url === item.url;
                    // With a child shown, the child carries the highlight, not its parent.
                    const childShown = Boolean(item.items?.some((child) => within(pathname, child.url)));
                    const selected = item.items?.findIndex((child) => within(pathname, child.url)) ?? -1;
                    // In the rail a section with pages opens them beside its icon.
                    if (rail) {
                      return (
                        <li key={item.url}>
                          <div className={["ash-row", active && "is-active"].filter(Boolean).join(" ")}>
                            {item.items ? (
                              <DropdownMenu.Root>
                                <DropdownMenu.Trigger asChild>
                                  <button type="button" className="ash-link" aria-label={item.label} title={item.label}>
                                    <item.icon aria-hidden="true" />
                                  </button>
                                </DropdownMenu.Trigger>
                                <DropdownMenu.Portal>
                                  <DropdownMenu.Content className={`ash-flyout ${pmFonts}`} side="right" align="start" sideOffset={16}>
                                    <DropdownMenu.Label>{item.label}</DropdownMenu.Label>
                                    {[{ label: "Vue d’ensemble", url: item.url }, ...item.items].map((child) => (
                                      <DropdownMenu.Item key={child.url} asChild>
                                        <Link href={child.url} aria-current={pathname === child.url ? "page" : undefined} onClick={go}>{child.label}</Link>
                                      </DropdownMenu.Item>
                                    ))}
                                  </DropdownMenu.Content>
                                </DropdownMenu.Portal>
                              </DropdownMenu.Root>
                            ) : (
                              <Link href={item.url} className="ash-link" aria-label={item.label} title={item.label} aria-current={active ? "page" : undefined} onClick={go}>
                                <item.icon aria-hidden="true" />
                              </Link>
                            )}
                          </div>
                        </li>
                      );
                    }
                    return (
                      <li key={item.url}>
                        <div className={["ash-row", active && (childShown ? "is-parent" : "is-active")].filter(Boolean).join(" ")}>
                          <Link href={item.url} className="ash-link" aria-current={active && !childShown ? "page" : undefined} onClick={go}>
                            <item.icon aria-hidden="true" />
                            <span>{item.label}</span>
                          </Link>
                          {item.items ? (
                            <button type="button" className="ash-toggle" aria-expanded={open} aria-label={`${open ? "Fermer" : "Ouvrir"} ${item.label}`} onClick={() => setOpened({ path: pathname, url: open ? null : item.url })}>
                              <ChevronDown aria-hidden="true" />
                            </button>
                          ) : null}
                        </div>
                        {item.items ? (
                          <div className="ash-fold" data-open={open || undefined} inert={!open}>
                            <ul>
                              {item.items.map((child, index) => (
                                <li key={child.url} data-sewn={index <= selected || undefined}>
                                  <Link href={child.url} aria-current={index === selected ? "page" : undefined} onClick={go}>{child.label}</Link>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null,
          )
        )}
      </div>

      <div className="ash-user">
        <span className="ash-avatar" aria-hidden="true">{initials || "?"}</span>
        <span className="ash-who">
          <strong>{userName}</strong>
          <small>{userDetail}</small>
        </span>
        {/* A full page load: signing out is a request to the server, not a page of the app. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/admin_ben/logout" aria-label="Se déconnecter" title="Se déconnecter">
          <LogOut aria-hidden="true" />
        </a>
      </div>
    </nav>
  );
}
