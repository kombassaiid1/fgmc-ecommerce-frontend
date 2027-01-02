"use client";

/** Where visitors come from, read as their journey: country, then source, then first page, then device. */
import type { ReactNode } from "react";
import { ChevronRight, FileText, Link2, MapPin, Megaphone, Monitor, Search, Share2, Smartphone, Tablet } from "lucide-react";

import type { Overview, Tally } from "@/lib/api/analytics";
import { count, countryName, DEVICE_LABELS, pathLabel } from "./format";
import styles from "./analytics.module.css";

type Part = { key: string; label: string; count: number; share: number; rest?: boolean };

const SEARCH = /google|bing|yahoo|duckduckgo|qwant|ecosia/i;
const SOCIAL = /facebook|instagram|tiktok|youtube|whatsapp|linkedin|pinterest|twitter|snapchat/i;

/** The three biggest, then everything else, so that a bar always adds up to all the visits. */
function parts(data: Tally, total: number, label: (name: string) => string): Part[] {
  const top: Part[] = data.slice(0, 3).map((row) => ({ key: row.name, label: label(row.name), count: row.count, share: row.count / total }));
  const left = total - top.reduce((sum, part) => sum + part.count, 0);
  // Nothing more in the list: what is missing could not be identified.
  if (left > 0) top.push({ key: "__rest", label: data.length > 3 ? "Autres" : "Inconnu", count: left, share: left / total, rest: true });
  return top;
}

const percent = (share: number) => `${Math.round(share * 100)} %`;

function Step({ caption, items, icon }: { caption: string; items: Part[]; icon: (first: Part | undefined) => ReactNode }) {
  const first = items.find((part) => !part.rest);
  return (
    <li className={styles.step}>
      <h3>{caption}</h3>
      <div className={styles.answer}>
        <span className={styles.badge} aria-hidden="true">{icon(first)}</span>
        <strong title={first?.label}>{first?.label ?? "Inconnu"}</strong>
        <b>{first ? percent(first.share) : "—"}</b>
      </div>
      <div className={styles.ribbon} aria-hidden="true">
        {items.map((part, index) => <i key={part.key} data-rank={part.rest ? "rest" : index} style={{ flexGrow: part.count }} />)}
      </div>
      <ul className={styles.legendList}>
        {items.map((part, index) => (
          <li key={part.key} title={`${part.label} : ${count.format(part.count)} visite${part.count > 1 ? "s" : ""}`}>
            <i data-rank={part.rest ? "rest" : index} aria-hidden="true" />
            <span>{part.label}</span>
            <em>{percent(part.share)}</em>
          </li>
        ))}
      </ul>
    </li>
  );
}

export function Journey({ data }: { data: Overview }) {
  if (!data.visits) return <p className={styles.empty}>Aucune visite sur cette période.</p>;
  const total = data.visits;
  return (
    <>
      <ol className={styles.journey}>
        <Step caption="Ils viennent de" items={parts(data.countries, total, countryName)} icon={(first) => (first ? <span>{first.key}</span> : <MapPin />)} />
        <ChevronRight className={styles.arrow} aria-hidden="true" />
        <Step
          caption="Arrivés par"
          items={parts(data.sources, total, (name) => name)}
          icon={(first) => (SEARCH.test(first?.key ?? "") ? <Search /> : SOCIAL.test(first?.key ?? "") ? <Share2 /> : <Link2 />)}
        />
        <ChevronRight className={styles.arrow} aria-hidden="true" />
        <Step caption="Sur la page" items={parts(data.entryPages, total, pathLabel)} icon={() => <FileText />} />
        <ChevronRight className={styles.arrow} aria-hidden="true" />
        <Step
          caption="Avec un"
          items={parts(data.devices, total, (name) => DEVICE_LABELS[name as keyof typeof DEVICE_LABELS] ?? name)}
          icon={(first) => (first?.key === "mobile" ? <Smartphone /> : first?.key === "tablet" ? <Tablet /> : <Monitor />)}
        />
      </ol>
      {data.campaigns.length ? (
        <p className={styles.campaigns}>
          <Megaphone size={14} aria-hidden="true" />
          {data.campaigns.slice(0, 5).map((campaign) => <span key={campaign.name}>{campaign.name} <b>{count.format(campaign.count)}</b></span>)}
        </p>
      ) : null}
    </>
  );
}
