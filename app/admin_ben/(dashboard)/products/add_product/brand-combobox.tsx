"use client";

import { useEffect, useId, useState } from "react";
import { ChevronDown } from "lucide-react";

const plain = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** The product's brand: type to search, arrows and Enter to choose. Styled by ../products-table.css. */
export function BrandCombobox({
  brands,
  value,
  onChange,
  disabled,
}: {
  brands: Array<{ id: string; title: string }>;
  value: string;
  onChange: (brandId: string) => void;
  disabled?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const id = useId();
  const listId = `${id}-list`;

  const selected = brands.find((brand) => brand.id === value);
  const search = plain(query);
  const options = search ? brands.filter((brand) => plain(brand.title).includes(search)) : brands;

  useEffect(() => {
    if (open) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, listId]);

  // Opens on the current brand, so the list does not start back at the top.
  const show = () => {
    if (open) return;
    setActive(Math.max(0, brands.findIndex((brand) => brand.id === value)));
    setOpen(true);
  };

  const close = () => {
    setOpen(false);
    setQuery("");
  };

  const select = (brandId: string) => {
    onChange(brandId);
    close();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) return show();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current) => Math.max(0, Math.min(options.length - 1, current + step)));
    } else if (event.key === "Enter" && open) {
      event.preventDefault();
      if (options[active]) select(options[active].id);
    } else if (event.key === "Escape") {
      close();
    }
  };

  return (
    <div className="pm-field">
      <label htmlFor={id}>Marque</label>
      <div className="pm-combo">
        <input
          id={id}
          type="text"
          role="combobox"
          className="pm-input"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && options[active] ? `${listId}-${active}` : undefined}
          autoComplete="off"
          placeholder={open ? (selected?.title ?? "Rechercher une marque") : brands.length ? "Choisir une marque" : "Aucune marque"}
          disabled={disabled}
          value={open ? query : (selected?.title ?? "")}
          onFocus={show}
          onClick={show}
          onBlur={close}
          onKeyDown={onKeyDown}
          onChange={(event) => {
            setOpen(true);
            setActive(0);
            setQuery(event.target.value);
          }}
        />
        <ChevronDown className="pm-combo-end" aria-hidden="true" />
        {open ? (
          // Keeps the focus in the input while the list is clicked or scrolled.
          <ul id={listId} role="listbox" aria-label="Marques" className="pm-combo-list" onMouseDown={(event) => event.preventDefault()}>
            {options.map((brand, index) => (
              <li
                key={brand.id}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={brand.id === value}
                className={index === active ? "is-active" : undefined}
                onMouseEnter={() => setActive(index)}
                onClick={() => select(brand.id)}
              >
                {brand.title}
              </li>
            ))}
            {options.length === 0 ? <li className="pm-combo-info">Aucune marque trouvée</li> : null}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
