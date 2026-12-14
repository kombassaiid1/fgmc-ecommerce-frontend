"use client";

import { useEffect } from "react";
import { create } from "zustand";

type EditTarget = { href: string; label: string; permission: string };

/** What the admin bar's « Modifier » button points to: set by the page on screen. */
export const useEditTarget = create<{ target: EditTarget | null }>(() => ({ target: null }));

/** Put on a storefront page that has an editor in the admin. Draws nothing. */
export function AdminEditTarget({ href, label, permission }: EditTarget) {
  useEffect(() => {
    useEditTarget.setState({ target: { href, label, permission } });
    return () => useEditTarget.setState({ target: null });
  }, [href, label, permission]);
  return null;
}
