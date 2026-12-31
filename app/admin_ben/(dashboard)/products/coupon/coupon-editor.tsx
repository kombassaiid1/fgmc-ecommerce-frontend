"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, ChevronLeft, ChevronRight, Loader2, Truck, X } from "lucide-react";

import { CouponEntityPicker, type PickerOption } from "@/components/admin/coupon-entity-picker";
import { getBrands } from "@/lib/api/brands";
import { getCategories, type Category } from "@/lib/api/categories";
import { DateTimeField } from "@/components/admin/date-time-field";
import { CouponTicket, TiltStage } from "@/components/admin/coupon-ticket";
import { createCoupon, createCouponsInBulk, updateCoupon, type Coupon, type CouponType } from "@/lib/api/coupons";
import { ApiError } from "@/lib/api/http-client";
import { getProductForAdmin, getProducts } from "@/lib/api/products";
import {
  EMPTY_FORM,
  conditionsOf,
  couponToForm,
  describeCoupon,
  formErrors,
  formToInput,
  generateCode,
  isoToLocalInput,
  parseNumber,
  ticketFace,
  formatValidity,
  type CouponForm,
} from "@/lib/coupon-utils";
import { pmFonts } from "../fonts";
import "../products-table.css";
import "../marques/brands.css";
import "../categories/categories.css";
import "./coupon-editor.css";

export const COUPONS_URL = "/admin_ben/products/coupon";
/** Where the codes of a batch wait for the list page, which shows them with a copy / download banner. */
export const BULK_HANDOFF_KEY = "fgmc:coupon-bulk";

type Props = {
  /** `bulk` makes many codes from one set of rules. */
  mode: "single" | "bulk";
  /** The coupon being edited; null to create one. */
  coupon: Coupon | null;
  /** Rules to start from when creating (a copy of another coupon). */
  template: CouponForm | null;
};

type BulkState = { prefix: string; count: string; length: string };

/** "Parent › Child": a category is told apart from another with the same name. */
function categoryOptions(categories: Category[]): PickerOption[] {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const pathOf = (category: Category) => {
    const names = [category.title];
    let parent = category.parentCategoryId ? byId.get(category.parentCategoryId) : undefined;
    for (let depth = 0; parent && depth < 10; depth += 1) {
      names.unshift(parent.title);
      parent = parent.parentCategoryId ? byId.get(parent.parentCategoryId) : undefined;
    }
    return names.join(" › ");
  };
  return categories.map((category) => ({ id: category.id, label: pathOf(category) })).sort((a, b) => a.label.localeCompare(b.label, "fr"));
}

function bulkErrors(bulk: BulkState): Partial<Record<keyof BulkState, string>> {
  const errors: Partial<Record<keyof BulkState, string>> = {};
  const count = parseNumber(bulk.count);
  if (count == null || !Number.isInteger(count) || count < 1 || count > 500) errors.count = "Indiquez un nombre entre 1 et 500.";
  const length = parseNumber(bulk.length);
  if (length == null || !Number.isInteger(length) || length < 4 || length > 16) errors.length = "Indiquez une longueur entre 4 et 16 caractères.";
  if (bulk.prefix && !/^[A-Za-z0-9_-]{0,20}$/.test(bulk.prefix.trim())) errors.prefix = "Lettres, chiffres, tiret ou souligné (20 au plus).";
  return errors;
}

/** A labelled control with its help, or its mistake. The control's id is `coupon-<name>`. */
function Field({ name, label, optional, help, error, children }: { name: string; label: string; optional?: boolean; help?: string; error?: string; children: ReactNode }) {
  return (
    <div className="br-field">
      <label htmlFor={`coupon-${name}`}>
        {label} {optional ? <em>facultatif</em> : null}
      </label>
      {children}
      {error ? (
        <small className="br-error" role="alert">
          {error}
        </small>
      ) : help ? (
        <small>{help}</small>
      ) : null}
    </div>
  );
}

function Toggle({ label, help, checked, onChange }: { label: string; help?: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <div className="cf-toggle">
      <button type="button" role="switch" aria-checked={checked} className="pm-switch" onClick={() => onChange(!checked)}>
        <span />
        {label}
      </button>
      {help ? <small>{help}</small> : null}
    </div>
  );
}

/** The order the form is read in: the first mistake gets the focus. */
const FOCUS_ORDER = [
  "code", "prefix", "count", "length", "discountValue", "maxDiscountAmount", "minOrderAmount", "minItems",
  "scopeMode", "maxUsesPerCustomer", "allowedEmails", "maxUses", "validFrom", "validUntil",
];

type StepId = "code" | "remise" | "regles" | "clients" | "validite";

const STEPS: Array<{ id: StepId; name: string }> = [
  { id: "code", name: "Code" },
  { id: "remise", name: "Remise" },
  { id: "regles", name: "Règles" },
  { id: "clients", name: "Clients" },
  { id: "validite", name: "Dates" },
];

/** Which step a field is on, to open the right one when it is wrong. */
const STEP_OF: Record<string, StepId> = {
  code: "code", prefix: "code", count: "code", length: "code",
  discountValue: "remise", maxDiscountAmount: "remise",
  minOrderAmount: "regles", minItems: "regles", scopeMode: "regles",
  maxUsesPerCustomer: "clients", allowedEmails: "clients",
  maxUses: "validite", validFrom: "validite", validUntil: "validite",
};

/** Starting points for the usual campaigns: they only fill the form, everything stays editable. */
const PRESETS: Array<{ label: string; name: string; patch: (now: Date) => Partial<CouponForm> }> = [
  { label: "Bienvenue −10 %", name: "Offre de bienvenue", patch: () => ({ discountType: "PERCENT", discountValue: "10", firstOrderOnly: true, maxUsesPerCustomer: "1" }) },
  { label: "Livraison offerte dès 100 €", name: "Livraison offerte", patch: () => ({ discountType: "FREE_SHIPPING", discountValue: "", minOrderAmount: "100" }) },
  {
    label: "Vente flash 48 h",
    name: "Vente flash",
    patch: (now) => ({ discountType: "PERCENT", discountValue: "15", validFrom: isoToLocalInput(now.toISOString()), validUntil: isoToLocalInput(new Date(now.getTime() + 48 * 3600_000).toISOString()) }),
  },
  { label: "Client VIP −30 %", name: "Client VIP", patch: () => ({ discountType: "PERCENT", discountValue: "30", maxUsesPerCustomer: "1" }) },
];

export function CouponEditor({ mode, coupon, template }: Props) {
  const router = useRouter();
  const leave = () => router.push(COUPONS_URL);
  const [form, setForm] = useState<CouponForm>(() => (coupon ? couponToForm(coupon) : (template ?? EMPTY_FORM)));
  const [bulk, setBulk] = useState<BulkState>({ prefix: "", count: "10", length: "8" });
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [codeTaken, setCodeTaken] = useState<string | null>(null);
  const [step, setStep] = useState<StepId>("code");
  const [stamped, setStamped] = useState(false);

  const [categories, setCategories] = useState<PickerOption[]>([]);
  const [brands, setBrands] = useState<PickerOption[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState(false);
  const [productNames, setProductNames] = useState<Record<string, string>>({});

  const bulkMode = mode === "bulk";
  const free = form.discountType === "FREE_SHIPPING";
  const set = <K extends keyof CouponForm>(key: K, value: CouponForm[K]) => setForm((previous) => ({ ...previous, [key]: value }));

  // The lists the pickers offer. Failing to load them must not stop the coupon from being saved.
  useEffect(() => {
    let cancelled = false;
    Promise.all([getCategories(), getBrands({ limit: 200 })])
      .then(([categoryList, brandList]) => {
        if (cancelled) return;
        setCategories(categoryOptions(categoryList));
        setBrands(brandList.data.map((brand) => ({ id: brand.id, label: brand.title })).sort((a, b) => a.label.localeCompare(b.label, "fr")));
      })
      .catch(() => {
        if (!cancelled) setCatalogError(true);
      })
      .finally(() => {
        if (!cancelled) setCatalogLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Names of the products already chosen (editing a coupon): the form only holds their ids.
  const chosenProducts = useMemo(() => [...new Set([...form.productIds, ...form.excludedProductIds])], [form.productIds, form.excludedProductIds]);
  useEffect(() => {
    const missing = chosenProducts.filter((id) => !(id in productNames));
    if (missing.length === 0) return;
    let cancelled = false;
    void Promise.allSettled(missing.map((id) => getProductForAdmin(id))).then((results) => {
      if (cancelled) return;
      setProductNames((previous) => {
        const next = { ...previous };
        results.forEach((result, index) => {
          next[missing[index]] = result.status === "fulfilled" ? result.value.title : "Produit supprimé";
        });
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [chosenProducts, productNames]);

  const searchProducts = useCallback(async (query: string): Promise<PickerOption[]> => {
    const response = await getProducts({ search: query || undefined, limit: 20 });
    return response.data.map((product) => ({ id: product.id, label: product.title, hint: product.sku }));
  }, []);

  const mistakes = {
    ...(submitted ? formErrors(form, { codeIsGenerated: bulkMode }) : {}),
    ...(submitted && bulkMode ? bulkErrors(bulk) : {}),
    ...(codeTaken ? { code: codeTaken } : {}),
  } as Partial<Record<string, string>>;

  const summary = useMemo(() => describeCoupon(form), [form]);
  /** The ticket the customer's code will be, redrawn as the form changes. */
  const preview = useMemo(() => {
    const input = formToInput(form);
    const prefix = bulk.prefix.trim().toUpperCase();
    return {
      face: ticketFace(input.discountType, input.discountValue),
      code: bulkMode ? `${prefix}${prefix ? "-" : ""}••••••` : input.code,
      name: bulkMode ? `${bulk.count || "?"} codes uniques` : input.name,
      conditions: conditionsOf(input),
      used: 0,
      max: input.maxUses,
      validity: formatValidity(input),
    };
  }, [form, bulk.prefix, bulk.count, bulkMode]);

  async function save() {
    setSubmitted(true);
    setServerError(null);
    const problems: Partial<Record<string, string>> = { ...formErrors(form, { codeIsGenerated: bulkMode }), ...(bulkMode ? bulkErrors(bulk) : {}) };
    const first = FOCUS_ORDER.find((key) => problems[key]);
    if (first) {
      // Open the step the mistake is on, wait for it to be drawn, then bring the field into view.
      setStep(STEP_OF[first] ?? "code");
      window.setTimeout(() => document.getElementById(`coupon-${first}`)?.focus(), 80);
      return;
    }

    setSaving(true);
    try {
      const input = formToInput(form);
      if (bulkMode) {
        const { code, ...rules } = input;
        void code;
        const created = await createCouponsInBulk({
          ...rules,
          prefix: bulk.prefix.trim() || undefined,
          count: Number(parseNumber(bulk.count)),
          length: Number(parseNumber(bulk.length)),
        });
        toast.success(`${created.length} code${created.length > 1 ? "s" : ""} promo créé${created.length > 1 ? "s" : ""}.`);
        try {
          sessionStorage.setItem(BULK_HANDOFF_KEY, JSON.stringify(created));
        } catch {
          // Private mode: the list simply will not show the banner.
        }
      } else if (coupon) {
        const updated = await updateCoupon(coupon.id, input);
        toast.success(`Code ${updated.code} enregistré.`);
        void updated;
      } else {
        const created = await createCoupon(input);
        toast.success(`Code ${created.code} créé.`);
        void created;
      }
      // The ticket is stamped, then the list comes back.
      setStamped(true);
      await new Promise((resolve) => window.setTimeout(resolve, 450));
      leave();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setCodeTaken(error.message);
        setStep("code");
        window.setTimeout(() => document.getElementById("coupon-code")?.focus(), 80);
      } else {
        setServerError(error instanceof Error ? error.message : "Impossible d’enregistrer le code promo.");
      }
    } finally {
      setSaving(false);
    }
  }

  const title = bulkMode ? "Générer des codes promo en lot" : coupon ? `Modifier le code ${coupon.code}` : "Nouveau code promo";

  const primaryLabel = saving ? "Enregistrement…" : bulkMode ? "Générer les codes" : "Enregistrer";
  const stepIndex = STEPS.findIndex((entry) => entry.id === step);
  const lastStep = stepIndex === STEPS.length - 1;
  const stepsWithErrors = new Set(Object.keys(mistakes).filter((key) => mistakes[key]).map((key) => STEP_OF[key]));
  const input = useMemo(() => formToInput(form), [form]);

  /** A few words under each step name: what it holds right now. */
  const notes: Record<StepId, string> = {
    code: bulkMode ? (bulk.prefix.trim() ? `${bulk.prefix.trim()}-…` : `${bulk.count || "?"} codes`) : form.code.trim() || "À choisir",
    remise: input.discountType === "FREE_SHIPPING" ? "Livraison" : input.discountValue > 0 ? (input.discountType === "PERCENT" ? `${input.discountValue} %` : `${input.discountValue} €`) : "À choisir",
    regles: preview.conditions.length > 0 ? `${preview.conditions.length} règle${preview.conditions.length > 1 ? "s" : ""}` : "Aucune",
    clients: input.firstOrderOnly || input.allowedEmails.length > 0 || input.maxUsesPerCustomer != null ? "Limités" : "Tous",
    validite: input.validFrom || input.validUntil || input.maxUses != null ? "Définies" : "Sans limite",
  };

  const applyPreset = (preset: (typeof PRESETS)[number]) => {
    setForm((previous) => ({ ...previous, ...EMPTY_FORM, code: previous.code, ...preset.patch(new Date()), name: preset.name }));
    setStep("remise");
  };

  const kinds: Array<{ value: CouponType; name: string; hint: string; glyph: ReactNode }> = [
    { value: "PERCENT", name: "Pourcentage", hint: "10 % sur les produits concernés", glyph: "%" },
    { value: "FIXED", name: "Montant fixe", hint: "20 € de moins, jamais plus que le panier", glyph: "€" },
    { value: "FREE_SHIPPING", name: "Livraison offerte", hint: "Les produits gardent leur prix", glyph: <Truck aria-hidden="true" /> },
  ];

  /** What every text control shares. */
  const control = (name: string) => ({
    id: `coupon-${name}`,
    className: "pm-input",
    autoComplete: "off",
    "aria-invalid": mistakes[name] ? true : undefined,
  });
  /** A number with its unit inside the field. */
  const amount = (key: "discountValue" | "maxDiscountAmount" | "minOrderAmount", unit: string) => (
    <span className="cf-unit">
      <input {...control(key)} inputMode="decimal" value={form[key]} onChange={(event) => set(key, event.target.value)} />
      <i aria-hidden="true">{unit}</i>
    </span>
  );
  const count = (key: "minItems" | "maxUses" | "maxUsesPerCustomer") => (
    <input {...control(key)} inputMode="numeric" value={form[key]} onChange={(event) => set(key, event.target.value)} />
  );

  return (
    <div className={`pm br cf ${pmFonts}`}>
      <header className="br-head">
        <div className="cf-title">
          <button type="button" className="pm-icon-btn" aria-label="Retour aux codes promo" onClick={leave} disabled={saving}>
            <ChevronLeft aria-hidden="true" />
          </button>
          <div>
            <h1>{title}</h1>
            <p>{bulkMode ? "Des codes uniques qui partagent les mêmes règles." : coupon ? "Les changements valent pour les prochaines commandes." : "Cinq courtes étapes, le ticket se dessine à côté."}</p>
          </div>
        </div>
        <div className="ct-head-actions">
          <button type="button" className="ct-quiet" onClick={leave} disabled={saving}>
            Annuler
          </button>
          <button type="button" className="br-new" onClick={() => void save()} disabled={saving}>
            <span aria-hidden="true">{saving ? <Loader2 className="pm-spin" /> : <Check />}</span>
            {primaryLabel}
          </button>
        </div>
      </header>

      {serverError ? (
        <p className="pm-alert cf-alert" role="alert">
          Le code promo n’a pas été enregistré : {serverError}
          <button type="button" className="pm-icon-btn" aria-label="Fermer" onClick={() => setServerError(null)}>
            <X aria-hidden="true" />
          </button>
        </p>
      ) : null}
      {catalogError ? (
        <p className="pm-alert" role="status">
          Catégories et marques indisponibles : le ciblage est limité. Rechargez la page pour réessayer.
        </p>
      ) : null}

      <div className="cf-layout">
        {/* ------------------------------------------------------ the form, one short step at a time */}
        <div className="cf-main">
          <ol className="cf-steps" aria-label="Étapes">
            {STEPS.map((entry, index) => (
              <li key={entry.id} data-state={index < stepIndex ? "done" : undefined}>
                <button
                  type="button"
                  aria-current={entry.id === step ? "step" : undefined}
                  data-error={stepsWithErrors.has(entry.id) ? true : undefined}
                  onClick={() => setStep(entry.id)}
                >
                  <i aria-hidden="true">{index < stepIndex && !stepsWithErrors.has(entry.id) ? <Check /> : index + 1}</i>
                  <strong>{entry.name}</strong>
                  <small>{stepsWithErrors.has(entry.id) ? "À corriger" : notes[entry.id]}</small>
                </button>
              </li>
            ))}
          </ol>

          <section className="cf-sheet">
            {/* Every step stays mounted (hidden when not shown): nothing typed or chosen is lost on the way. */}
            <div hidden={step !== "code"} className="cf-panel">
              {!coupon && !bulkMode ? (
                <div className="cf-presets">
                  <span>Partir d’un modèle</span>
                  {PRESETS.map((preset) => (
                    <button key={preset.label} type="button" onClick={() => applyPreset(preset)}>
                      {preset.label}
                    </button>
                  ))}
                </div>
              ) : null}
              {bulkMode ? (
                <div className="cf-grid is-three">
                  <Field name="prefix" label="Préfixe" optional help="« ETE » donne ETE-7KQ2XM." error={mistakes.prefix}>
                    <input {...control("prefix")} maxLength={20} value={bulk.prefix} onChange={(event) => setBulk((previous) => ({ ...previous, prefix: event.target.value.toUpperCase() }))} />
                  </Field>
                  <Field name="count" label="Nombre de codes" help="500 au plus." error={mistakes.count}>
                    <input {...control("count")} inputMode="numeric" value={bulk.count} onChange={(event) => setBulk((previous) => ({ ...previous, count: event.target.value }))} />
                  </Field>
                  <Field name="length" label="Longueur" help="Caractères après le préfixe." error={mistakes.length}>
                    <input {...control("length")} inputMode="numeric" value={bulk.length} onChange={(event) => setBulk((previous) => ({ ...previous, length: event.target.value }))} />
                  </Field>
                </div>
              ) : (
                <Field name="code" label="Code promo" help="Ce que le client saisit à la commande." error={mistakes.code}>
                  <span className="cf-code">
                    <input
                      {...control("code")}
                      maxLength={40}
                      placeholder="VOTRE-CODE"
                      value={form.code}
                      onChange={(event) => {
                        setCodeTaken(null);
                        set("code", event.target.value.toUpperCase());
                      }}
                    />
                    <button type="button" className="ct-quiet" onClick={() => { setCodeTaken(null); set("code", generateCode("", 8)); }}>
                      Générer
                    </button>
                  </span>
                </Field>
              )}
              <Field name="name" label="Nom interne" help="Pour vous repérer. Jamais montré aux clients.">
                <input {...control("name")} maxLength={120} value={form.name} onChange={(event) => set("name", event.target.value)} />
              </Field>
              <Field name="description" label="Note interne" optional>
                <textarea {...control("description")} rows={2} maxLength={1000} value={form.description} onChange={(event) => set("description", event.target.value)} />
              </Field>
            </div>

            <div hidden={step !== "remise"} className="cf-panel">
              <div role="radiogroup" aria-label="Type de remise" className="cf-kinds">
                {kinds.map((kind) => (
                  <button key={kind.value} type="button" role="radio" aria-checked={form.discountType === kind.value} onClick={() => set("discountType", kind.value)}>
                    <i aria-hidden="true">{kind.glyph}</i>
                    <strong>{kind.name}</strong>
                    <small>{kind.hint}</small>
                  </button>
                ))}
              </div>
              {!free ? (
                <div className="cf-grid">
                  <Field name="discountValue" label={form.discountType === "PERCENT" ? "Pourcentage de remise" : "Montant de la remise"} error={mistakes.discountValue}>
                    {amount("discountValue", form.discountType === "PERCENT" ? "%" : "€")}
                  </Field>
                  {form.discountType === "PERCENT" ? (
                    <Field name="maxDiscountAmount" label="Plafond de la remise" optional help="Limite la remise sur un gros panier." error={mistakes.maxDiscountAmount}>
                      {amount("maxDiscountAmount", "€")}
                    </Field>
                  ) : null}
                </div>
              ) : (
                <p className="cf-hint">Aucun prix ne change : seuls les frais de livraison ne sont pas facturés.</p>
              )}
            </div>

            <div hidden={step !== "regles"} className="cf-panel">
              <div className="cf-grid">
                <Field name="minOrderAmount" label="Panier minimum" optional help="TVA comprise." error={mistakes.minOrderAmount}>
                  {amount("minOrderAmount", "€")}
                </Field>
                <Field name="minItems" label="Articles minimum" optional help="Somme des quantités." error={mistakes.minItems}>
                  {count("minItems")}
                </Field>
              </div>
              {!free ? (
                <>
                  <Toggle label="Exclure les articles déjà en promotion" checked={form.excludeSaleItems} onChange={(checked) => set("excludeSaleItems", checked)} />
                  <div id="coupon-scopeMode" tabIndex={-1} className="br-field">
                    <span className="br-field-title">Produits concernés</span>
                    <div className="cf-segment" role="radiogroup" aria-label="Produits concernés">
                      {([["all", "Tout le catalogue"], ["selection", "Une sélection"]] as const).map(([value, label]) => (
                        <button key={value} type="button" role="radio" aria-checked={form.scopeMode === value} onClick={() => set("scopeMode", value)}>
                          {label}
                        </button>
                      ))}
                    </div>
                    {mistakes.scopeMode ? (
                      <small className="br-error" role="alert">
                        {mistakes.scopeMode}
                      </small>
                    ) : null}
                  </div>
                  {form.scopeMode === "selection" ? (
                    <div className="cf-box">
                      <CouponEntityPicker label="Catégories" placeholder="Rechercher une catégorie…" helpText="Une catégorie couvre aussi ses sous-catégories." selectedIds={form.categoryIds} onChange={(ids) => set("categoryIds", ids)} options={categories} loading={catalogLoading} />
                      <CouponEntityPicker label="Marques" placeholder="Rechercher une marque…" selectedIds={form.brandIds} onChange={(ids) => set("brandIds", ids)} options={brands} loading={catalogLoading} />
                      <CouponEntityPicker label="Produits" placeholder="Nom ou référence…" selectedIds={form.productIds} onChange={(ids) => set("productIds", ids)} search={searchProducts} labelOf={(id) => productNames[id]} />
                    </div>
                  ) : null}
                  <h2 className="cf-sub">
                    Jamais remisés <em>facultatif</em>
                  </h2>
                  <div className="cf-grid">
                    <CouponEntityPicker label="Catégories exclues" placeholder="Rechercher une catégorie…" selectedIds={form.excludedCategoryIds} onChange={(ids) => set("excludedCategoryIds", ids)} options={categories} loading={catalogLoading} />
                    <CouponEntityPicker label="Produits exclus" placeholder="Nom ou référence…" selectedIds={form.excludedProductIds} onChange={(ids) => set("excludedProductIds", ids)} search={searchProducts} labelOf={(id) => productNames[id]} />
                  </div>
                </>
              ) : null}
            </div>

            <div hidden={step !== "clients"} className="cf-panel">
              <Toggle label="Réservé à une première commande" help="Refusé aux clients qui ont déjà commandé (hors commandes annulées)." checked={form.firstOrderOnly} onChange={(checked) => set("firstOrderOnly", checked)} />
              <Field name="maxUsesPerCustomer" label="Utilisations maximum par client" optional help="Compté sur les commandes du client." error={mistakes.maxUsesPerCustomer}>
                {count("maxUsesPerCustomer")}
              </Field>
              <Field name="allowedEmails" label="Réservé à ces adresses e-mail" optional help="Une adresse par ligne ; le client doit être connecté avec l’une d’elles." error={mistakes.allowedEmails}>
                <textarea {...control("allowedEmails")} rows={3} value={form.allowedEmails} onChange={(event) => set("allowedEmails", event.target.value)} />
              </Field>
            </div>

            <div hidden={step !== "validite"} className="cf-panel">
              <Field
                name="maxUses"
                label="Utilisations au total"
                help={coupon ? `Déjà utilisé ${coupon.usedCount} fois. Vide : illimité.` : bulkMode ? "Vide : illimité. Indiquez 1 pour des codes à usage unique." : "Vide : illimité."}
                error={mistakes.maxUses}
              >
                {count("maxUses")}
              </Field>
              <div className="cf-grid">
                <DateTimeField id="coupon-validFrom" label="Valable à partir du" value={form.validFrom} onChange={(value) => set("validFrom", value)} error={mistakes.validFrom} helpText="Vide : dès l’enregistrement." defaultTime={{ hour: 0, minute: 0 }} />
                <DateTimeField id="coupon-validUntil" label="Valable jusqu’au" value={form.validUntil} onChange={(value) => set("validUntil", value)} error={mistakes.validUntil} helpText="Vide : sans date de fin." defaultTime={{ hour: 23, minute: 59 }} min={form.validFrom || undefined} />
              </div>
              <Toggle label="Code actif" help="Désactivez pour suspendre le code sans le supprimer." checked={form.isActive} onChange={(checked) => set("isActive", checked)} />
            </div>

            <footer className="cf-foot">
              <button type="button" className="ct-quiet" disabled={stepIndex === 0 || saving} onClick={() => setStep(STEPS[Math.max(0, stepIndex - 1)].id)}>
                <ChevronLeft aria-hidden="true" /> Précédent
              </button>
              <span>
                Étape {stepIndex + 1} sur {STEPS.length}
              </span>
              {lastStep ? (
                <button type="button" className="cf-next" disabled={saving} onClick={() => void save()}>
                  {primaryLabel}
                </button>
              ) : (
                <button type="button" className="cf-next" onClick={() => setStep(STEPS[stepIndex + 1].id)}>
                  Suivant <ChevronRight aria-hidden="true" />
                </button>
              )}
            </footer>
          </section>
        </div>

        {/* ------------------------------------------------------ the ticket being made */}
        <aside className="cf-side" aria-label="Aperçu du code promo">
          <div className="cf-stamp" data-stamped={stamped ? true : undefined}>
            <TiltStage>
              <CouponTicket
                layout="column"
                face={preview.face}
                code={preview.code}
                name={preview.name}
                conditions={preview.conditions}
                status={form.isActive ? "draft" : "disabled"}
                statusLabel={form.isActive ? "Aperçu" : "Désactivé"}
                used={preview.used}
                max={preview.max}
                validity={preview.validity}
              />
            </TiltStage>
          </div>
          <p className="cf-note">{summary}</p>
          <div>
            <p className="cf-note">Dans le panier du client</p>
            <div className="cf-cart">
              <Check aria-hidden="true" />
              <span>
                <strong>{bulkMode ? "CODE" : form.code.trim() || "VOTRE-CODE"}</strong> · code appliqué
              </span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
