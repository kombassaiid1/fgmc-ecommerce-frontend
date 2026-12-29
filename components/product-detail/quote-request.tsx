"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  PiCheckBold as Check,
  PiFileTextDuotone as FileText,
  PiMagnifyingGlassBold as Search,
  PiMinusBold as Minus,
  PiPackageDuotone as Package,
  PiPlusBold as Plus,
  PiSpinnerGapBold as Spinner,
  PiWarningCircleFill as Warning,
  PiXBold as Close,
} from "react-icons/pi";

import { PhoneField, type PhoneFieldHandle } from "@/components/shared/phone-field";
import { OptimizedImage } from "@/components/shared/optimized-image";
import { apiRequest } from "@/lib/api/http-client";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMPTY = { name: "", email: "", phone: "", note: "", website: "" };
const MAX_QUANTITY = 999;

type QuoteRequestProps = {
  productTitle: string;
  sku?: string | null;
  image?: string | null;
  quantity: number;
  disabled?: boolean;
  /** "similar": the product can no longer be ordered, the client asks for another one instead. */
  kind?: "quote" | "similar";
  className?: string;
};

/** « Demander un devis », or « Demander un produit similaire »: sends the request through the shop's contact endpoint. */
export function QuoteRequest({ productTitle, sku, image, quantity, disabled, kind = "quote", className = "pd-quote" }: QuoteRequestProps) {
  const id = useId();
  const similar = kind === "similar";
  const openLabel = similar ? "Demander un produit similaire" : "Demander un devis";
  const Icon = similar ? Search : FileText;
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(EMPTY);
  const [qty, setQty] = useState(quantity);
  const [errors, setErrors] = useState<Partial<Record<"name" | "email", string>>>({});
  const phone = useRef<PhoneFieldHandle>(null);
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [failure, setFailure] = useState("");
  const [sentTo, setSentTo] = useState("");
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const set = (key: keyof typeof values) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setValues((current) => ({ ...current, [key]: event.target.value }));

  function openDialog() {
    setQty(quantity);
    setOpen(true);
  }

  /** Every way out (button, backdrop, Escape) ends here: a sent request leaves a blank form for next time. */
  function dismiss() {
    setOpen(false);
    setStatus((current) => {
      if (current === "sent") {
        setValues(EMPTY);
        setErrors({});
        setFailure("");
        setSentTo("");
        phone.current?.reset();
        return "idle";
      }
      return current;
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const next: typeof errors = {};
    if (!values.name.trim()) next.name = "Indiquez votre nom.";
    if (!EMAIL.test(values.email.trim())) next.email = "Indiquez une adresse e-mail valide.";
    // Checks the phone number too and shows its problem under the field.
    const phoneProblem = phone.current?.validate();
    setErrors(next);
    setFailure("");
    if (Object.keys(next).length > 0 || phoneProblem) return;

    const message = [
      `${similar ? "Recherche d’un produit similaire à" : "Demande de devis :"} ${productTitle}`,
      sku ? `Référence : ${sku}` : null,
      similar ? null : `Quantité souhaitée : ${qty}`,
      typeof window !== "undefined" ? `Page : ${window.location.href}` : null,
      values.note.trim() ? `\nMessage du client :\n${values.note.trim()}` : null,
    ].filter(Boolean).join("\n");

    setStatus("sending");
    try {
      await apiRequest({
        path: "/contact",
        method: "POST",
        body: JSON.stringify({
          name: values.name.trim(),
          email: values.email.trim(),
          ...(values.phone.trim() ? { phone: values.phone.trim() } : {}),
          subject: `${similar ? "Produit similaire" : "Demande de devis"} - ${productTitle}`.slice(0, 160),
          message,
          website: values.website,
        }),
      });
      setSentTo(values.email.trim());
      // Cleared at once: whatever happens next, the form is blank when it opens again.
      setValues(EMPTY);
      setErrors({});
      phone.current?.reset();
      setStatus("sent");
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "La demande n’a pas pu être envoyée. Réessayez dans un instant.");
      setStatus("idle");
    }
  }

  const sending = status === "sending";
  const field = (key: "name" | "email") => ({ "aria-invalid": Boolean(errors[key]), "aria-describedby": errors[key] ? `${id}-${key}-err` : undefined });

  return (
    <>
      <button type="button" className={className} disabled={disabled} onClick={openDialog}>
        <Icon className="size-5" aria-hidden="true" />
        {openLabel}
      </button>

      <dialog
        ref={dialogRef}
        className="pd-quote-dialog"
        aria-labelledby={`${id}-title`}
        onClose={dismiss}
        onClick={(event) => { if (event.target === event.currentTarget) dismiss(); }}>
        <div className="pd-quote-box">
          <button type="button" className="pd-quote-x" onClick={dismiss} aria-label="Fermer">
            <Close className="size-5" aria-hidden="true" />
          </button>

          {status === "sent" ? (
            <div className="pd-quote-sent" role="status">
              <span className="pd-quote-sent-icon"><Check className="size-8" aria-hidden="true" /></span>
              <h2 id={`${id}-title`}>Demande envoyée</h2>
              <p>
                {similar ? "Nous cherchons un produit proche de" : "Nous préparons votre devis pour"} <b>{productTitle}</b> et vous répondons à <b>{sentTo}</b>.
              </p>
              <button type="button" className="pd-quote-submit" onClick={dismiss}>Fermer</button>
            </div>
          ) : (
            <form onSubmit={submit} noValidate>
              <header className="pd-quote-head">
                <h2 id={`${id}-title`}>{openLabel}</h2>
                <p>{similar
                  ? "Ce produit ne peut plus être commandé. Laissez-nous vos coordonnées : nous vous dirons si nous avons un produit similaire."
                  : "Dites-nous qui vous êtes et la quantité qu’il vous faut : nous vous répondons avec un prix et un délai."}</p>
              </header>

              <div className="pd-quote-item">
                <span className="pd-quote-thumb">
                  {image ? <OptimizedImage src={image} alt="" fill sizes="72px" /> : <Package className="size-7" aria-hidden="true" />}
                </span>
                <span className="pd-quote-item-text">
                  <b>{productTitle}</b>
                  {sku ? <small>Réf. {sku}</small> : null}
                </span>
                {similar ? null : <span className="pd-quote-qty" role="group" aria-label="Quantité souhaitée">
                  <button type="button" onClick={() => setQty((value) => Math.max(1, value - 1))} disabled={qty <= 1} aria-label="Diminuer la quantité"><Minus className="size-4" aria-hidden="true" /></button>
                  <output aria-live="polite">{qty}</output>
                  <button type="button" onClick={() => setQty((value) => Math.min(MAX_QUANTITY, value + 1))} disabled={qty >= MAX_QUANTITY} aria-label="Augmenter la quantité"><Plus className="size-4" aria-hidden="true" /></button>
                </span>}
              </div>

              {/* The stitched seam: the one flourish, after the sewing theme of the shop. */}
              <div className="pd-quote-seam" aria-hidden="true" />

              <div className="pd-quote-grid">
                <label>
                  <span>Nom <i aria-hidden="true">*</i></span>
                  <input type="text" value={values.name} onChange={set("name")} autoComplete="name" required {...field("name")} />
                  {errors.name ? <em id={`${id}-name-err`} role="alert"><Warning className="size-4" aria-hidden="true" />{errors.name}</em> : null}
                </label>
                <label>
                  <span>E-mail <i aria-hidden="true">*</i></span>
                  <input type="email" value={values.email} onChange={set("email")} autoComplete="email" inputMode="email" required {...field("email")} />
                  {errors.email ? <em id={`${id}-email-err`} role="alert"><Warning className="size-4" aria-hidden="true" />{errors.email}</em> : null}
                </label>
                <div className="pd-quote-wide pd-quote-field">
                  <label htmlFor={`${id}-phone`}>Téléphone <small>facultatif</small></label>
                  <PhoneField ref={phone} id={`${id}-phone`} value={values.phone} onChange={(number) => setValues((current) => ({ ...current, phone: number }))} />
                </div>
                <label className="pd-quote-wide">
                  <span>Précisions <small>facultatif</small></span>
                  <textarea rows={3} value={values.note} onChange={set("note")} maxLength={2000} placeholder={similar ? "Votre machine, votre usage, une référence…" : "Livraison, accessoires, délai souhaité…"} />
                </label>
              </div>
              {/* Honeypot, left empty by people. */}
              <input type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" value={values.website} onChange={set("website")} className="pd-quote-trap" />

              {failure ? <p role="alert" className="pd-quote-fail"><Warning className="size-5" aria-hidden="true" />{failure}</p> : null}
              <button type="submit" className="pd-quote-submit" disabled={sending}>
                {sending ? <Spinner className="size-5 animate-spin" aria-hidden="true" /> : <Icon className="size-5" aria-hidden="true" />}
                {sending ? "Envoi en cours…" : "Envoyer la demande"}
              </button>
              <p className="pd-quote-note">Vos informations ne servent qu’à vous répondre.</p>
            </form>
          )}
        </div>
      </dialog>
    </>
  );
}
