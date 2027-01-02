"use client";

/** The page's two controls, so that no browser-default dropdown or button row is left. */
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";

import styles from "./analytics.module.css";

export type Choice<T> = { value: T; label: string; icon?: ReactNode; hint?: string };

/** A row of choices with a dark pill that slides to the chosen one. */
export function Segmented<T extends string | number>({
  label, options, value, onChange, navigation = false, className = "",
}: { label: string; options: readonly Choice<T>[]; value: T; onChange: (value: T) => void; navigation?: boolean; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const element = box.current;
    const thumb = pill.current;
    if (!element || !thumb) return;
    const place = () => {
      const active = element.querySelector<HTMLElement>("[data-active]");
      if (!active) return;
      thumb.style.width = `${active.offsetWidth}px`;
      thumb.style.transform = `translateX(${active.offsetLeft}px)`;
    };
    place();
    // The slide starts only once the pill is where it belongs.
    const frame = requestAnimationFrame(() => (thumb.dataset.ready = "true"));
    const observer = new ResizeObserver(place);
    observer.observe(element);
    element.querySelectorAll("button").forEach((button) => observer.observe(button));
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [value, options.length]);

  return (
    <div ref={box} className={`${styles.segmented} ${className}`} role={navigation ? "navigation" : "group"} aria-label={label}>
      <span ref={pill} className={styles.pill} aria-hidden="true" />
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            data-active={active || undefined}
            aria-current={navigation && active ? "page" : undefined}
            aria-pressed={navigation ? undefined : active}
            onClick={() => onChange(option.value)}
          >
            {option.icon}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** A dropdown drawn like the rest of the page, usable with the keyboard. */
export function Select<T extends string | number>({
  label, options, value, onChange, icon, up = false,
}: { label: string; options: readonly Choice<T>[]; value: T; onChange: (value: T) => void; icon?: ReactNode; up?: boolean }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const selected = options.findIndex((option) => option.value === value);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => !box.current?.contains(event.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  useEffect(() => {
    if (open) document.getElementById(`${id}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, id]);

  const show = () => {
    setActive(Math.max(0, selected));
    setOpen(true);
  };
  const choose = (index: number) => {
    const option = options[index];
    if (option) onChange(option.value);
    setOpen(false);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (!open) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        show();
      }
      return;
    }
    const moves: Record<string, number> = { ArrowDown: Math.min(options.length - 1, active + 1), ArrowUp: Math.max(0, active - 1), Home: 0, End: options.length - 1 };
    if (event.key in moves) {
      event.preventDefault();
      setActive(moves[event.key]);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose(active);
    } else if (event.key === "Escape" || event.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <div ref={box} className={styles.select}>
      <button
        type="button"
        role="combobox"
        className={styles.trigger}
        aria-label={`${label} : ${options[selected]?.label ?? ""}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        onClick={(event) => {
          event.currentTarget.focus();
          if (open) setOpen(false);
          else show();
        }}
        onKeyDown={onKeyDown}
        onBlur={() => setOpen(false)}
      >
        {icon}
        <span>{options[selected]?.label ?? label}</span>
        <ChevronDown className={styles.chevron} aria-hidden="true" />
      </button>
      {open ? (
        <ul id={`${id}-list`} role="listbox" aria-label={label} className={`${styles.menu} ${up ? styles.menuUp : ""}`} onPointerDown={(event) => event.preventDefault()}>
          {options.map((option, index) => (
            <li
              key={option.value}
              id={`${id}-${index}`}
              role="option"
              aria-selected={index === selected}
              data-highlight={index === active || undefined}
              onPointerEnter={() => setActive(index)}
              onClick={() => choose(index)}
            >
              <span>{option.label}</span>
              {option.hint ? <small>{option.hint}</small> : null}
              <Check aria-hidden="true" />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
