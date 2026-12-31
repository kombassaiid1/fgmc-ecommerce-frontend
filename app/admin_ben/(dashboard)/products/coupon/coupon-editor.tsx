"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Banner,
  BlockStack,
  Button,
  Card,
  Checkbox,
  ChoiceList,
  FormLayout,
  InlineStack,
  Text,
  TextField,
} from "@shopify/polaris";

import { ChevronLeftIcon, ChevronRightIcon, DeliveryIcon } from "@shopify/polaris-icons";

import styles from "./coupon-editor.module.css";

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
    { value: "FREE_SHIPPING", name: "Livraison offerte", hint: "Les produits gardent leur prix", glyph: <DeliveryIcon aria-hidden="true" /> },
  ];

  return (
    <div className={styles.root}>
      <BlockStack gap="400">
        <Card>
          <div className={styles.head}>
            <div className={styles.headTitle}>
              <Button icon={ChevronLeftIcon} accessibilityLabel="Retour aux codes promo" onClick={leave} disabled={saving} />
              <div>
                <h1 className={styles.title}>{title}</h1>
                <p className={styles.lead}>
                  {bulkMode ? "Des codes uniques qui partagent les mêmes règles." : coupon ? "Les changements valent pour les prochaines commandes." : "Cinq courtes étapes, le ticket se dessine à côté."}
                </p>
              </div>
            </div>
            <InlineStack gap="200">
              <Button onClick={leave} disabled={saving}>
                Annuler
              </Button>
              <Button variant="primary" onClick={() => void save()} loading={saving}>
                {primaryLabel}
              </Button>
            </InlineStack>
          </div>
        </Card>

        {serverError ? (
          <Banner tone="critical" title="Le code promo n’a pas été enregistré" onDismiss={() => setServerError(null)}>
            <p>{serverError}</p>
          </Banner>
        ) : null}
        {catalogError ? (
          <Banner tone="warning" title="Catégories et marques indisponibles">
            <p>Les listes n’ont pas pu être chargées : le ciblage par catégorie ou marque est limité. Rechargez la page pour réessayer.</p>
          </Banner>
        ) : null}

        <div className={styles.layout}>
          {/* ------------------------------------------------------ the form, one short step at a time */}
          <BlockStack gap="300">
            <Card>
              <ol className={styles.steps} aria-label="Étapes">
                {STEPS.map((entry, index) => (
                  <li key={entry.id} style={{ display: "flex", flex: "1 0 auto" }}>
                    <button
                      type="button"
                      className={styles.step}
                      style={{ flex: 1 }}
                      aria-current={entry.id === step ? "step" : undefined}
                      data-state={index < stepIndex ? "done" : undefined}
                      data-error={stepsWithErrors.has(entry.id) ? true : undefined}
                      onClick={() => setStep(entry.id)}
                    >
                      <span className={styles.stepName}>{entry.name}</span>
                      <span className={styles.stepNote}>{stepsWithErrors.has(entry.id) ? "À corriger" : notes[entry.id]}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </Card>

            <Card>
              {/* Every step stays mounted (hidden when not shown): nothing typed or chosen is lost on the way. */}
              <div hidden={step !== "code"} className={styles.panel}>
                <BlockStack gap="400">
                  {!coupon && !bulkMode ? (
                    <BlockStack gap="200">
                      <Text as="p" tone="subdued" variant="bodySm">
                        Partir d’un modèle :
                      </Text>
                      <div className={styles.presets}>
                        {PRESETS.map((preset) => (
                          <button key={preset.label} type="button" className={styles.preset} onClick={() => applyPreset(preset)}>
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </BlockStack>
                  ) : null}
                  <FormLayout>
                    {bulkMode ? (
                      <FormLayout.Group>
                        <TextField
                          id="coupon-prefix"
                          label="Préfixe"
                          value={bulk.prefix}
                          onChange={(value) => setBulk((previous) => ({ ...previous, prefix: value.toUpperCase() }))}
                          error={mistakes.prefix}
                          helpText="Facultatif. « ETE » donne ETE-7KQ2XM."
                          autoComplete="off"
                          maxLength={20}
                        />
                        <TextField
                          id="coupon-count"
                          label="Nombre de codes"
                          value={bulk.count}
                          onChange={(value) => setBulk((previous) => ({ ...previous, count: value }))}
                          error={mistakes.count}
                          helpText="500 au plus."
                          inputMode="numeric"
                          autoComplete="off"
                        />
                        <TextField
                          id="coupon-length"
                          label="Longueur"
                          value={bulk.length}
                          onChange={(value) => setBulk((previous) => ({ ...previous, length: value }))}
                          error={mistakes.length}
                          helpText="Caractères après le préfixe."
                          inputMode="numeric"
                          autoComplete="off"
                        />
                      </FormLayout.Group>
                    ) : (
                      <TextField
                        id="coupon-code"
                        label="Code promo"
                        value={form.code}
                        onChange={(value) => {
                          setCodeTaken(null);
                          set("code", value.toUpperCase());
                        }}
                        error={mistakes.code}
                        helpText="Ce que le client saisit à la commande."
                        autoComplete="off"
                        maxLength={40}
                        connectedRight={<Button onClick={() => { setCodeTaken(null); set("code", generateCode("", 8)); }}>Générer</Button>}
                      />
                    )}
                    <TextField
                      label="Nom interne"
                      value={form.name}
                      onChange={(value) => set("name", value)}
                      helpText="Pour vous repérer. Jamais montré aux clients."
                      autoComplete="off"
                      maxLength={120}
                    />
                    <TextField label="Note interne" value={form.description} onChange={(value) => set("description", value)} multiline={2} autoComplete="off" maxLength={1000} />
                  </FormLayout>
                </BlockStack>
              </div>

              <div hidden={step !== "remise"} className={styles.panel}>
                <BlockStack gap="400">
                  <div role="radiogroup" aria-label="Type de remise" className={styles.kinds}>
                    {kinds.map((kind) => (
                      <button
                        key={kind.value}
                        type="button"
                        role="radio"
                        aria-checked={form.discountType === kind.value}
                        className={styles.kind}
                        onClick={() => set("discountType", kind.value)}
                      >
                        <span className={styles.glyph}>{kind.glyph}</span>
                        <span className={styles.kindName}>{kind.name}</span>
                        <span className={styles.kindHint}>{kind.hint}</span>
                      </button>
                    ))}
                  </div>
                  {!free ? (
                    <FormLayout>
                      <FormLayout.Group>
                        <TextField
                          id="coupon-discountValue"
                          label={form.discountType === "PERCENT" ? "Pourcentage de remise" : "Montant de la remise"}
                          value={form.discountValue}
                          onChange={(value) => set("discountValue", value)}
                          suffix={form.discountType === "PERCENT" ? "%" : "€"}
                          error={mistakes.discountValue}
                          inputMode="decimal"
                          autoComplete="off"
                        />
                        {form.discountType === "PERCENT" ? (
                          <TextField
                            id="coupon-maxDiscountAmount"
                            label="Plafond de la remise"
                            value={form.maxDiscountAmount}
                            onChange={(value) => set("maxDiscountAmount", value)}
                            suffix="€"
                            error={mistakes.maxDiscountAmount}
                            helpText="Facultatif. Limite la remise sur un gros panier."
                            inputMode="decimal"
                            autoComplete="off"
                          />
                        ) : (
                          <div />
                        )}
                      </FormLayout.Group>
                    </FormLayout>
                  ) : (
                    <Text as="p" tone="subdued">
                      Aucun prix ne change : seuls les frais de livraison ne sont pas facturés.
                    </Text>
                  )}
                </BlockStack>
              </div>

              <div hidden={step !== "regles"} className={styles.panel}>
                <BlockStack gap="400">
                  <FormLayout>
                    <FormLayout.Group>
                      <TextField
                        id="coupon-minOrderAmount"
                        label="Panier minimum"
                        value={form.minOrderAmount}
                        onChange={(value) => set("minOrderAmount", value)}
                        suffix="€"
                        error={mistakes.minOrderAmount}
                        helpText="Facultatif. TVA comprise."
                        inputMode="decimal"
                        autoComplete="off"
                      />
                      <TextField
                        id="coupon-minItems"
                        label="Articles minimum"
                        value={form.minItems}
                        onChange={(value) => set("minItems", value)}
                        error={mistakes.minItems}
                        helpText="Facultatif. Somme des quantités."
                        inputMode="numeric"
                        autoComplete="off"
                      />
                    </FormLayout.Group>
                  </FormLayout>
                  {!free ? (
                    <>
                      <Checkbox
                        label="Exclure les articles déjà en promotion"
                        checked={form.excludeSaleItems}
                        onChange={(checked) => set("excludeSaleItems", checked)}
                      />
                      <div id="coupon-scopeMode" tabIndex={-1}>
                        <ChoiceList
                          title="Produits concernés"
                          choices={[
                            { label: "Tout le catalogue", value: "all" },
                            { label: "Une sélection de catégories, marques ou produits", value: "selection" },
                          ]}
                          selected={[form.scopeMode]}
                          onChange={([value]) => set("scopeMode", value === "selection" ? "selection" : "all")}
                          error={mistakes.scopeMode}
                        />
                      </div>
                      {form.scopeMode === "selection" ? (
                        <BlockStack gap="300">
                          <CouponEntityPicker
                            label="Catégories"
                            placeholder="Rechercher une catégorie…"
                            helpText="Une catégorie couvre aussi ses sous-catégories."
                            selectedIds={form.categoryIds}
                            onChange={(ids) => set("categoryIds", ids)}
                            options={categories}
                            loading={catalogLoading}
                          />
                          <CouponEntityPicker
                            label="Marques"
                            placeholder="Rechercher une marque…"
                            selectedIds={form.brandIds}
                            onChange={(ids) => set("brandIds", ids)}
                            options={brands}
                            loading={catalogLoading}
                          />
                          <CouponEntityPicker
                            label="Produits"
                            placeholder="Rechercher un produit (nom ou référence)…"
                            selectedIds={form.productIds}
                            onChange={(ids) => set("productIds", ids)}
                            search={searchProducts}
                            labelOf={(id) => productNames[id]}
                          />
                        </BlockStack>
                      ) : null}
                      <Text as="h3" variant="headingSm">
                        Jamais remisés (facultatif)
                      </Text>
                      <CouponEntityPicker
                        label="Catégories exclues"
                        placeholder="Rechercher une catégorie…"
                        selectedIds={form.excludedCategoryIds}
                        onChange={(ids) => set("excludedCategoryIds", ids)}
                        options={categories}
                        loading={catalogLoading}
                      />
                      <CouponEntityPicker
                        label="Produits exclus"
                        placeholder="Rechercher un produit (nom ou référence)…"
                        selectedIds={form.excludedProductIds}
                        onChange={(ids) => set("excludedProductIds", ids)}
                        search={searchProducts}
                        labelOf={(id) => productNames[id]}
                      />
                    </>
                  ) : null}
                </BlockStack>
              </div>

              <div hidden={step !== "clients"} className={styles.panel}>
                <BlockStack gap="400">
                  <Checkbox
                    label="Réservé à une première commande"
                    helpText="Refusé aux clients qui ont déjà commandé (hors commandes annulées)."
                    checked={form.firstOrderOnly}
                    onChange={(checked) => set("firstOrderOnly", checked)}
                  />
                  <FormLayout>
                    <TextField
                      id="coupon-maxUsesPerCustomer"
                      label="Utilisations maximum par client"
                      value={form.maxUsesPerCustomer}
                      onChange={(value) => set("maxUsesPerCustomer", value)}
                      error={mistakes.maxUsesPerCustomer}
                      helpText="Facultatif. Compté sur les commandes du client."
                      inputMode="numeric"
                      autoComplete="off"
                    />
                    <TextField
                      id="coupon-allowedEmails"
                      label="Réservé à ces adresses e-mail"
                      value={form.allowedEmails}
                      onChange={(value) => set("allowedEmails", value)}
                      error={mistakes.allowedEmails}
                      multiline={3}
                      helpText="Facultatif. Une adresse par ligne ; le client doit être connecté avec l’une d’elles."
                      autoComplete="off"
                    />
                  </FormLayout>
                </BlockStack>
              </div>

              <div hidden={step !== "validite"} className={styles.panel}>
                <BlockStack gap="400">
                  <FormLayout>
                    <TextField
                      id="coupon-maxUses"
                      label="Utilisations au total"
                      value={form.maxUses}
                      onChange={(value) => set("maxUses", value)}
                      error={mistakes.maxUses}
                      helpText={
                        coupon
                          ? `Déjà utilisé ${coupon.usedCount} fois. Vide : illimité.`
                          : bulkMode
                            ? "Vide : illimité. Indiquez 1 pour des codes à usage unique."
                            : "Vide : illimité."
                      }
                      inputMode="numeric"
                      autoComplete="off"
                    />
                    <FormLayout.Group>
                      <DateTimeField
                        id="coupon-validFrom"
                        label="Valable à partir du"
                        value={form.validFrom}
                        onChange={(value) => set("validFrom", value)}
                        error={mistakes.validFrom}
                        helpText="Vide : dès l’enregistrement."
                        defaultTime={{ hour: 0, minute: 0 }}
                      />
                      <DateTimeField
                        id="coupon-validUntil"
                        label="Valable jusqu’au"
                        value={form.validUntil}
                        onChange={(value) => set("validUntil", value)}
                        error={mistakes.validUntil}
                        helpText="Vide : sans date de fin."
                        defaultTime={{ hour: 23, minute: 59 }}
                        min={form.validFrom || undefined}
                      />
                    </FormLayout.Group>
                  </FormLayout>
                  <Checkbox
                    label="Code actif"
                    helpText="Désactivez pour suspendre le code sans le supprimer."
                    checked={form.isActive}
                    onChange={(checked) => set("isActive", checked)}
                  />
                </BlockStack>
              </div>
            </Card>

            <div className={styles.foot}>
              <Button icon={ChevronLeftIcon} disabled={stepIndex === 0 || saving} onClick={() => setStep(STEPS[Math.max(0, stepIndex - 1)].id)}>
                Précédent
              </Button>
              {lastStep ? (
                <Button variant="primary" onClick={() => void save()} loading={saving}>
                  {primaryLabel}
                </Button>
              ) : (
                <Button variant="primary" icon={ChevronRightIcon} onClick={() => setStep(STEPS[stepIndex + 1].id)}>
                  Suivant
                </Button>
              )}
            </div>
          </BlockStack>

          {/* ------------------------------------------------------ the ticket being made */}
          <aside className={styles.side} aria-label="Aperçu du code promo">
            <div className={styles.stampable} data-stamped={stamped ? true : undefined}>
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
            <p className={styles.note}>{summary}</p>
            <div>
              <p className={styles.cartTitle}>Dans le panier du client</p>
              <div className={styles.cart}>
                <span aria-hidden="true">✓</span>
                <span>
                  <strong>{bulkMode ? "CODE" : form.code.trim() || "VOTRE-CODE"}</strong> · code appliqué
                </span>
              </div>
            </div>
          </aside>
        </div>
      </BlockStack>
    </div>
  );
}
