"use client";

import { useState } from "react";
import { Flame, Globe2, MonitorPlay } from "lucide-react";

import { useAdminSession } from "@/components/admin/admin-session";
import { pmFonts } from "../products/fonts";
import { HeatmapView } from "./heatmap-view";
import { LiveView } from "./live-view";
import { ReplayView } from "./replay-view";
import styles from "./analytics.module.css";

const TABS = [
  { key: "live", label: "En direct", icon: Globe2 },
  { key: "heatmap", label: "Carte de chaleur", icon: Flame },
  { key: "replays", label: "Écrans des visiteurs", icon: MonitorPlay },
] as const;

export default function AnalyticsPage() {
  const { permissions } = useAdminSession();
  const canReplay = permissions.includes("clients.view");
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("live");
  const [visit, setVisit] = useState<string | null>(null);

  return (
    <div className={`${styles.page} ${pmFonts}`}>
      <header className={styles.head}>
        <h1>Analyses</h1>
        <nav className={styles.tabs} aria-label="Vues">
          {TABS.filter((item) => item.key !== "replays" || canReplay).map((item) => (
            <button key={item.key} type="button" aria-current={tab === item.key ? "page" : undefined} onClick={() => setTab(item.key)}>
              <item.icon aria-hidden="true" />
              {item.label}
            </button>
          ))}
        </nav>
      </header>
      {tab === "live" ? <LiveView canReplay={canReplay} onWatch={(id) => { setVisit(id); setTab("replays"); }} /> : null}
      {tab === "heatmap" ? <HeatmapView /> : null}
      {tab === "replays" ? <ReplayView selected={visit} onSelect={setVisit} /> : null}
    </div>
  );
}
