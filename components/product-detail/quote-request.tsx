"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  PiCheckBold as Check,
  PiFileTextDuotone as FileText,
  PiMinusBold as Minus,
  PiPackageDuotone as Package,
  PiPlusBold as Plus,
  PiSpinnerGapBold as Spinner,
  PiWarningCircleFill as Warning,
  PiXBold as Close,
} from "react-icons/pi";

import PhoneInput, { isValidPhoneNumber, type Country } from "react-phone-number-input";
import flags from "react-phone-number-input/flags";
import french from "react-phone-number-input/locale/fr.json";
import "react-phone-number-input/style.css";

import { CountrySelect } from "@/components/product-detail/country-select";

import { OptimizedImage } from "@/components/shared/optimized-image";
import { apiRequest } from "@/lib/api/http-client";

const CODE_ERROR = "Cet indicatif n’existe pas. Choisissez un pays dans la liste ou saisissez un indicatif valide, par exemple +33.";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMPTY = { name: "", email: "", phone: "", note: "", website: "" };
const MAX_QUANTITY = 999;

type QuoteRequestProps = {
  productTitle: string;
  sku?: string | null;
  image?: string | null;
  quantity: number;
  disabled?: boolean;
};

/** « Demander un devis » for products sold « Sur commande »: sends the request through the shop's contact endpoint. */
export function QuoteRequest({ productTitle, sku, image, quantity, disabled }: QuoteRequestProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(EMPTY);
  const [qty, setQty] = useState(quantity);
  const [errors, setErrors] = useState<Partial<Record<"name" | "email" | "phone", string>>>({});
  // A new key rebuilds the phone field, which also puts its country back to France.
  const [phoneKey, setPhoneKey] = useState(0);
  // The country the typed code points to; undefined when the code is one that does not exist.
  const [country, setCountry] = useState<Country | undefined>("FR");
  // What is in the number box, as typed: an unknown code gives no usable value, so the text itself is checked.
  const [typed, setTyped] = useState("");
  const [phoneTouched, setPhoneTouched] = useState(false);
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

  function resetPhone() {
    setPhoneKey((key) => key + 1);
    setCountry("FR");
    setTyped("");
    setPhoneTouched(false);
  }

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
        resetPhone();
        return "idle";
      }
      return current;
    });
  }

  // « +999 »: digits after the plus sign, and no country has that code.
  const typedDigits = typed.replace(/\D/g, "");
  const unknownCode = !country && typed.trim().startsWith("+") && typedDigits.length > 0;
  // Codes are at most three digits long: from the third one the answer is final, before that it may still be on its way.
  const liveCodeError = unknownCode && (typedDigits.length >= 3 || phoneTouched) ? CODE_ERROR : "";
  const phoneError = errors.phone || liveCodeError;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const next: typeof errors = {};
    if (!values.name.trim()) next.name = "Indiquez votre nom.";
    if (!EMAIL.test(values.email.trim())) next.email = "Indiquez une adresse e-mail valide.";
    if (unknownCode) next.phone = CODE_ERROR;
    else if (values.phone && !isValidPhoneNumber(values.phone)) next.phone = "Ce numéro n’est pas valide pour le pays choisi.";
    setErrors(next);
    setFailure("");
    if (Object.keys(next).length > 0) return;

    const message = [
      `Demande de devis : ${productTitle}`,
      sku ? `Référence : ${sku}` : null,
      `Quantité souhaitée : ${qty}`,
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
          subject: `Demande de devis - ${productTitle}`.slice(0, 160),
          message,
          website: values.website,
        }),
      });
      setSentTo(values.email.trim());
      // Cleared at once: whatever happens next, the form is blank when it opens again.
      setValues(EMPTY);
      setErrors({});
      resetPhone();
      setStatus("sent");
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "La demande n’a pas pu être envoyée. Réessayez dans un instant.");
      setStatus("idle");
    }
  }

  const sending = status === "sending";
  const field = (key: "name" | "email" | "phone") => {
    const message = key === "phone" ? phoneError : errors[key];
    return { "aria-invalid": Boolean(message), "aria-describedby": message ? `${id}-${key}-err` : undefined };
  };

  return (
    <>
      <button type="button" className="pd-quote" disabled={disabled} onClick={openDialog}>
        <FileText className="size-5" aria-hidden="true" />
        Demander un devis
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
                Nous préparons votre devis pour <b>{productTitle}</b> et vous répondons à <b>{sentTo}</b>.
              </p>
              <button type="button" className="pd-quote-submit" onClick={dismiss}>Fermer</button>
            </div>
          ) : (
            <form onSubmit={submit} noValidate>
              <header className="pd-quote-head">
                <h2 id={`${id}-title`}>Demander un devis</h2>
                <p>Dites-nous qui vous êtes et la quantité qu’il vous faut : nous vous répondons avec un prix et un délai.</p>
              </header>

              <div className="pd-quote-item">
                <span className="pd-quote-thumb">
                  {image ? <OptimizedImage src={image} alt="" fill sizes="72px" /> : <Package className="size-7" aria-hidden="true" />}
                </span>
                <span className="pd-quote-item-text">
                  <b>{productTitle}</b>
                  {sku ? <small>Réf. {sku}</small> : null}
                </span>
                <span className="pd-quote-qty" role="group" aria-label="Quantité souhaitée">
                  <button type="button" onClick={() => setQty((value) => Math.max(1, value - 1))} disabled={qty <= 1} aria-label="Diminuer la quantité"><Minus className="size-4" aria-hidden="true" /></button>
                  <output aria-live="polite">{qty}</output>
                  <button type="button" onClick={() => setQty((value) => Math.min(MAX_QUANTITY, value + 1))} disabled={qty >= MAX_QUANTITY} aria-label="Augmenter la quantité"><Plus className="size-4" aria-hidden="true" /></button>
                </span>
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
                <div
                  className="pd-quote-wide pd-quote-field"
                  onInput={(event) => {
                    if (event.target instanceof HTMLInputElement && event.target.id === `${id}-phone`) {
                      setTyped(event.target.value);
                      setErrors((current) => ({ ...current, phone: undefined }));
                    }
                  }}>
                  <label htmlFor={`${id}-phone`}>Téléphone <small>facultatif</small></label>
                  <PhoneInput
                    key={phoneKey}
                    international
                    defaultCountry="FR"
                    countryOptionsOrder={["FR", "TN", "BE", "DE", "ES", "IT", "CH", "GB", "|", "..."]}
                    countrySelectComponent={CountrySelect}
                    flags={flags}
                    labels={french}
                    value={values.phone || undefined}
                    onChange={(phone) => setValues((current) => ({ ...current, phone: phone ?? "" }))}
                    onCountryChange={setCountry}
                    onBlur={() => setPhoneTouched(true)}
                    className="pd-quote-phone"
                    countrySelectProps={{ "aria-label": "Pays et indicatif" }}
                    numberInputProps={{ id: `${id}-phone`, autoComplete: "tel-national", ...field("phone") }}
                  />
                  {phoneError ? <em id={`${id}-phone-err`} role="alert"><Warning className="size-4" aria-hidden="true" />{phoneError}</em> : null}
                </div>
                <label className="pd-quote-wide">
                  <span>Précisions <small>facultatif</small></span>
                  <textarea rows={3} value={values.note} onChange={set("note")} maxLength={2000} placeholder="Livraison, accessoires, délai souhaité…" />
                </label>
              </div>
              {/* Honeypot, left empty by people. */}
              <input type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" value={values.website} onChange={set("website")} className="pd-quote-trap" />

              {failure ? <p role="alert" className="pd-quote-fail"><Warning className="size-5" aria-hidden="true" />{failure}</p> : null}
              <button type="submit" className="pd-quote-submit" disabled={sending}>
                {sending ? <Spinner className="size-5 animate-spin" aria-hidden="true" /> : <FileText className="size-5" aria-hidden="true" />}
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
