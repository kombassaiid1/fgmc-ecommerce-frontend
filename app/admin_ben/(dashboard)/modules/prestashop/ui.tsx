import { useState, type ReactNode } from "react";
import { Badge, BlockStack, Button, Icon, ProgressBar, Text, TextField, type IconSource } from "@shopify/polaris";
import { CheckIcon, ImageIcon, SearchIcon } from "@shopify/polaris-icons";

import styles from "./prestashop.module.css";

export type Step<Id extends string> = { id: Id; label: string; status: string; done: boolean; busy: boolean };

export function Steps<Id extends string>({ steps, current, onChange }: { steps: Step<Id>[]; current: Id; onChange: (id: Id) => void }) {
  return (
    <nav aria-label="Étapes de l’import">
      <ol className={styles.steps}>
        {steps.map((step, index) => (
          <li key={step.id}>
            <button
              type="button"
              className={styles.step}
              aria-current={step.id === current ? "step" : undefined}
              onClick={() => onChange(step.id)}
            >
              <span className={`${styles.stepMark} ${step.done ? styles.stepDone : ""}`} aria-hidden="true">
                {step.done ? <Icon source={CheckIcon} /> : index + 1}
              </span>
              <span className={styles.stepText}>
                <span className={styles.stepLabel}>{step.label}</span>
                <span className={styles.stepStatus}>{step.busy ? "En cours…" : step.status}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function SectionHeader({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return (
    <div className={styles.sectionHeader}>
      <BlockStack gap="100">
        <Text as="h2" variant="headingLg">{title}</Text>
        <p className={styles.description}>{description}</p>
      </BlockStack>
      {action}
    </div>
  );
}

export function EmptyState({ icon, title, text, action }: { icon: IconSource; title: string; text: string; action?: ReactNode }) {
  return (
    <div className={styles.empty}>
      <span className={styles.emptyIcon} aria-hidden="true">
        <Icon source={icon} />
      </span>
      <Text as="p" variant="headingSm">{title}</Text>
      <p className={styles.description}>{text}</p>
      {action}
    </div>
  );
}

export function Progress({ label, done, total, onStop }: { label: string; done: number; total: number; onStop?: () => void }) {
  const percent = total ? Math.round((done / total) * 100) : 0;
  return (
    <div className={styles.progress}>
      <div className={styles.progressText}>
        <span role="status">{label}</span>
        <span>{total ? `${done.toLocaleString("fr-FR")} / ${total.toLocaleString("fr-FR")} (${percent} %)` : ""}</span>
        {onStop ? <Button onClick={onStop}>Arrêter</Button> : null}
      </div>
      <ProgressBar progress={percent} size="small" tone="highlight" />
    </div>
  );
}

export function SearchField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <div className={styles.search}>
      <TextField
        label={label}
        labelHidden
        placeholder={label}
        value={value}
        onChange={onChange}
        autoComplete="off"
        prefix={<Icon source={SearchIcon} />}
        clearButton
        onClearButtonClick={() => onChange("")}
      />
    </div>
  );
}

export function ProductImage({ productId, imageId, large }: { productId: string; imageId: string; large?: boolean }) {
  const [failed, setFailed] = useState("");
  const src = imageId ? `/frontend-api/admin/prestashop-integration/products/${productId}/images/${imageId}` : "";
  const className = large ? styles.imageLarge : styles.image;
  if (!src || failed === src) {
    return (
      <span className={className} role="img" aria-label="Pas d’image">
        <Icon source={ImageIcon} tone="subdued" />
      </span>
    );
  }
  // Decorative: the product name is written beside it.
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={className} src={src} alt="" loading="lazy" onError={() => setFailed(src)} />;
}

export function Stock({ quantity, known }: { quantity: string; known: boolean }) {
  if (!known) return <Badge tone="warning">Non lisible</Badge>;
  const count = Number(quantity) || 0;
  return <Badge tone={count > 0 ? "success" : "critical"}>{count > 0 ? `${count.toLocaleString("fr-FR")} en stock` : `Rupture (${count})`}</Badge>;
}

/** The import button stays in view at the bottom of a long list. */
export function ActionBar({ summary, children }: { summary: string; children: ReactNode }) {
  return (
    <div className={styles.actionBar}>
      <span role="status">{summary}</span>
      <div className={styles.actions}>{children}</div>
    </div>
  );
}
