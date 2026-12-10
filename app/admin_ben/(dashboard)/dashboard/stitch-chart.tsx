"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { SeriesPoint } from "@/lib/api/dashboard";
import { formatBucket, formatCompactEuro, formatEuro, formatNumber } from "./format";
import { Trend } from "./ui";
import css from "./dashboard.module.css";

type Metric = "revenue" | "orders";

const HEIGHT = 220;
const LEFT = 48;
const TOP = 12;
const BOTTOM = 26;
const RIGHT = 12;

/** Rounds the top of the axis to 1, 2, 4, 5 or 10 times a power of ten, so the middle tick stays readable. */
function niceMax(value: number, metric: Metric) {
  if (value <= 0) return metric === "revenue" ? 100 : 4;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 4, 5, 10].find((candidate) => candidate * power >= value) ?? 10;
  return metric === "orders" ? Math.max(4, step * power) : step * power;
}

/** A curve with flat tangents at each point: it never swings below zero between two days. */
function curve(points: Array<[number, number]>) {
  return points
    .map(([x, y], index) => {
      if (!index) return `M${x} ${y}`;
      const [px, py] = points[index - 1];
      const middle = (px + x) / 2;
      return `C${middle} ${py} ${middle} ${y} ${x} ${y}`;
    })
    .join(" ");
}

/** The sales line, sewn onto the denim panel; the previous period is the faint dotted seam. */
export function StitchChart({
  series,
  previousSeries,
  totals,
}: {
  series: SeriesPoint[];
  previousSeries: SeriesPoint[];
  totals: Record<Metric, { current: number; previous: number }>;
}) {
  const [metric, setMetric] = useState<Metric>("revenue");
  const [table, setTable] = useState(false);
  const [active, setActive] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const mask = useId();

  useEffect(() => {
    const node = box.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, [table]);

  const format = (value: number) => (metric === "revenue" ? formatEuro(value) : formatNumber(value));
  const max = niceMax(Math.max(0, ...series.map((p) => p[metric]), ...previousSeries.map((p) => p[metric])), metric);
  const plot = Math.max(0, width - LEFT - RIGHT);
  const x = (index: number) => LEFT + (series.length > 1 ? (index / (series.length - 1)) * plot : plot / 2);
  const y = (value: number) => TOP + (1 - value / max) * (HEIGHT - TOP - BOTTOM);
  const points = (rows: SeriesPoint[]) => rows.slice(0, series.length).map((row, index): [number, number] => [x(index), y(row[metric])]);
  const thread = curve(points(series));
  const labelEvery = Math.max(1, Math.ceil(series.length / Math.max(2, Math.floor(plot / 80))));
  const point = active === null ? null : series[active];
  const before = active === null ? null : previousSeries[active];

  const pick = (clientX: number) => {
    const rect = box.current!.getBoundingClientRect();
    const ratio = plot ? (clientX - rect.left - LEFT) / plot : 0;
    setActive(Math.min(series.length - 1, Math.max(0, Math.round(ratio * (series.length - 1)))));
  };

  return (
    <section className={`${css.denim} ${css.wide}`} aria-label="Évolution des ventes">
      <div className={css.heroHead}>
        <div>
          <p className={css.heroLabel}>{metric === "revenue" ? "Chiffre d’affaires de la période" : "Commandes de la période"}</p>
          <p className={css.heroValue}>{format(totals[metric].current)}</p>
          <p className={css.heroTrend}>
            <Trend current={totals[metric].current} previous={totals[metric].previous} />
            {totals[metric].previous > 0 && <span>contre {format(totals[metric].previous)} la période précédente</span>}
          </p>
        </div>
        <div className={css.controls}>
          <div className={css.denimSwitch} role="group" aria-label="Mesure affichée">
            <button type="button" aria-pressed={metric === "revenue"} onClick={() => setMetric("revenue")}>
              Ventes
            </button>
            <button type="button" aria-pressed={metric === "orders"} onClick={() => setMetric("orders")}>
              Commandes
            </button>
          </div>
          <div className={css.denimSwitch}>
            <button type="button" aria-pressed={table} onClick={() => setTable((value) => !value)}>
              Tableau
            </button>
          </div>
        </div>
      </div>

      {table ? (
        <div className={css.tableWrap}>
          <table>
            <thead>
              <tr>
                <th>Période</th>
                <th>Chiffre d’affaires</th>
                <th>Commandes</th>
              </tr>
            </thead>
            <tbody>
              {series.map((row) => (
                <tr key={row.date}>
                  <td>{formatBucket(row.date, true)}</td>
                  <td>{formatEuro(row.revenue)}</td>
                  <td>{formatNumber(row.orders)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <div className={css.legend} aria-hidden="true">
            <span>
              <i />
              Cette période
            </span>
            <span>
              <i />
              Période précédente
            </span>
          </div>
          <div
            ref={box}
            className={css.chart}
            tabIndex={0}
            role="group"
            aria-label="Graphique des ventes, flèches gauche et droite pour parcourir les dates"
            onPointerMove={(event) => pick(event.clientX)}
            onPointerLeave={() => setActive(null)}
            onBlur={() => setActive(null)}
            onKeyDown={(event) => {
              const move = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
              if (!move) return;
              event.preventDefault();
              setActive((index) => Math.min(series.length - 1, Math.max(0, (index ?? series.length) + move)));
            }}
          >
            {width > 0 && (
              <svg width={width} height={HEIGHT} aria-hidden="true">
                {[max, max / 2, 0].map((value) => (
                  <g key={value}>
                    <line className={css.gridLine} x1={LEFT} x2={width - RIGHT} y1={y(value)} y2={y(value)} />
                    <text className={css.axisText} x={0} y={y(value) + 4}>
                      {metric === "revenue" ? formatCompactEuro(value) : formatNumber(value)}
                    </text>
                  </g>
                ))}
                {series.map(
                  (row, index) =>
                    (series.length - 1 - index) % labelEvery === 0 && (
                      <text key={row.date} className={css.axisText} x={x(index)} y={HEIGHT - 4} textAnchor={index === series.length - 1 ? "end" : "middle"}>
                        {formatBucket(row.date)}
                      </text>
                    ),
                )}
                <path className={css.previousLine} d={curve(points(previousSeries))} />
                {/* Remounting on a new line replays the sewing. */}
                <g key={`${metric}:${series[0]?.date}:${series.length}`}>
                  <mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={HEIGHT}>
                    <path className={css.reveal} d={thread} pathLength={1} />
                  </mask>
                  <path className={css.thread} d={thread} mask={`url(#${mask})`} />
                </g>
                {point && active !== null && (
                  <g>
                    <line className={css.crosshair} x1={x(active)} x2={x(active)} y1={TOP} y2={HEIGHT - BOTTOM} />
                    {before && <circle className={css.pointThen} cx={x(active)} cy={y(before[metric])} r="5" />}
                    <circle className={css.pointNow} cx={x(active)} cy={y(point[metric])} r="6" />
                  </g>
                )}
              </svg>
            )}
            {width > 0 && (
              // An HTML element, so that offset-path uses the same pixels as the drawing.
              <div key={thread} className={css.needle} style={{ offsetPath: `path("${thread}")` }} aria-hidden="true">
                <svg width="30" height="30" viewBox="-8 -22 30 30">
                  <path d="M3 -3 L17 -19" />
                  <circle r="5.5" />
                </svg>
              </div>
            )}
            {point && active !== null && (
              <div className={css.tooltip} style={x(active) > width / 2 ? { right: width - x(active) + 12 } : { left: x(active) + 12 }} aria-live="polite">
                <strong>{formatBucket(point.date, true)}</strong>
                <div>
                  <span>Maintenant</span>
                  <b>{format(point[metric])}</b>
                </div>
                {before && (
                  <div>
                    <span>{formatBucket(before.date)}</span>
                    <b>{format(before[metric])}</b>
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
