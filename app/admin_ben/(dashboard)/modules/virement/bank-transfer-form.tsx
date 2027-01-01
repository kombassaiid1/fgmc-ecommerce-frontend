"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, Check, CircleAlert, CircleCheck, Loader2 } from "lucide-react";
import { bankRows } from "@/components/payments/bank-instructions";
import type { BankTransferDetails } from "@/lib/api/bank-transfer";
import { pmFonts } from "../../products/fonts";
import "../../products/products-table.css";
import "../../products/marques/brands.css";
import "../paypal/paypal.css";
import "./virement.css";

type Draft = Omit<BankTransferDetails, "configured">;

const API = "/frontend-api/admin/bank-transfer";
const FIELDS = ["holder", "iban", "bic", "bankDetails"] as const;

async function request(init?: RequestInit): Promise<BankTransferDetails> {
  const response = await fetch(API, { cache: "no-store", ...init });
  const data = await response.json();
  if (!response.ok) throw new Error(Array.isArray(data.message) ? data.message.join(" ") : data.message || "Opération impossible.");
  return data as BankTransferDetails;
}

const reason = (error: unknown) => (error instanceof Error ? error.message : "Opération impossible.");
const toDraft = ({ holder, iban, bic, bankDetails }: BankTransferDetails): Draft => ({ holder, iban, bic, bankDetails });

export default function BankTransferForm() {
  const [saved, setSaved] = useState<BankTransferDetails | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    request()
      .then((data) => {
        setSaved(data);
        setDraft(toDraft(data));
      })
      .catch((error: unknown) => setLoadError(reason(error)));
  }, []);

  if (loadError || !saved || !draft) {
    return (
      <Shell>
        {loadError ? <p className="pm-alert" role="alert">{loadError}</p> : <div className="pp-skeleton" aria-busy="true" aria-label="Chargement des coordonnées bancaires" />}
      </Shell>
    );
  }

  const dirty = FIELDS.some((field) => draft[field] !== saved[field]);
  const rows = bankRows({ configured: true, ...draft });

  function set(field: keyof Draft, value: string) {
    setDraft((old) => old && { ...old, [field]: value });
    setNotice(null);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const data = await request({ method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) });
      setSaved(data);
      setDraft(toDraft(data));
      setNotice({ ok: true, message: "Coordonnées bancaires enregistrées." });
    } catch (error) {
      setNotice({ ok: false, message: reason(error) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell configured={saved.configured}>
      <form onSubmit={save} noValidate>
        <div className="vr-grid">
          <section className="pm-panel vr-panel" aria-labelledby="vr-form-title">
            <h2 id="vr-form-title">Votre compte</h2>
            <div className="br-field">
              <label htmlFor="vr-iban">IBAN</label>
              <input id="vr-iban" className="pm-input pp-mono" value={draft.iban} onChange={(e) => set("iban", e.target.value.toUpperCase())} maxLength={50} placeholder="FR00 0000 0000 0000 0000 0000 000" autoComplete="off" spellCheck={false} />
            </div>
            <div className="br-field">
              <label htmlFor="vr-bic">BIC</label>
              <input id="vr-bic" className="pm-input pp-mono" value={draft.bic} onChange={(e) => set("bic", e.target.value.toUpperCase())} maxLength={20} autoComplete="off" spellCheck={false} />
            </div>
            <div className="br-field">
              <label htmlFor="vr-holder">Titulaire du compte</label>
              <input id="vr-holder" className="pm-input" value={draft.holder} onChange={(e) => set("holder", e.target.value)} maxLength={120} autoComplete="off" />
            </div>
            <div className="br-field">
              <label htmlFor="vr-bank">Banque</label>
              <textarea id="vr-bank" className="pm-input vr-area" rows={5} value={draft.bankDetails} onChange={(e) => set("bankDetails", e.target.value)} maxLength={500} />
              <small>Nom, agence, adresse et téléphone, une information par ligne.</small>
            </div>
          </section>

          <section className="pm-panel vr-panel vr-preview" aria-labelledby="vr-preview-title">
            <h2 id="vr-preview-title">Ce que voit le client</h2>
            {draft.iban ? (
              <dl>
                {rows.map(([term, value]) => (
                  <div key={term}>
                    <dt>{term}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p>Saisissez l’IBAN pour afficher vos coordonnées au paiement et sur la confirmation de commande.</p>
            )}
          </section>
        </div>

        <div className="pp-save">
          {notice ? (
            <p className="pp-answer" data-ok={notice.ok} role={notice.ok ? "status" : "alert"}>
              {notice.ok ? <CircleCheck aria-hidden="true" /> : <CircleAlert aria-hidden="true" />}
              {notice.message}
            </p>
          ) : (
            <p className="pp-pending">{dirty ? "Modifications non enregistrées." : "Aucune modification."}</p>
          )}
          <button type="submit" className="pp-submit" disabled={busy || !dirty}>
            {busy ? <Loader2 className="pm-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}
            Enregistrer
          </button>
        </div>
      </form>
    </Shell>
  );
}

function Shell({ configured, children }: { configured?: boolean; children: React.ReactNode }) {
  return (
    <div className={`pm br pp ${pmFonts}`}>
      <Link href="/admin_ben/modules" className="pp-back">
        <ArrowLeft aria-hidden="true" /> Modules
      </Link>
      <header className="br-head">
        <div>
          <div className="pp-title">
            <h1>Virement bancaire</h1>
            {configured !== undefined ? <span className="pp-live" data-env={configured ? "live" : "sandbox"}>{configured ? "Configuré" : "À configurer"}</span> : null}
          </div>
          <p>Les coordonnées affichées aux clients qui paient par virement.</p>
        </div>
      </header>
      {children}
    </div>
  );
}
