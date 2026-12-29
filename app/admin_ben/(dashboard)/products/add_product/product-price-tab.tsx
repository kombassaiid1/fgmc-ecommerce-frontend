"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Pencil, Plus, Trash2 } from "lucide-react";

import type { SpecificPriceRule } from "@/lib/api/products";
import { resolveSpecificPrice } from "@/lib/specific-pricing";
import { Modal } from "../modal";

type Draft = Omit<SpecificPriceRule, "id"> & { id: string | null };

const NEW_RULE: Draft = {
  id: null, currency: "all", country: "all", group: "all", customer: "all", fromDate: "", toDate: "",
  fromQuantity: 1, leaveInitialPrice: true, fixedPrice: "", discount: "", discountType: "percent", taxIncluded: true,
};

const COUNTRIES = [{ value: "all", label: "Tous les pays" }, { value: "TN", label: "Tunisie" }, { value: "FR", label: "France" }];
const GROUPS = [{ value: "all", label: "Tous les groupes" }, { value: "customer", label: "Client" }, { value: "professional", label: "Professionnel" }];
const CURRENCIES = [{ value: "all", label: "Toutes les devises" }, { value: "EUR", label: "Euro (€)" }];

const euros = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const day = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString("fr-FR");
/** Digits and one decimal separator; a French comma is accepted. */
const amount = (value: string) => value.replace(/,/g, ".").replace(/[^0-9.]/g, "");
const labelOf = (options: Array<{ value: string; label: string }>, value: string) =>
  options.find((option) => option.value === value)?.label ?? value;

/** What the rule sells the product at, its conditions being met. */
function priceWith(rule: Draft, priceHt: number, taxRate: number) {
  return resolveSpecificPrice(
    [{ ...rule, id: rule.id ?? undefined, currency: "all", country: "all", group: "all", customer: "all", fromDate: "", toDate: "", fromQuantity: 1 }],
    priceHt,
    taxRate,
  ).saleTtc;
}

/** The shop only applies rules open to everyone (see lib/specific-pricing.ts). */
const ignoredByShop = (rule: Draft | SpecificPriceRule) =>
  !["all", "TN"].includes(rule.country) || rule.group !== "all" || rule.customer !== "all";

function titleOf(rule: SpecificPriceRule) {
  const parts: string[] = [];
  if (!rule.leaveInitialPrice && Number(rule.fixedPrice) > 0) parts.push(`Prix fixe ${euros.format(Number(rule.fixedPrice))} HT`);
  if (Number(rule.discount) > 0) {
    parts.push(
      rule.discountType === "percent"
        ? `Remise de ${Number(rule.discount)} %`
        : `Remise de ${euros.format(Number(rule.discount))} ${rule.taxIncluded ? "TTC" : "HT"}`,
    );
  }
  return parts.join(" + ") || "Aucune remise";
}

function conditionsOf(rule: SpecificPriceRule) {
  const parts = [rule.fromQuantity > 1 ? `Dès ${rule.fromQuantity} unités` : "Dès la 1re unité"];
  if (rule.fromDate && rule.toDate) parts.push(`du ${day(rule.fromDate)} au ${day(rule.toDate)}`);
  else if (rule.fromDate) parts.push(`à partir du ${day(rule.fromDate)}`);
  else if (rule.toDate) parts.push(`jusqu'au ${day(rule.toDate)}`);
  else parts.push("sans limite de date");
  if (rule.currency !== "all") parts.push(labelOf(CURRENCIES, rule.currency));
  if (rule.country !== "all") parts.push(labelOf(COUNTRIES, rule.country));
  if (rule.group !== "all") parts.push(labelOf(GROUPS, rule.group));
  if (rule.customer !== "all") parts.push(`client : ${rule.customer}`);
  return parts.join(" · ");
}

/** « Prix » tab of the product form: selling price, VAT and promotions. */
export function ProductPriceTab({
  price,
  onPriceChange,
  taxId,
  taxes,
  taxRate,
  onTaxChange,
  rules,
  onRulesChange,
  tag,
  onTagChange,
}: {
  /** Price without tax, as typed in the form. */
  price: string;
  onPriceChange: (value: string) => void;
  taxId: string;
  taxes: Array<{ id: string; name: string; rate: number }>;
  taxRate: number;
  onTaxChange: (value: string) => void;
  rules: SpecificPriceRule[];
  onRulesChange: (update: (current: SpecificPriceRule[]) => SpecificPriceRule[]) => void;
  tag: string;
  onTagChange: (value: string) => void;
}) {
  /** Text of the tax-included field while it is being typed. */
  const [ttcTyped, setTtcTyped] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);

  const parsed = Number(price || "0");
  const priceHt = Number.isFinite(parsed) ? parsed : 0;
  const priceTtc = priceHt * (1 + taxRate / 100);

  const onTtcChange = (value: string) => {
    const next = amount(value);
    setTtcTyped(next);
    const ttc = Number(next || "0");
    if (Number.isFinite(ttc)) onPriceChange(String(Number((ttc / (1 + taxRate / 100)).toFixed(6))));
  };

  const add = (
    <button type="button" className="pm-btn is-primary" onClick={() => setDraft(NEW_RULE)}>
      <Plus aria-hidden="true" />
      Ajouter une promotion
    </button>
  );

  return (
    <div className="pe-grid">
      <div className="pe-column">
        <section className="pe-card">
          <h2>Prix de vente</h2>
          {/* Read as a sum: the price without tax, the tax, what the customer pays. */}
          <div className="pe-sum">
            <label className="pm-field">
              <span>Prix HT</span>
              <span className="pe-unit">
                <input
                  type="text"
                  className="pm-input"
                  inputMode="decimal"
                  autoComplete="off"
                  aria-invalid={!Number.isFinite(parsed)}
                  value={price}
                  onFocus={(event) => event.target.select()}
                  onChange={(event) => {
                    setTtcTyped(null);
                    onPriceChange(amount(event.target.value));
                  }}
                />
                <span aria-hidden="true">€</span>
              </span>
            </label>
            <span className="pe-sign" aria-hidden="true">+</span>
            <label className="pm-field">
              <span>TVA</span>
              <select
                className="pm-input"
                value={taxId}
                onChange={(event) => {
                  setTtcTyped(null);
                  onTaxChange(event.target.value);
                }}
              >
                {taxes.length ? null : <option value="">Aucune règle de taxe</option>}
                {taxes.map((tax) => (
                  // Many names already carry the rate: don't print it twice.
                  <option key={tax.id} value={tax.id}>
                    {tax.name.includes(`${tax.rate}%`) ? tax.name : `${tax.name} (${tax.rate}%)`}
                  </option>
                ))}
              </select>
            </label>
            <span className="pe-sign" aria-hidden="true">=</span>
            <label className="pm-field">
              <span>Prix TTC</span>
              <span className="pe-unit">
                <input
                  type="text"
                  className="pm-input pe-total"
                  inputMode="decimal"
                  autoComplete="off"
                  value={ttcTyped ?? priceTtc.toFixed(2)}
                  onFocus={(event) => event.target.select()}
                  onChange={(event) => onTtcChange(event.target.value)}
                  onBlur={() => setTtcTyped(null)}
                />
                <span aria-hidden="true">€</span>
              </span>
            </label>
          </div>
          {Number.isFinite(parsed) ? null : <p className="pm-alert" role="alert">Montant invalide</p>}
          <p className="pm-muted">Saisissez le prix HT ou TTC : l’autre est calculé automatiquement.</p>
        </section>

        <section className="pe-card">
          <div className="pe-card-head">
            <h2>Promotions</h2>
            {rules.length ? add : null}
          </div>
          {rules.length === 0 ? (
            <div className="pe-empty">
              <strong>Aucune promotion sur ce produit</strong>
              <span className="pm-muted">Une remise selon la quantité ou la période.</span>
              {add}
            </div>
          ) : (
            <ul className="pe-rules">
              {rules.map((rule) => {
                const expired = Boolean(rule.toDate) && new Date(`${rule.toDate}T23:59:59`) < new Date();
                return (
                  <li key={rule.id}>
                    <div>
                      <strong>{titleOf(rule)}</strong>
                      {expired ? <span className="pe-flag">Terminée</span> : null}
                      {ignoredByShop(rule) ? <span className="pe-flag is-warning">Non appliquée par la boutique</span> : null}
                      <span className="pm-muted">{conditionsOf(rule)}</span>
                    </div>
                    <strong className="pe-rule-price">{`${euros.format(priceWith(rule, priceHt, taxRate))} TTC`}</strong>
                    <span>
                      <button type="button" className="pm-icon-btn" aria-label={`Modifier : ${titleOf(rule)}`} onClick={() => setDraft(rule)}>
                        <Pencil aria-hidden="true" />
                      </button>
                      <button type="button" className="pm-icon-btn" aria-label={`Supprimer : ${titleOf(rule)}`} onClick={() => onRulesChange((current) => current.filter((item) => item.id !== rule.id))}>
                        <Trash2 aria-hidden="true" />
                      </button>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <div className="pe-column">
        <section className="pe-tag" aria-label="Ce que paie le client" role="status">
          <p className="pe-tag-total">
            <span>Le client paie</span>
            <output>{euros.format(priceTtc)}</output>
          </p>
          <p className="pm-muted">{`${euros.format(priceHt)} HT + ${euros.format(priceTtc - priceHt)} de TVA`}</p>
        </section>

        <section className="pe-card">
          <h2>Étiquette</h2>
          <label className="pm-field">
            <span>Tag (facultatif)</span>
            <input
              type="text"
              className="pm-input"
              autoComplete="off"
              // « - » is what the form saves when there is no tag.
              value={tag === "-" ? "" : tag}
              onChange={(event) => onTagChange(event.target.value)}
            />
          </label>
        </section>
      </div>

      {draft ? (
        <RuleModal
          initial={draft}
          priceHt={priceHt}
          taxRate={taxRate}
          onClose={() => setDraft(null)}
          onSave={(rule) => {
            const id = rule.id ?? globalThis.crypto?.randomUUID?.() ?? `${Date.now()}`;
            const saved: SpecificPriceRule = { ...rule, id };
            onRulesChange((current) => (rule.id ? current.map((item) => (item.id === id ? saved : item)) : [...current, saved]));
            setDraft(null);
          }}
        />
      ) : null}
    </div>
  );
}

function RuleModal({
  initial,
  priceHt,
  taxRate,
  onClose,
  onSave,
}: {
  initial: Draft;
  priceHt: number;
  taxRate: number;
  onClose: () => void;
  onSave: (rule: Draft) => void;
}) {
  const [rule, setRule] = useState(initial);
  // The dialog opens on its close button: start on the discount instead.
  const discountRef = useRef<HTMLInputElement>(null);
  useEffect(() => discountRef.current?.focus(), []);
  const [advanced, setAdvanced] = useState(
    initial.currency !== "all" || initial.country !== "all" || initial.group !== "all" || initial.customer !== "all",
  );
  const set = (patch: Partial<Draft>) => setRule((current) => ({ ...current, ...patch }));

  const percent = rule.discountType === "percent";
  const discount = Number(rule.discount || "0");
  const fixed = !rule.leaveInitialPrice;
  const discountError = !Number.isFinite(discount)
    ? "Montant invalide"
    : percent && discount > 100
      ? "100 % au maximum"
      : undefined;
  const dateError = rule.fromDate && rule.toDate && rule.toDate < rule.fromDate ? "Avant la date de début" : undefined;
  const hasEffect = discount > 0 || (fixed && Number(rule.fixedPrice) > 0);
  const before = priceHt * (1 + taxRate / 100);

  const select = (label: string, value: string, options: Array<{ value: string; label: string }>, onChange: (value: string) => void) => (
    <label className="pm-field">
      <span>{label}</span>
      <select className="pm-input" value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </label>
  );

  return (
    <Modal
      wide
      title={initial.id ? "Modifier la promotion" : "Nouvelle promotion"}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="pm-btn" onClick={onClose}>
            Annuler
          </button>
          <button type="button" className="pm-btn is-primary" disabled={!hasEffect || Boolean(discountError) || Boolean(dateError)} onClick={() => onSave({ ...rule, discount: rule.discount || "0" })}>
            Appliquer
          </button>
        </>
      }
    >
      <div className="pe-rule-form">
        <div className="pm-segments" role="group" aria-label="Type de remise">
          <button type="button" aria-pressed={percent} onClick={() => set({ discountType: "percent" })}>En pourcentage</button>
          <button type="button" aria-pressed={!percent} onClick={() => set({ discountType: "amount" })}>En euros</button>
        </div>

        <div className="pe-pair">
          <label className="pm-field">
            <span>Remise</span>
            <span className="pe-unit">
              <input type="text" className="pm-input" inputMode="decimal" autoComplete="off" ref={discountRef} aria-invalid={Boolean(discountError)} value={rule.discount} onChange={(event) => set({ discount: amount(event.target.value) })} />
              <span aria-hidden="true">{percent ? "%" : "€"}</span>
            </span>
            {discountError ? <small role="alert">{discountError}</small> : null}
          </label>
          {percent ? null : select("Montant retiré", rule.taxIncluded ? "included" : "excluded", [{ label: "TTC", value: "included" }, { label: "HT", value: "excluded" }], (value) => set({ taxIncluded: value === "included" }))}
        </div>

        <div className="pe-triple">
          <label className="pm-field">
            <span>Quantité minimale</span>
            <input type="number" className="pm-input" min={1} value={String(rule.fromQuantity)} onChange={(event) => set({ fromQuantity: Math.max(1, Math.floor(Number(event.target.value)) || 1) })} />
          </label>
          <label className="pm-field">
            <span>Début</span>
            <input type="date" className="pm-input" value={rule.fromDate} onChange={(event) => set({ fromDate: event.target.value })} />
          </label>
          <label className="pm-field">
            <span>Fin</span>
            <input type="date" className="pm-input" aria-invalid={Boolean(dateError)} value={rule.toDate} onChange={(event) => set({ toDate: event.target.value })} />
            {dateError ? <small role="alert">{dateError}</small> : null}
          </label>
        </div>

        <label className="pe-check-line">
          <input type="checkbox" className="pm-check" checked={fixed} onChange={(event) => set({ leaveInitialPrice: !event.target.checked })} />
          Remplacer le prix de base par un prix fixe
        </label>
        {fixed ? (
          <label className="pm-field">
            <span>Prix fixe HT</span>
            <span className="pe-unit">
              <input type="text" className="pm-input" inputMode="decimal" autoComplete="off" value={rule.fixedPrice} onChange={(event) => set({ fixedPrice: amount(event.target.value) })} />
              <span aria-hidden="true">€</span>
            </span>
          </label>
        ) : null}

        <button type="button" className="pm-link pe-more" aria-expanded={advanced} aria-controls="promotion-advanced" onClick={() => setAdvanced((open) => !open)}>
          {advanced ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
          Limiter à un pays, un groupe ou un client
        </button>
        <div id="promotion-advanced" className="pe-pair" hidden={!advanced}>
          {select("Pays", rule.country, COUNTRIES, (value) => set({ country: value }))}
          {select("Groupe", rule.group, GROUPS, (value) => set({ group: value }))}
          {select("Devise", rule.currency, CURRENCIES, (value) => set({ currency: value }))}
          <label className="pm-field">
            <span>Client</span>
            <input type="text" className="pm-input" placeholder="Tous les clients" autoComplete="off" value={rule.customer === "all" ? "" : rule.customer} onChange={(event) => set({ customer: event.target.value || "all" })} />
          </label>
        </div>

        {ignoredByShop(rule) ? (
          <p className="pe-state is-low">La boutique n’applique pas encore les promotions réservées à la France, à un groupe ou à un client.</p>
        ) : null}

        <p className="pe-state is-ok" role="status">
          <span>{`Prix actuel : ${euros.format(before)} TTC`}</span>
          <strong>{`Avec la promotion : ${euros.format(priceWith(rule, priceHt, taxRate))} TTC`}</strong>
        </p>
      </div>
    </Modal>
  );
}
