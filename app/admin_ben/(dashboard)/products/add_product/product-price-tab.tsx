"use client";

import { useState } from "react";
import {
  Badge,
  Banner,
  BlockStack,
  Button,
  ButtonGroup,
  Checkbox,
  Collapsible,
  InlineGrid,
  InlineStack,
  Modal,
  Select,
  Text,
  TextField,
} from "@shopify/polaris";
import { ChevronDownIcon, ChevronUpIcon, DeleteIcon, EditIcon, PlusIcon } from "@shopify/polaris-icons";

import type { SpecificPriceRule } from "@/lib/api/products";
import { resolveSpecificPrice } from "@/lib/specific-pricing";
import styles from "./product-price-tab.module.css";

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

  return (
    <BlockStack gap="500">
      <BlockStack gap="300">
        <Text as="h3" variant="headingMd">
          Prix de vente
        </Text>
        <InlineGrid columns={{ xs: 1, md: 3 }} gap="300">
          <TextField
            label="Prix HT"
            suffix="€"
            inputMode="decimal"
            autoComplete="off"
            selectTextOnFocus
            value={price}
            onChange={(value) => {
              setTtcTyped(null);
              onPriceChange(amount(value));
            }}
            error={Number.isFinite(parsed) ? undefined : "Montant invalide"}
          />
          <Select
            label="TVA"
            options={
              taxes.length
                ? taxes.map((tax) => ({
                    // Many names already carry the rate: don't print it twice.
                    label: tax.name.includes(`${tax.rate}%`) ? tax.name : `${tax.name} (${tax.rate}%)`,
                    value: tax.id,
                  }))
                : [{ label: "Aucune règle de taxe", value: "" }]
            }
            value={taxId}
            onChange={(value) => {
              setTtcTyped(null);
              onTaxChange(value);
            }}
          />
          <TextField
            label="Prix TTC"
            suffix="€"
            inputMode="decimal"
            autoComplete="off"
            selectTextOnFocus
            value={ttcTyped ?? priceTtc.toFixed(2)}
            onChange={onTtcChange}
            onBlur={() => setTtcTyped(null)}
          />
        </InlineGrid>
        <div className={styles.summary} role="status">
          <Text as="span" tone="subdued">
            {`${euros.format(priceHt)} HT + ${euros.format(priceTtc - priceHt)} de TVA`}
          </Text>
          <Text as="span" variant="headingMd">
            {`Le client paie ${euros.format(priceTtc)}`}
          </Text>
        </div>
        <Text as="p" variant="bodySm" tone="subdued">
          Saisissez le prix HT ou TTC : l&apos;autre est calculé automatiquement.
        </Text>
      </BlockStack>

      <BlockStack gap="300">
        <InlineStack align="space-between" blockAlign="center" gap="300">
          <BlockStack gap="100">
            <Text as="h3" variant="headingMd">
              Promotions
            </Text>
            <Text as="p" variant="bodySm" tone="subdued">
              Une remise selon la quantité ou la période.
            </Text>
          </BlockStack>
          {rules.length ? (
            <Button icon={PlusIcon} onClick={() => setDraft(NEW_RULE)}>
              Ajouter une promotion
            </Button>
          ) : null}
        </InlineStack>

        {rules.length === 0 ? (
          <div className={styles.empty}>
            <BlockStack gap="200" inlineAlign="center">
              <Text as="p" tone="subdued">
                Aucune promotion sur ce produit.
              </Text>
              <Button icon={PlusIcon} onClick={() => setDraft(NEW_RULE)}>
                Ajouter une promotion
              </Button>
            </BlockStack>
          </div>
        ) : (
          <ul className={styles.rules}>
            {rules.map((rule) => {
              const expired = Boolean(rule.toDate) && new Date(`${rule.toDate}T23:59:59`) < new Date();
              return (
                <li key={rule.id} className={styles.rule}>
                  <BlockStack gap="100">
                    <InlineStack gap="200" blockAlign="center">
                      <Text as="span" fontWeight="semibold">
                        {titleOf(rule)}
                      </Text>
                      {expired ? <Badge>Terminée</Badge> : null}
                      {ignoredByShop(rule) ? <Badge tone="warning">Non appliquée par la boutique</Badge> : null}
                    </InlineStack>
                    <Text as="span" variant="bodySm" tone="subdued">
                      {conditionsOf(rule)}
                    </Text>
                  </BlockStack>
                  <div className={styles.ruleEnd}>
                    <Text as="span" fontWeight="semibold">
                      {`${euros.format(priceWith(rule, priceHt, taxRate))} TTC`}
                    </Text>
                    <Button variant="tertiary" icon={EditIcon} accessibilityLabel={`Modifier : ${titleOf(rule)}`} onClick={() => setDraft(rule)} />
                    <Button
                      variant="tertiary"
                      tone="critical"
                      icon={DeleteIcon}
                      accessibilityLabel={`Supprimer : ${titleOf(rule)}`}
                      onClick={() => onRulesChange((current) => current.filter((item) => item.id !== rule.id))}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </BlockStack>

      <TextField
        label="Tag (facultatif)"
        autoComplete="off"
        // « - » is what the form saves when there is no tag.
        value={tag === "-" ? "" : tag}
        onChange={onTagChange}
      />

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
    </BlockStack>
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

  return (
    <Modal
      open
      onClose={onClose}
      title={initial.id ? "Modifier la promotion" : "Nouvelle promotion"}
      primaryAction={{
        content: "Appliquer",
        disabled: !hasEffect || Boolean(discountError) || Boolean(dateError),
        onAction: () => onSave({ ...rule, discount: rule.discount || "0" }),
      }}
      secondaryActions={[{ content: "Annuler", onAction: onClose }]}
    >
      <Modal.Section>
        <BlockStack gap="400">
          <BlockStack gap="200">
            <ButtonGroup variant="segmented">
              <Button pressed={percent} onClick={() => set({ discountType: "percent" })}>
                En pourcentage
              </Button>
              <Button pressed={!percent} onClick={() => set({ discountType: "amount" })}>
                En euros
              </Button>
            </ButtonGroup>
            <InlineGrid columns={{ xs: 1, sm: percent ? 1 : 2 }} gap="300">
              <TextField
                label="Remise"
                suffix={percent ? "%" : "€"}
                inputMode="decimal"
                autoComplete="off"
                autoFocus
                value={rule.discount}
                onChange={(value) => set({ discount: amount(value) })}
                error={discountError}
              />
              {percent ? null : (
                <Select
                  label="Montant retiré"
                  options={[{ label: "TTC", value: "included" }, { label: "HT", value: "excluded" }]}
                  value={rule.taxIncluded ? "included" : "excluded"}
                  onChange={(value) => set({ taxIncluded: value === "included" })}
                />
              )}
            </InlineGrid>
          </BlockStack>

          <InlineGrid columns={{ xs: 1, sm: 3 }} gap="300">
            <TextField
              label="Quantité minimale"
              type="number"
              min={1}
              autoComplete="off"
              value={String(rule.fromQuantity)}
              onChange={(value) => set({ fromQuantity: Math.max(1, Math.floor(Number(value)) || 1) })}
            />
            <TextField label="Début" type="date" autoComplete="off" value={rule.fromDate} onChange={(value) => set({ fromDate: value })} />
            <TextField label="Fin" type="date" autoComplete="off" value={rule.toDate} onChange={(value) => set({ toDate: value })} error={dateError} />
          </InlineGrid>

          <Checkbox
            label="Remplacer le prix de base par un prix fixe"
            checked={fixed}
            onChange={(checked) => set({ leaveInitialPrice: !checked })}
          />
          {fixed ? (
            <TextField
              label="Prix fixe HT"
              suffix="€"
              inputMode="decimal"
              autoComplete="off"
              value={rule.fixedPrice}
              onChange={(value) => set({ fixedPrice: amount(value) })}
            />
          ) : null}

          <InlineStack>
            <Button
              variant="plain"
              icon={advanced ? ChevronUpIcon : ChevronDownIcon}
              ariaExpanded={advanced}
              ariaControls="promotion-advanced"
              onClick={() => setAdvanced((open) => !open)}
            >
              Limiter à un pays, un groupe ou un client
            </Button>
          </InlineStack>
          <Collapsible id="promotion-advanced" open={advanced}>
            <InlineGrid columns={{ xs: 1, sm: 2 }} gap="300">
              <Select label="Pays" options={COUNTRIES} value={rule.country} onChange={(value) => set({ country: value })} />
              <Select label="Groupe" options={GROUPS} value={rule.group} onChange={(value) => set({ group: value })} />
              <Select label="Devise" options={CURRENCIES} value={rule.currency} onChange={(value) => set({ currency: value })} />
              <TextField
                label="Client"
                placeholder="Tous les clients"
                autoComplete="off"
                value={rule.customer === "all" ? "" : rule.customer}
                onChange={(value) => set({ customer: value || "all" })}
              />
            </InlineGrid>
          </Collapsible>

          {ignoredByShop(rule) ? (
            <Banner tone="warning">
              La boutique n&apos;applique pas encore les promotions réservées à la France, à un groupe ou à un client.
            </Banner>
          ) : null}

          <div className={styles.summary} role="status">
            <Text as="span" tone="subdued">
              {`Prix actuel : ${euros.format(before)} TTC`}
            </Text>
            <Text as="span" variant="headingMd">
              {`Avec la promotion : ${euros.format(priceWith(rule, priceHt, taxRate))} TTC`}
            </Text>
          </div>
        </BlockStack>
      </Modal.Section>
    </Modal>
  );
}
