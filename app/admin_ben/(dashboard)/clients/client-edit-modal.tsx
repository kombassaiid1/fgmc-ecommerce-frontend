"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";

import { DateInput } from "@/components/admin/date-input";
import { updateAdminClient, type AdminClient } from "@/lib/api/admin-clients";
import { pmFonts } from "../products/fonts";
import { Modal } from "../products/modal";
import "../products/products-table.css";
import "./client-edit-modal.css";

type Form = {
  Titre: "M" | "Mme" | "Autre";
  firstName: string;
  lastName: string;
  email: string;
  username: string;
  phoneNumber: string;
  company: string;
  numberIdFiscale: string;
  dateOfBirth: string;
  password: string;
  isActive: boolean;
  newsletter: boolean;
  partnerOffers: boolean;
};

function toForm(client: AdminClient): Form {
  return {
    Titre: client.Titre,
    firstName: client.firstName === "-" ? "" : client.firstName,
    lastName: client.lastName === "-" ? "" : client.lastName,
    email: client.email,
    username: client.username ?? "",
    phoneNumber: client.phoneNumber ?? "",
    company: client.company ?? "",
    numberIdFiscale: client.numberIdFiscale ?? "",
    dateOfBirth: client.dateOfBirth ?? "",
    password: "",
    isActive: client.isActive,
    newsletter: client.newsletter,
    partnerOffers: client.partnerOffers,
  };
}

const TITLES: Array<[Form["Titre"], string]> = [["M", "M."], ["Mme", "Mme"], ["Autre", "Autre"]];

const SWITCHES: Array<{ key: "isActive" | "newsletter" | "partnerOffers"; label: string; help: string }> = [
  { key: "isActive", label: "Compte activé", help: "Désactivé, il ne peut plus se connecter à la boutique." },
  { key: "newsletter", label: "Newsletter", help: "Reçoit la lettre d’informations." },
  { key: "partnerOffers", label: "Offres partenaires", help: "Accepte les offres des partenaires." },
];

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="ce-group">
      <legend>{title}</legend>
      <div>{children}</div>
    </fieldset>
  );
}

type Props = { client: AdminClient | null; onClose: () => void; onSaved: () => void };

export function ClientEditModal({ client, ...rest }: Props) {
  // Each opening starts from the client as it is now.
  return client ? <EditDialog key={client.id} client={client} {...rest} /> : null;
}

function EditDialog({ client, onClose, onSaved }: Props & { client: AdminClient }) {
  const formId = useId();
  const [form, setForm] = useState<Form>(() => toForm(client));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((current) => ({ ...current, [key]: value }));

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.email.trim()) {
      setError("L'adresse e-mail est obligatoire.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await updateAdminClient(client.id, {
        Titre: form.Titre,
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        email: form.email.trim(),
        username: form.username.trim(),
        phoneNumber: form.phoneNumber.trim(),
        company: form.company.trim(),
        numberIdFiscale: form.numberIdFiscale.trim(),
        dateOfBirth: form.dateOfBirth.trim(),
        isActive: form.isActive,
        newsletter: form.newsletter,
        partnerOffers: form.partnerOffers,
        ...(form.password ? { password: form.password } : {}),
      });
      onSaved();
      onClose();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Enregistrement impossible.");
    } finally {
      setSaving(false);
    }
  };

  const text = (key: "firstName" | "lastName" | "email" | "phoneNumber" | "company" | "numberIdFiscale" | "username", label: string, type = "text") => (
    <label className="ce-field">
      <span>{label}</span>
      <input type={type} className="pm-input" autoComplete="off" value={form[key]} onChange={(event) => set(key, event.target.value)} />
    </label>
  );

  return (
    <Modal
      title={`Modifier le client #${client.id.slice(-6)}`}
      wide
      className={`ce-dialog ${pmFonts}`}
      busy={saving}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="ce-btn" disabled={saving} onClick={onClose}>Annuler</button>
          <button type="submit" form={formId} className="ce-btn is-main" disabled={saving}>
            {saving ? <Loader2 className="pm-spin" aria-hidden="true" /> : null}
            Enregistrer
          </button>
        </>
      }
    >
      <form id={formId} onSubmit={(event) => void save(event)} noValidate>
        {error ? <p className="pm-alert" role="alert">{error}</p> : null}

        <Group title="Identité">
          <div className="ce-titles is-wide" role="radiogroup" aria-label="Titre">
            {TITLES.map(([value, label]) => (
              <label key={value}>
                <input type="radio" name={`${formId}-titre`} checked={form.Titre === value} onChange={() => set("Titre", value)} />
                <span>{label}</span>
              </label>
            ))}
          </div>
          {text("firstName", "Prénom")}
          {text("lastName", "Nom")}
          <div className="ce-field"><DateInput label="Date de naissance" value={form.dateOfBirth} onChange={(value) => set("dateOfBirth", value)} /></div>
        </Group>

        <Group title="Contact et société">
          {text("email", "E-mail", "email")}
          {text("phoneNumber", "Téléphone", "tel")}
          {text("company", "Société")}
          {text("numberIdFiscale", "ID fiscal")}
        </Group>

        <Group title="Connexion">
          {text("username", "Identifiant")}
          <div className="ce-field">
            <label htmlFor={`${formId}-password`}>Nouveau mot de passe</label>
            <span className="ce-password">
              <input id={`${formId}-password`} type={showPassword ? "text" : "password"} className="pm-input" autoComplete="new-password" value={form.password} onChange={(event) => set("password", event.target.value)} />
              <button type="button" aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"} aria-pressed={showPassword} onClick={() => setShowPassword((value) => !value)}>
                {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
              </button>
            </span>
            <small>Laissez vide pour garder l’actuel.</small>
          </div>
        </Group>

        <div className="ce-switches">
          {SWITCHES.map((item) => (
            <label key={item.key}>
              <span>
                <strong>{item.label}</strong>
                <small>{item.help}</small>
              </span>
              <input type="checkbox" role="switch" checked={form[item.key]} onChange={(event) => set(item.key, event.target.checked)} />
            </label>
          ))}
        </div>
      </form>
    </Modal>
  );
}
