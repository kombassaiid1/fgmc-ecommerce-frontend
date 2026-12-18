"use client";

import { forwardRef, useImperativeHandle, useState } from "react";
import PhoneInput, { isValidPhoneNumber, type Country } from "react-phone-number-input";
import flags from "react-phone-number-input/flags";
import french from "react-phone-number-input/locale/fr.json";
import "react-phone-number-input/style.css";
import { PiWarningCircleFill as Warning } from "react-icons/pi";

import { PhoneCountrySelect } from "@/components/shared/phone-country-select";
import "./phone-field.css";

const CODE_ERROR = "Cet indicatif n’existe pas. Choisissez un pays dans la liste ou saisissez un indicatif valide, par exemple +33.";
const INVALID_ERROR = "Ce numéro n’est pas valide pour le pays choisi.";

export type PhoneFieldHandle = {
  /** Checks the number, shows the problem under the field and returns it (null when the number is fine or left empty). */
  validate: () => string | null;
  /** Empties the field and puts the country back to the default one. */
  reset: () => void;
};

type PhoneFieldProps = {
  /** Id of the number box: point the label's `htmlFor` at it. */
  id: string;
  /** The number in international form (+33612345678), or "" when empty. */
  value: string;
  onChange: (value: string) => void;
  /** "shop": storefront look. "auth": the account pages (sign-in, sign-up). */
  tone?: "shop" | "auth";
  defaultCountry?: Country;
  autoComplete?: string;
};

/**
 * A phone number with its country: a flag button opening a searchable list (name or dial code), and the number.
 * The dial code can be edited by hand: typing +216 selects Tunisia, and a code that does not exist is reported.
 */
export const PhoneField = forwardRef<PhoneFieldHandle, PhoneFieldProps>(function PhoneField(
  { id, value, onChange, tone = "shop", defaultCountry = "FR", autoComplete = "tel-national" },
  ref,
) {
  // A new key rebuilds the field, which also puts its country back to the default one.
  const [resetKey, setResetKey] = useState(0);
  // The country the typed code points to; undefined when the code is one that does not exist.
  const [country, setCountry] = useState<Country | undefined>(defaultCountry);
  // What is in the number box, as typed: an unknown code gives no usable value, so the text itself is checked.
  const [typed, setTyped] = useState("");
  const [touched, setTouched] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // « +999 »: digits after the plus sign, and no country has that code.
  const typedDigits = typed.replace(/\D/g, "");
  const unknownCode = !country && typed.trim().startsWith("+") && typedDigits.length > 0;
  // Codes are at most three digits long: from the third one the answer is final, before that it may still be on its way.
  const liveError = unknownCode && (typedDigits.length >= 3 || touched) ? CODE_ERROR : null;
  const error = submitError || liveError;

  useImperativeHandle(
    ref,
    () => ({
      validate() {
        const problem = unknownCode ? CODE_ERROR : value && !isValidPhoneNumber(value) ? INVALID_ERROR : null;
        setSubmitError(problem);
        setTouched(true);
        return problem;
      },
      reset() {
        setResetKey((key) => key + 1);
        setCountry(defaultCountry);
        setTyped("");
        setTouched(false);
        setSubmitError(null);
      },
    }),
    [unknownCode, value, defaultCountry],
  );

  return (
    <div
      className={`pf pf--${tone}`}
      onInput={(event) => {
        if (event.target instanceof HTMLInputElement && event.target.id === id) {
          setTyped(event.target.value);
          setSubmitError(null);
        }
      }}>
      <PhoneInput
        key={resetKey}
        international
        defaultCountry={defaultCountry}
        countryOptionsOrder={["FR", "TN", "BE", "DE", "ES", "IT", "CH", "GB", "|", "..."]}
        countrySelectComponent={PhoneCountrySelect}
        flags={flags}
        labels={french}
        value={value || undefined}
        onChange={(phone) => onChange(phone ?? "")}
        onCountryChange={setCountry}
        onBlur={() => setTouched(true)}
        className="pf-box"
        countrySelectProps={{ "aria-label": "Pays et indicatif" }}
        numberInputProps={{ id, autoComplete, "aria-invalid": Boolean(error), "aria-describedby": error ? `${id}-error` : undefined }}
      />
      {error ? (
        <p id={`${id}-error`} role="alert" className="pf-error">
          <Warning className="size-4" aria-hidden="true" />
          {error}
        </p>
      ) : null}
    </div>
  );
});
