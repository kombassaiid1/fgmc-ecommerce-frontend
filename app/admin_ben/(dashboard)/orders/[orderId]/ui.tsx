"use client";

/** The order page's own building blocks, in the shop's style. */
import { Children, type ReactNode } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { Popover as Menu } from "radix-ui";

import { pmFonts } from "../../products/fonts";
import { Modal as Dialog } from "../../products/modal";
import "../../products/products-table.css";
import "../../products/marques/brands.css";
import "./order-detail.css";

const px = (gap?: string) => (gap ? Number(gap) / 25 : 0);
const cx = (...names: Array<string | false | null | undefined>) => names.filter(Boolean).join(" ");

export function Card({ padding, children }: { padding?: "0"; children: ReactNode }) {
  return <div className={cx("od-card", padding !== "0" && "is-padded")}>{children}</div>;
}

export function BlockStack({ gap, children }: { gap?: string; children: ReactNode }) {
  return <div className="od-block" style={{ gap: px(gap) }}>{children}</div>;
}

const PLACE = { start: "flex-start", center: "center", end: "flex-end", "space-between": "space-between" } as const;

export function InlineStack({ gap, align, blockAlign, wrap = true, children }: { gap?: string; align?: keyof typeof PLACE; blockAlign?: "start" | "center" | "end"; wrap?: boolean; children: ReactNode }) {
  return (
    <div style={{ display: "flex", flexWrap: wrap ? "wrap" : "nowrap", gap: px(gap), justifyContent: align && PLACE[align], alignItems: blockAlign && PLACE[blockAlign] }}>
      {children}
    </div>
  );
}

export function InlineGrid({ children }: { columns?: unknown; gap?: string; alignItems?: string; children: ReactNode }) {
  return <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">{children}</div>;
}

export function Box({ padding, paddingBlockStart, borderWidth, borderStyle, background, children }: { padding?: string; paddingBlockStart?: string; borderWidth?: string; borderColor?: string; borderRadius?: string; borderStyle?: "dashed"; background?: string; children: ReactNode }) {
  return (
    <div
      className={cx((borderWidth || borderStyle) && "od-box", background && "od-wash")}
      style={{ padding: px(padding), paddingTop: paddingBlockStart === undefined ? undefined : px(paddingBlockStart), borderStyle }}
    >
      {children}
    </div>
  );
}

export function Divider() {
  return <hr className="od-rule" />;
}

export function Text({ as: Tag, variant = "bodyMd", tone, fontWeight, children }: { as: "h2" | "h3" | "p" | "span"; variant?: "bodySm" | "bodyMd" | "headingSm" | "headingMd"; tone?: "critical" | "disabled" | "subdued"; fontWeight?: "semibold"; children: ReactNode }) {
  return <Tag className={cx("od-text", `is-${variant}`, tone && `is-${tone}`, fontWeight && "is-strong")}>{children}</Tag>;
}

export function Badge({ tone, children }: { tone?: "attention" | "info" | "success"; children: ReactNode }) {
  return <span className={cx("od-badge", tone && `is-${tone}`)}>{children}</span>;
}

export function Spinner({ accessibilityLabel, size }: { accessibilityLabel: string; size?: "large" }) {
  return <Loader2 className="pm-spin" style={size ? { width: 32, height: 32 } : undefined} role="status" aria-label={accessibilityLabel} />;
}

type ButtonProps = Omit<React.ComponentProps<"button">, "children"> & {
  variant?: "plain" | "primary" | "secondary" | "tertiary";
  tone?: "critical";
  size?: "slim";
  url?: string;
  external?: boolean;
  loading?: boolean;
  icon?: React.ComponentType<{ "aria-hidden"?: boolean }>;
  accessibilityLabel?: string;
  children?: ReactNode;
};

export function Button({ variant = "secondary", tone, size, url, external, loading, icon: Icon, accessibilityLabel, disabled, className, children, ...rest }: ButtonProps) {
  const classes = cx("od-btn", `is-${variant}`, tone && "is-critical", size && "is-slim", Icon && !children && "is-icon", className);
  const content = (
    <>
      {loading ? <Loader2 className="pm-spin" aria-hidden="true" /> : Icon ? <Icon aria-hidden /> : null}
      {children}
    </>
  );
  if (url) {
    return external ? (
      <a className={classes} href={url} target="_blank" rel="noopener noreferrer" aria-label={accessibilityLabel}>{content}</a>
    ) : (
      <Link className={classes} href={url} aria-label={accessibilityLabel}>{content}</Link>
    );
  }
  return (
    <button type="button" {...rest} className={classes} disabled={disabled || loading} aria-busy={loading || undefined} aria-label={accessibilityLabel}>
      {content}
    </button>
  );
}

export function Banner({ tone, title, action, children }: { tone: "critical" | "warning" | "info" | "success"; title?: string; action?: { content: string; url: string }; children?: ReactNode }) {
  return (
    <div className={`od-banner is-${tone}`} role={tone === "critical" ? "alert" : "status"}>
      {title ? <strong>{title}</strong> : null}
      {Children.count(children) ? <div>{children}</div> : null}
      {action ? <Link href={action.url}>{action.content}</Link> : null}
    </div>
  );
}

function Field({ label, hidden, required, help, count, children }: { label: string; hidden?: boolean; required?: boolean; help?: string; count?: string; children: ReactNode }) {
  return (
    <div className="od-field">
      <label>
        <span className={hidden ? "visually-hidden" : "od-label"}>
          {label}
          {required ? <i aria-hidden="true"> *</i> : null}
        </span>
        {children}
      </label>
      {help ? <small>{help}</small> : null}
      {count ? <small className="od-count">{count}</small> : null}
    </div>
  );
}

export function TextField({ label, value, onChange, type = "text", helpText, labelHidden, multiline, readOnly, disabled, maxLength, showCharacterCount, requiredIndicator, inputMode, autoComplete }: {
  label: string;
  value: string;
  onChange?: (value: string) => void;
  type?: string;
  helpText?: string;
  labelHidden?: boolean;
  multiline?: number | boolean;
  readOnly?: boolean;
  disabled?: boolean;
  maxLength?: number;
  showCharacterCount?: boolean;
  requiredIndicator?: boolean;
  inputMode?: "decimal";
  autoComplete?: string;
}) {
  const shared = { value, readOnly, disabled, maxLength, autoComplete, inputMode, required: requiredIndicator, onChange: (event: { target: { value: string } }) => onChange?.(event.target.value) };
  return (
    <Field label={label} hidden={labelHidden} required={requiredIndicator} help={helpText} count={showCharacterCount && maxLength ? `${value.length}/${maxLength}` : undefined}>
      {multiline ? <textarea className="pm-input" rows={typeof multiline === "number" ? multiline : 3} {...shared} /> : <input className="pm-input" type={type} {...shared} />}
    </Field>
  );
}

export function Select({ label, options, value, onChange, placeholder, disabled }: { label: string; id?: string; options: Array<string | { label: string; value: string; disabled?: boolean }>; value: string; onChange: (value: string) => void; placeholder?: string; disabled?: boolean }) {
  return (
    <Field label={label}>
      <select className="pm-input" value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
        {placeholder ? <option value="" disabled>{placeholder}</option> : null}
        {options.map((option) => (typeof option === "string" ? <option key={option} value={option}>{option}</option> : <option key={option.value} value={option.value} disabled={option.disabled}>{option.label}</option>))}
      </select>
    </Field>
  );
}

export function FormLayout({ children }: { children: ReactNode }) {
  return <div className="od-block" style={{ gap: 14 }}>{children}</div>;
}
FormLayout.Group = function Group({ children }: { children: ReactNode }) {
  return <div className="od-group">{children}</div>;
};

export function Collapsible({ open, id, children }: { open: boolean; id: string; transition?: unknown; children: ReactNode }) {
  return <div id={id} hidden={!open}>{children}</div>;
}

export function Popover({ active, onClose, activator, children }: { active: boolean; onClose: () => void; activator: React.ReactElement; children: ReactNode }) {
  return (
    <Menu.Root open={active} onOpenChange={(open) => !open && onClose()}>
      <Menu.Trigger asChild>{activator}</Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className={`pm pm-menu ${pmFonts}`} align="end" sideOffset={4}>{children}</Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

export function ActionList({ items }: { items: Array<{ content: string; onAction: () => void }> }) {
  return (
    <div className="od-actions">
      {items.map((item) => (
        <button key={item.content} type="button" onClick={item.onAction}>{item.content}</button>
      ))}
    </div>
  );
}

type ModalAction = { content: string; onAction: () => void; loading?: boolean; disabled?: boolean };

export function Modal({ open, title, onClose, primaryAction, secondaryActions = [], children }: { open: boolean; title: string; onClose: () => void; primaryAction: ModalAction; secondaryActions?: ModalAction[]; children: ReactNode }) {
  if (!open) return null;
  return (
    <Dialog
      title={title}
      className="br-xfer od-dialog"
      busy={primaryAction.loading}
      onClose={onClose}
      footer={
        <>
          {secondaryActions.map((action) => (
            <button key={action.content} type="button" className="pm-btn br-cancel" disabled={action.disabled} onClick={action.onAction}>{action.content}</button>
          ))}
          <button type="button" className="pm-btn br-save" disabled={primaryAction.disabled || primaryAction.loading} onClick={primaryAction.onAction}>
            {primaryAction.loading ? <Loader2 className="pm-spin" aria-hidden="true" /> : null}
            {primaryAction.content}
          </button>
        </>
      }
    >
      {children}
    </Dialog>
  );
}
Modal.Section = function Section({ children }: { children: ReactNode }) {
  return <>{children}</>;
};

export function SkeletonBodyText({ lines = 3 }: { lines?: number }) {
  return (
    <div className="od-skeleton" aria-hidden="true">
      {Array.from({ length: lines }, (_, index) => <span key={index} />)}
    </div>
  );
}
