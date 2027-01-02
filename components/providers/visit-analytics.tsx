"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

import { startAnalytics } from "@/lib/analytics/tracker";

/** Feeds the back office's « Analyses » page. Renders nothing. */
export function VisitAnalytics() {
  const inBackOffice = usePathname().startsWith("/admin_ben");

  useEffect(() => {
    if (inBackOffice) return;
    return startAnalytics();
  }, [inBackOffice]);

  return null;
}
