"use client";

import type { KeyboardEvent } from "react";

import styles from "./coupon-kind-tabs.module.css";

export type KindTab<Id extends string> = { id: Id; label: string; count: number };

/** Tabs that make it plain which list is shown: the current one is filled, the others are outlined. */
export function CouponKindTabs<Id extends string>({ tabs, selected, onSelect, label }: { tabs: Array<KindTab<Id>>; selected: Id; onSelect: (id: Id) => void; label: string }) {
  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const next = tabs[(index + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
    onSelect(next.id);
    requestAnimationFrame(() => document.getElementById(`kind-tab-${next.id}`)?.focus());
  };

  return (
    <div role="tablist" aria-label={label} className={styles.bar}>
      {tabs.map((tab, index) => (
        <button
          key={tab.id}
          id={`kind-tab-${tab.id}`}
          type="button"
          role="tab"
          aria-selected={tab.id === selected}
          tabIndex={tab.id === selected ? 0 : -1}
          className={styles.tab}
          onClick={() => onSelect(tab.id)}
          onKeyDown={(event) => move(event, index)}
        >
          {tab.label}
          <span className={styles.count}>{tab.count}</span>
        </button>
      ))}
    </div>
  );
}
