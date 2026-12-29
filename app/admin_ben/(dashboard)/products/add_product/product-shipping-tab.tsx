"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";

import { shippingAdmin, type Carrier, type ProductShippingInput } from "@/lib/api/shipping-admin";

export const EMPTY_PRODUCT_SHIPPING: ProductShippingInput = {
  widthCm: 0,
  heightCm: 0,
  depthCm: 0,
  weightKg: 0,
  deliveryMode: "DEFAULT",
  deliveryInStock: "",
  deliveryOutOfStock: "",
  extraFee: 0,
  carrierIds: [],
};

/** Text fields hold what is typed; the numbers are parsed when the value goes up. */
function NumberField({ label, unit, value, onChange }: { label: string; unit: string; value: number; onChange: (value: number) => void }) {
  const [text, setText] = useState(String(value));
  const [seen, setSeen] = useState(value);
  // A value loaded from the server replaces what is displayed; typing does not.
  if (value !== seen) {
    setSeen(value);
    if (Number(text.replace(",", ".")) !== value) setText(String(value));
  }
  return (
    <label className="pm-field">
      <span>{label}</span>
      <span className="pe-unit">
        <input
          type="text"
          className="pm-input"
          inputMode="decimal"
          autoComplete="off"
          value={text}
          onChange={(event) => {
            const next = event.target.value;
            setText(next);
            const parsed = Number(next.replace(",", "."));
            const clean = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
            setSeen(clean);
            onChange(clean);
          }}
        />
        <span aria-hidden="true">{unit}</span>
      </span>
    </label>
  );
}

const DELIVERY_MODES: Array<{ value: ProductShippingInput["deliveryMode"]; label: string; help: string }> = [
  { value: "NONE", label: "Aucun", help: "Aucun délai affiché" },
  { value: "DEFAULT", label: "Celui du transporteur", help: "Selon le transporteur choisi" },
  { value: "CUSTOM", label: "Propre à ce produit", help: "Vous écrivez le texte" },
];

/** One list of carriers under a box that ticks or unticks all of them. */
function CarrierGroup({ title, carriers, selected, onChange }: { title: string; carriers: Carrier[]; selected: string[]; onChange: (carrierIds: string[]) => void }) {
  if (carriers.length === 0) return null;
  const ids = carriers.map((carrier) => carrier.id);
  const ticked = ids.filter((id) => selected.includes(id)).length;
  // The ticks of the other group are kept as they are.
  const outside = selected.filter((id) => !ids.includes(id));
  return (
    <fieldset className="pe-carriers">
      <legend className="pe-sr">{title}</legend>
      <label className="is-head">
        <input
          type="checkbox"
          className="pm-check"
          checked={ticked === ids.length}
          ref={(node) => {
            if (node) node.indeterminate = ticked > 0 && ticked < ids.length;
          }}
          onChange={() => onChange(ticked === ids.length ? outside : [...outside, ...ids])}
        />
        <strong>{title}</strong>
        <span className={ticked ? "pe-count is-on" : "pe-count"}>
          {ticked}/{ids.length}
        </span>
      </label>
      {carriers.map((carrier) => (
        <label key={carrier.id}>
          <input
            type="checkbox"
            className="pm-check"
            checked={selected.includes(carrier.id)}
            onChange={(event) => onChange(event.target.checked ? [...selected, carrier.id] : selected.filter((id) => id !== carrier.id))}
          />
          <span>{carrier.name}</span>
          {carrier.transitTime ? <small>{carrier.transitTime}</small> : null}
        </label>
      ))}
    </fieldset>
  );
}

/** The Livraison tab of a product, parcel and carriers on the left, delay and fee on the right. The parent saves it with the product. */
export function ProductShippingTab({ value, onChange, loading }: { value: ProductShippingInput; onChange: (value: ProductShippingInput) => void; loading: boolean }) {
  const [carriers, setCarriers] = useState<Carrier[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    shippingAdmin
      .carriers()
      .then((list) => {
        if (!cancelled) setCarriers(list);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Chargement des transporteurs impossible.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const set = <K extends keyof ProductShippingInput>(key: K, next: ProductShippingInput[K]) => onChange({ ...value, [key]: next });
  // The free-delivery offer is told apart by its name: other carriers, such as the shop pickup, can cost nothing too.
  const isFreeOffer = (carrier: Carrier) => /livraison offerte/i.test(carrier.name);

  if (loading) return <p className="pm-muted">Chargement de la livraison…</p>;

  const allowed = carriers?.filter((carrier) => value.carrierIds.includes(carrier.id)).length ?? value.carrierIds.length;

  return (
    <div className="pe-grid">
      <div className="pe-column">
        <section className="pe-card">
          <h2>Dimensions du colis</h2>
          <p className="pm-muted">Elles servent à calculer les frais de livraison.</p>
          <div className="pe-parcel">
            <NumberField label="Largeur" unit="cm" value={value.widthCm} onChange={(n) => set("widthCm", n)} />
            <NumberField label="Hauteur" unit="cm" value={value.heightCm} onChange={(n) => set("heightCm", n)} />
            <NumberField label="Profondeur" unit="cm" value={value.depthCm} onChange={(n) => set("depthCm", n)} />
            <NumberField label="Poids" unit="kg" value={value.weightKg} onChange={(n) => set("weightKg", n)} />
          </div>
        </section>

        <section className="pe-card">
          <h2>Transporteurs disponibles</h2>
          {error ? (
            <p className="pm-alert" role="alert">{error}</p>
          ) : !carriers ? (
            <p className="pm-muted">Chargement des transporteurs…</p>
          ) : carriers.length === 0 ? (
            <div className="pe-empty">
              <strong>Aucun transporteur</strong>
              <Link href="/admin_ben/livraison/transporteurs/nouveau" className="pm-btn">
                <Plus aria-hidden="true" />
                Ajouter un transporteur
              </Link>
            </div>
          ) : (
            <>
              <p className={allowed ? "pe-state is-ok" : "pe-state is-low"} role="status">
                <strong>{allowed ? `${allowed} transporteur${allowed > 1 ? "s" : ""} autorisé${allowed > 1 ? "s" : ""} pour ce produit.` : "Tous les transporteurs sont autorisés."}</strong>
                {allowed ? null : <span>Cochez-en pour limiter le choix.</span>}
              </p>
              <CarrierGroup title="Livraison offerte" carriers={carriers.filter(isFreeOffer)} selected={value.carrierIds} onChange={(ids) => set("carrierIds", ids)} />
              <CarrierGroup title="Autres transporteurs" carriers={carriers.filter((carrier) => !isFreeOffer(carrier))} selected={value.carrierIds} onChange={(ids) => set("carrierIds", ids)} />
            </>
          )}
        </section>
      </div>

      <div className="pe-column">
        <section className="pe-card">
          <h2>Délai de livraison</h2>
          <div className="pe-modes is-stack" role="radiogroup" aria-label="Délai de livraison">
            {DELIVERY_MODES.map(({ value: mode, label, help }) => (
              <label key={mode} className={value.deliveryMode === mode ? "is-on" : undefined}>
                <input type="radio" name="delivery-mode" checked={value.deliveryMode === mode} onChange={() => set("deliveryMode", mode)} />
                <strong>{label}</strong>
                <small>{help}</small>
              </label>
            ))}
          </div>
          {value.deliveryMode === "CUSTOM" ? (
            <>
              <label className="pm-field">
                <span>Quand le produit est en stock</span>
                <input type="text" className="pm-input" autoComplete="off" maxLength={120} placeholder="Livré sous 3 à 4 jours" value={value.deliveryInStock} onChange={(event) => set("deliveryInStock", event.target.value)} />
              </label>
              <label className="pm-field">
                <span>En rupture, si la commande est autorisée</span>
                <input type="text" className="pm-input" autoComplete="off" maxLength={120} placeholder="Livré sous 5 à 7 jours" value={value.deliveryOutOfStock} onChange={(event) => set("deliveryOutOfStock", event.target.value)} />
              </label>
              <p className="pm-muted">Un champ vide n’affiche rien.</p>
            </>
          ) : null}
        </section>

        <section className="pe-card">
          <h2>Frais supplémentaires</h2>
          <NumberField label="Montant par exemplaire" unit="€" value={value.extraFee} onChange={(n) => set("extraFee", n)} />
          <p className="pm-muted">Il s’ajoute au prix du transporteur, sauf si la livraison est gratuite.</p>
        </section>
      </div>
    </div>
  );
}
