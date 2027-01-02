"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Monitor, PlayCircle, Smartphone, Tablet } from "lucide-react";

import { analyticsApi, type Tally, type Visit } from "@/lib/api/analytics";
import { count, countryName, DEVICE_LABELS, duration, euro, pathLabel, place } from "./format";
import styles from "./analytics.module.css";

const LiveGlobe = dynamic(() => import("./globe"), { ssr: false, loading: () => <p className={`${styles.globeArea} ${styles.globeLoading}`}>Chargement de la Terre…</p> });

const DEVICE_ICONS = { desktop: Monitor, tablet: Tablet, mobile: Smartphone };
const PERIODS = [
  { days: 1, label: "24 h" },
  { days: 7, label: "7 jours" },
  { days: 30, label: "30 jours" },
];

function Bars({ title, data, label = (name: string) => name }: { title: string; data: Tally; label?: (name: string) => string }) {
  const max = Math.max(1, ...data.map((row) => row.count));
  return (
    <section className={styles.panel}>
      <h3>{title}</h3>
      {data.length === 0 ? <p className={styles.empty}>Rien sur cette période.</p> : null}
      <ul className={styles.bars}>
        {data.slice(0, 5).map((row) => (
          <li key={row.name}>
            <i style={{ width: `${(row.count / max) * 100}%` }} aria-hidden="true" />
            <span title={label(row.name)}>{label(row.name)}</span>
            <strong>{count.format(row.count)}</strong>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function LiveView({ onWatch, canReplay }: { onWatch: (id: string) => void; canReplay: boolean }) {
  const [days, setDays] = useState(7);
  const [focus, setFocus] = useState<Visit | null>(null);
  const live = useQuery({ queryKey: ["analytics", "live"], queryFn: analyticsApi.live, refetchInterval: 4000 });
  const overview = useQuery({ queryKey: ["analytics", "overview", days], queryFn: () => analyticsApi.overview(days), refetchInterval: 30_000, placeholderData: keepPreviousData });

  const visitors = live.data?.visitors ?? [];
  const carts = live.data?.carts ?? [];
  const minutes = live.data?.minutes ?? [];
  const peak = Math.max(1, ...minutes);
  const value = carts.reduce((sum, cart) => sum + cart.total, 0);
  const now = live.dataUpdatedAt;

  const figure = (number: number | undefined) => (number === undefined ? "—" : count.format(number));

  return (
    <div className={styles.stack}>
      {live.error ? <p role="alert" className={styles.error}>{live.error.message}</p> : null}

      <dl className={styles.kpis}>
        <div>
          <dt><span className={styles.pulse} aria-hidden="true" />En ligne</dt>
          <dd aria-live="polite">{figure(live.data && visitors.length)}</dd>
        </div>
        <div><dt>Paniers actifs</dt><dd>{figure(live.data && carts.length)}<small>{euro.format(value)}</small></dd></div>
        <div><dt>Visites aujourd’hui</dt><dd>{figure(live.data?.today.visits)}</dd></div>
        <div><dt>Pages vues aujourd’hui</dt><dd>{figure(live.data?.today.pageViews)}</dd></div>
        <div className={styles.spark}>
          <dt>Pages vues, 30 dernières minutes</dt>
          <div role="img" aria-label={`Pages vues par minute sur 30 minutes, maximum ${peak}`}>
            {minutes.map((views, index) => <i key={index} title={`${views} page(s), il y a ${29 - index} min`} style={{ height: `${Math.max(6, (views / peak) * 100)}%`, opacity: views ? 1 : 0.25 }} />)}
          </div>
        </div>
      </dl>

      <div className={styles.mission}>
        <LiveGlobe visitors={visitors} places={overview.data?.places ?? []} focus={focus} />

        <div className={styles.rail}>
          <section className={styles.panel} aria-label="Visiteurs en ligne">
            <header className={styles.panelHead}><h2>Sur la boutique</h2><span className={styles.count}>{visitors.length}</span></header>
            <div className={styles.scroll}>
              {live.data && visitors.length === 0 ? <p className={styles.empty}>Personne pour le moment.</p> : null}
              <ul className={styles.visitors}>
                {visitors.map((visit) => {
                  const Icon = DEVICE_ICONS[visit.device];
                  return (
                    <li key={visit.id} className={focus?.id === visit.id ? styles.focused : undefined}>
                      <button type="button" className={styles.visit} aria-pressed={focus?.id === visit.id} onClick={() => setFocus(focus?.id === visit.id ? null : visit)} title={`${place(visit)} · ${DEVICE_LABELS[visit.device]} · ${visit.pageViews} page(s)`}>
                        <span className={styles.code}>{visit.country ?? "??"}</span>
                        <span className={styles.two}>
                          <strong>{pathLabel(visit.currentPath)}</strong>
                          <small>{visit.city ?? countryName(visit.country)} · {visit.source} · {duration((now - new Date(visit.startedAt).getTime()) / 1000)}</small>
                        </span>
                        <Icon size={13} aria-label={DEVICE_LABELS[visit.device]} />
                      </button>
                      {canReplay && visit.replayBytes > 0 ? (
                        <button type="button" className={styles.watch} onClick={() => onWatch(visit.id)} aria-label={`Voir l’écran du visiteur de ${place(visit)}`} title="Voir son écran">
                          <PlayCircle aria-hidden="true" />
                        </button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>

          <section className={styles.panel} aria-label="Paniers actifs">
            <header className={styles.panelHead}><h2 title="Modifiés il y a moins de 30 minutes, sans commande">Paniers actifs</h2><span className={styles.count}>{carts.length}</span></header>
            <div className={styles.scroll}>
              {live.data && carts.length === 0 ? <p className={styles.empty}>Aucun panier en cours.</p> : null}
              <ul className={styles.carts}>
                {carts.map((cart) => (
                  <li key={cart.id}>
                    <Link href={`/admin_ben/orders/paniers/${cart.id}`}>
                      <span className={styles.thumbs}>
                        {cart.items.slice(0, 2).map((item, index) =>
                          // eslint-disable-next-line @next/next/no-img-element
                          item.image ? <img key={index} src={item.image} alt="" title={`${item.quantity} × ${item.title}`} width={26} height={26} loading="lazy" /> : <span key={index} title={item.title} />,
                        )}
                      </span>
                      <span className={styles.two}>
                        <strong>{cart.name || `Panier n° ${cart.number}`}</strong>
                        <small>{cart.itemCount} article{cart.itemCount > 1 ? "s" : ""} · il y a {duration((now - new Date(cart.updatedAt).getTime()) / 1000)}</small>
                      </span>
                      <b>{euro.format(cart.total)}</b>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </div>
      </div>

      <div className={styles.periodRow}>
        <h2>D’où viennent vos visiteurs</h2>
        {overview.data ? (
          <p>
            <strong>{count.format(overview.data.visitors)}</strong> visiteurs · <strong>{count.format(overview.data.visits)}</strong> visites · durée moyenne <strong>{duration(overview.data.averageSeconds)}</strong> · <strong>{overview.data.bounceRate} %</strong> ne voient qu’une page
          </p>
        ) : <p />}
        <div className={styles.segmented} role="group" aria-label="Période">
          {PERIODS.map((period) => (
            <button key={period.days} type="button" aria-pressed={days === period.days} onClick={() => setDays(period.days)}>{period.label}</button>
          ))}
        </div>
      </div>
      {overview.data ? (
        <div className={styles.grid}>
          <Bars title="Pays" data={overview.data.countries} label={countryName} />
          <Bars title="Provenance" data={overview.data.sources} />
          <Bars title="Pages d’arrivée" data={overview.data.entryPages} label={pathLabel} />
          <Bars title="Appareils" data={overview.data.devices} label={(name) => DEVICE_LABELS[name as keyof typeof DEVICE_LABELS] ?? name} />
          {overview.data.campaigns.length ? <Bars title="Campagnes" data={overview.data.campaigns} /> : null}
        </div>
      ) : overview.error ? <p role="alert" className={styles.error}>{overview.error.message}</p> : <p className={styles.empty}>Chargement…</p>}
    </div>
  );
}
