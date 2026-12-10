import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import css from "./dashboard.module.css";

export function Card({
  title,
  id,
  href,
  hrefLabel = "Voir tout",
  actions,
  className = "",
  children,
}: {
  title: string;
  id?: string;
  href?: string;
  hrefLabel?: string;
  actions?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className={`${css.card} ${className}`}>
      <header className={css.cardHead}>
        <h2 className={css.cardTitle}>{title}</h2>
        {actions}
        {href && (
          <Link href={href} className={css.more}>
            {hrefLabel}
            <span className={css.srOnly}> : {title}</span>
          </Link>
        )}
      </header>
      {children}
    </section>
  );
}

export function Empty({ icon: Icon, children }: { icon: LucideIcon; children: React.ReactNode }) {
  return (
    <div className={css.empty}>
      <Icon size={24} aria-hidden="true" />
      <p>{children}</p>
    </div>
  );
}

/** Change against the previous period. `lowerIsBetter` flips what counts as good. */
export function Trend({ current, previous, lowerIsBetter = false }: { current: number; previous: number; lowerIsBetter?: boolean }) {
  if (!previous) return <span className={css.note}>Rien à comparer</span>;
  const change = ((current - previous) / previous) * 100;
  const flat = Math.abs(change) < 0.05;
  const good = lowerIsBetter ? change < 0 : change > 0;
  const Icon = flat ? Minus : change > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={`${css.trend} ${flat ? css.flat : good ? css.good : css.bad}`}>
      <Icon size={14} aria-hidden="true" />
      {change > 0 ? "+" : ""}
      {change.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %
    </span>
  );
}

export function Thumb({ src }: { src: string | null }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" width={38} height={38} loading="lazy" className={css.thumb} />
  ) : (
    <span className={css.thumb} aria-hidden="true" />
  );
}

export function StateTag({ name, color }: { name: string; color: string }) {
  return (
    <span className={css.tag} title={name}>
      <i style={{ background: color }} aria-hidden="true" />
      <span className={css.truncate}>{name}</span>
    </span>
  );
}
