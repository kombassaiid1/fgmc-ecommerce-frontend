import { useRef, type CSSProperties, type PointerEvent, type ReactNode } from "react";

import styles from "./coupon-ticket.module.css";

export type TicketStatus = "active" | "scheduled" | "expired" | "exhausted" | "disabled" | "draft";

export type CouponTicketProps = {
  /** The value in large type on the stub. */
  face: { big: string; unit: string; caption: string };
  code: string;
  /** Internal name, under the code. */
  name?: string | null;
  /** Short rules, one chip each. */
  conditions?: string[];
  status: TicketStatus;
  statusLabel: string;
  used: number;
  /** Total uses allowed; null when unlimited. */
  max: number | null;
  /** "Jusqu’au 10 janv. 2027". */
  validity: string;
  /** Position in the wall, for the order the tickets are fed in. */
  index?: number;
  /** Makes the whole ticket open something. Left out for a preview. */
  onOpen?: () => void;
  openLabel?: string;
  /** Buttons at the top right (copy, menu). */
  tools?: ReactNode;
  /** Several tickets in one: a pad of tickets underneath. */
  stacked?: boolean;
  /** What the usage line says for a batch ("sur 200 codes"). */
  usageLabel?: string;
  /** A shorter ticket for the form: code, name and use only. */
  compact?: boolean;
  /** `column`: the stub on top, the body below (a tall coupon, for the side preview). */
  layout?: "row" | "column";
};

const ENDED: TicketStatus[] = ["expired", "exhausted", "disabled"];

/**
 * A coupon as a die-cut ticket. It is also the live preview in the form, so it only shows: every action comes
 * from the page, through `onOpen` and `tools`.
 */
export function CouponTicket({ face, code, name, conditions = [], status, statusLabel, used, max, validity, index = 0, onOpen, openLabel, tools, stacked, usageLabel, compact, layout = "row" }: CouponTicketProps) {
  const ratio = max != null && max > 0 ? Math.min(1, used / max) : 0;
  const title = (
    <span className={styles.codeBlock}>
      <span className={styles.code}>{code || "VOTRE-CODE"}</span>
      {name ? <span className={styles.name}>{name}</span> : null}
    </span>
  );

  const ticket = (
    <article className={styles.ticket} style={{ "--i": index } as CSSProperties}>
      <div className={styles.paper} data-ended={ENDED.includes(status)} data-compact={compact ? true : undefined} data-layout={layout}>
        <div className={styles.stub} data-status={status}>
          <span className={styles.big}>
            {/* A new key replays the small pop: the number visibly changes as the form is typed. */}
            <span key={face.big} className={styles.bigNumber} data-long={face.big.length > 4}>
              {face.big}
            </span>
            {face.unit && face.unit !== "offert" ? <span className={styles.bigUnit}>{face.unit}</span> : null}
          </span>
          <span className={styles.caption}>{face.unit === "offert" ? "offert" : face.caption}</span>
        </div>

        <div className={styles.body}>
          <div className={styles.top}>
            {onOpen ? (
              <button type="button" className={styles.open} onClick={onOpen} aria-label={openLabel}>
                {title}
              </button>
            ) : (
              title
            )}
            {tools ? <div className={styles.tools}>{tools}</div> : null}
          </div>

          {conditions.length > 0 ? (
            <ul className={styles.conditions}>
              {conditions.map((condition) => (
                <li key={condition} className={styles.condition}>
                  {condition}
                </li>
              ))}
            </ul>
          ) : null}

          <div className={styles.foot}>
            {max != null ? (
              <div className={styles.thread} role="img" aria-label={`${used} utilisations sur ${max}`}>
                <div className={styles.threadFill} style={{ "--used": `${ratio * 100}%` } as CSSProperties} data-full={ratio >= 1} />
              </div>
            ) : null}
            <div className={styles.usage}>
              <span>
                <strong>{used}</strong>
                {max != null ? ` / ${max}` : ""} {usageLabel ?? (used === 1 ? "utilisation" : "utilisations")}
              </span>
              <span className={styles.state} data-status={status}>
                {statusLabel}
              </span>
            </div>
            <div className={styles.usage}>
              <span>{validity}</span>
            </div>
          </div>
        </div>
      </div>
    </article>
  );

  return stacked ? (
    <div className={styles.pad} style={{ "--i": index } as CSSProperties}>
      {ticket}
    </div>
  ) : (
    ticket
  );
}

/** The grid the tickets hang on. */
export function TicketWall({ children }: { children: ReactNode }) {
  return <div className={`${styles.scope} ${styles.wall}`}>{children}</div>;
}

/** Four figures on one line, cut by stitches. */
export function FigureStrip({ figures }: { figures: Array<{ label: string; value: string }> }) {
  return (
    <div className={`${styles.scope} ${styles.strip}`}>
      {figures.map((figure) => (
        <div key={figure.label} className={styles.figure}>
          <div className={styles.figureValue}>{figure.value}</div>
          <div className={styles.figureLabel}>{figure.label}</div>
        </div>
      ))}
    </div>
  );
}

/** Gives the preview in the form the same variables as the wall. */
export function TicketScope({ children }: { children: ReactNode }) {
  return <div className={styles.scope}>{children}</div>;
}

/**
 * Holds a ticket that leans toward the pointer, with a faint sheen that follows it. Only the pointer moves it,
 * and not at all when motion is reduced (the stylesheet turns the transform off).
 */
export function TiltStage({ children }: { children: ReactNode }) {
  const stage = useRef<HTMLDivElement>(null);
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const node = stage.current;
    if (!node) return;
    const box = node.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    const y = (event.clientY - box.top) / box.height;
    node.style.setProperty("--ry", `${((x - 0.5) * 14).toFixed(2)}deg`);
    node.style.setProperty("--rx", `${((0.5 - y) * 10).toFixed(2)}deg`);
    node.style.setProperty("--mx", `${(x * 100).toFixed(1)}%`);
    node.style.setProperty("--my", `${(y * 100).toFixed(1)}%`);
  };
  const rest = () => {
    const node = stage.current;
    if (!node) return;
    for (const name of ["--rx", "--ry"]) node.style.removeProperty(name);
  };
  return (
    <div className={`${styles.scope} ${styles.stage}`} ref={stage} onPointerMove={move} onPointerLeave={rest}>
      {children}
    </div>
  );
}
