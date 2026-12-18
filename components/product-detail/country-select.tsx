"use client";

import { useEffect, useId, useMemo, useRef, useState, type ElementType, type KeyboardEvent } from "react";
import { getCountryCallingCode, type Country } from "react-phone-number-input";
import { PiCaretDownBold as Caret, PiCheckBold as Check, PiGlobeSimpleDuotone as Globe, PiMagnifyingGlassBold as Search } from "react-icons/pi";

type Option = { value?: Country; label: string; divider?: boolean };

type CountrySelectProps = {
  value?: Country;
  options: Option[];
  onChange: (country?: Country) => void;
  iconComponent: ElementType;
  disabled?: boolean;
  readOnly?: boolean;
  "aria-label"?: string;
};

type Entry = { code: Country; name: string; dial: string; haystack: string };

/** Lower case and no accents: « Cote d'Ivoire » is found by « cote », « Éthiopie » by « ethiopie ». */
const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * The country list of the phone field: a button with the flag, opening a list that can be searched
 * by name (« tun ») or by dial code (« 216 » or « +216 »). Plugged into react-phone-number-input as `countrySelectComponent`.
 */
export function CountrySelect({ value, options, onChange, iconComponent: Flag, disabled, readOnly, "aria-label": label = "Pays et indicatif" }: CountrySelectProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const { entries, preferred } = useMemo(() => {
    const all: Entry[] = [];
    let split = 0;
    for (const option of options) {
      if (option.divider) {
        split = all.length;
        continue;
      }
      if (!option.value) continue;
      const dial = getCountryCallingCode(option.value);
      all.push({ code: option.value, name: option.label, dial, haystack: `${plain(option.label)} ${option.value.toLowerCase()}` });
    }
    return { entries: all, preferred: split };
  }, [options]);

  const shown = useMemo(() => {
    const text = plain(query.trim());
    if (!text) return entries;
    const digits = text.replace(/\D/g, "");
    // « +21 », « 216 »: a dial code. Anything with letters: a name or a country code (« tn »).
    if (digits && /^[+\d\s]+$/.test(text)) return entries.filter((entry) => entry.dial.startsWith(digits));
    return entries.filter((entry) => entry.haystack.includes(text));
  }, [entries, query]);

  const selected = entries.find((entry) => entry.code === value);
  const optionId = (index: number) => `${id}-option-${index}`;

  function close() {
    setOpen(false);
    setQuery("");
  }

  function choose(entry: Entry) {
    onChange(entry.code);
    close();
  }

  useEffect(() => {
    if (!open) return;
    setActive(Math.max(0, shown.findIndex((entry) => entry.code === value)));
    search.current?.focus();
    // Opening only: typing must not move the highlight back to the current country.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => setActive(0), [query]);

  useEffect(() => {
    list.current?.querySelector(`[id="${optionId(active)}"]`)?.scrollIntoView({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, open]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) close();
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((index) => Math.min(shown.length - 1, index + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((index) => Math.max(0, index - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (shown[active]) choose(shown[active]);
    } else if (event.key === "Escape") {
      // Closes the list, not the whole quote window behind it.
      event.preventDefault();
      event.stopPropagation();
      close();
      root.current?.querySelector("button")?.focus();
    } else if (event.key === "Tab") {
      close();
    }
  }

  return (
    <div ref={root} className="PhoneInputCountry pd-quote-country">
      <button
        type="button"
        className="pd-quote-cbtn"
        disabled={disabled || readOnly}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-label={selected ? `${label} : ${selected.name}, +${selected.dial}` : label}
        onClick={() => (open ? close() : setOpen(true))}>
        {value ? <Flag aria-hidden="true" country={value} label={selected?.name ?? ""} /> : <Globe className="size-5" aria-hidden="true" />}
        <Caret className="size-3" aria-hidden="true" />
      </button>

      {open ? (
        <div className="pd-quote-picker" onKeyDown={onKeyDown}>
          <label className="pd-quote-search">
            <Search className="size-4" aria-hidden="true" />
            <span className="sr-only">Rechercher un pays ou un indicatif</span>
            <input
              ref={search}
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-controls={`${id}-list`}
              aria-activedescendant={shown.length ? optionId(active) : undefined}
              aria-autocomplete="list"
              autoComplete="off"
              spellCheck={false}
              placeholder="Pays ou indicatif (ex. France, +33)"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          {shown.length === 0 ? (
            <p className="pd-quote-none" role="status">Aucun pays ne correspond à « {query.trim()} ».</p>
          ) : (
            <ul ref={list} id={`${id}-list`} role="listbox" aria-label="Pays">
              {shown.map((entry, index) => (
                <li
                  key={entry.code}
                  id={optionId(index)}
                  role="option"
                  aria-selected={entry.code === value}
                  data-active={index === active || undefined}
                  data-split={!query && index === preferred && preferred > 0 ? "" : undefined}
                  onPointerMove={() => setActive(index)}
                  onClick={() => choose(entry)}>
                  <Flag aria-hidden="true" country={entry.code} label="" />
                  <span className="pd-quote-cname">{entry.name}</span>
                  <span className="pd-quote-cdial">+{entry.dial}</span>
                  {entry.code === value ? <Check className="size-4" aria-hidden="true" /> : <span className="size-4" aria-hidden="true" />}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
