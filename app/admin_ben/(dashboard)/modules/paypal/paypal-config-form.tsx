"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, Check, CircleAlert, CircleCheck, Copy, ExternalLink, Loader2, PlugZap } from "lucide-react";
import { pmFonts } from "../../products/fonts";
import "../../products/products-table.css";
import "../../products/marques/brands.css";
import "./paypal.css";

type Environment = "sandbox" | "live";
type EnvView = { clientId: string; webhookId: string; secretSet: boolean; ready: boolean };
type Config = { mode: Environment; sandbox: EnvView; live: EnvView; webhookUrl: string };
type Draft = { clientId: string; secret: string; webhookId: string };
// `at` keeps each answer next to the button that asked for it.
type Notice = { at: "save" | Environment; ok: boolean; message: string };

const API = "/frontend-api/admin/paypal-integration";
const titles: Record<Environment, string> = { sandbox: "Sandbox", live: "Live" };
const hints: Record<Environment, string> = { sandbox: "Comptes de test, aucun argent débité.", live: "Vrais paiements, encaissés sur votre compte." };

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init });
  const data = await response.json();
  if (!response.ok) throw new Error(Array.isArray(data.message) ? data.message.join(" ") : data.message || "Opération impossible.");
  return data as T;
}

const reason = (error: unknown) => (error instanceof Error ? error.message : "Opération impossible.");

export default function PayPalConfigForm() {
  const [config, setConfig] = useState<Config | null>(null);
  const [mode, setMode] = useState<Environment>("sandbox");
  const [drafts, setDrafts] = useState<Record<Environment, Draft> | null>(null);
  const [busy, setBusy] = useState<"save" | Environment | "">("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [loadError, setLoadError] = useState("");
  const [liveConfirmed, setLiveConfirmed] = useState(false);
  const [copied, setCopied] = useState(false);

  const apply = useCallback((data: Config) => {
    const draft = (view: EnvView): Draft => ({ clientId: view.clientId, webhookId: view.webhookId, secret: "" });
    setConfig(data);
    setMode(data.mode);
    setDrafts({ sandbox: draft(data.sandbox), live: draft(data.live) });
    setLiveConfirmed(false);
  }, []);

  useEffect(() => {
    request<Config>(API).then(apply).catch((error: unknown) => setLoadError(reason(error)));
  }, [apply]);

  if (loadError || !config || !drafts) {
    return (
      <Shell>
        {loadError ? (
          <p className="pm-alert" role="alert">{loadError}</p>
        ) : (
          <div className="pp-skeleton" aria-busy="true" aria-label="Chargement de la configuration PayPal" />
        )}
      </Shell>
    );
  }

  const switchingToLive = mode === "live" && config.mode !== "live";
  const dirty =
    mode !== config.mode ||
    (["sandbox", "live"] as const).some(
      (env) => drafts[env].secret !== "" || drafts[env].clientId !== config[env].clientId || drafts[env].webhookId !== config[env].webhookId,
    );

  async function copyWebhook(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard refused: the address stays selectable in the field.
    }
  }

  function setDraft(env: Environment, field: keyof Draft, value: string) {
    setDrafts((old) => old && { ...old, [env]: { ...old[env], [field]: value.trim() } });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy("save");
    setNotice(null);
    try {
      apply(await request<Config>(API, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode, ...drafts }) }));
      setNotice({ at: "save", ok: true, message: `Configuration enregistrée. Environnement actif : ${titles[mode]}.` });
    } catch (error) {
      setNotice({ at: "save", ok: false, message: reason(error) });
    } finally {
      setBusy("");
    }
  }

  async function test(env: Environment) {
    setBusy(env);
    setNotice(null);
    try {
      await request(`${API}/test`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ environment: env }) });
      setNotice({ at: env, ok: true, message: `PayPal a accepté les identifiants ${titles[env]}.` });
    } catch (error) {
      setNotice({ at: env, ok: false, message: reason(error) });
    } finally {
      setBusy("");
    }
  }

  return (
    <Shell activeMode={config.mode}>
      <form onSubmit={save} noValidate>
        <fieldset className="pp-envs">
          <legend className="visually-hidden">Environnement PayPal actif</legend>
          {(["sandbox", "live"] as const).map((env) => {
            const view = config[env];
            const draft = drafts[env];
            const active = mode === env;
            return (
              <section key={env} className={`pm-panel pp-env${active ? " is-active" : ""}`} data-env={env} aria-labelledby={`paypal-${env}-title`}>
                <div className="pp-env-top">
                  <div>
                    <h2 id={`paypal-${env}-title`}>{titles[env]}</h2>
                    <p>{hints[env]}</p>
                  </div>
                  <label className="pp-choose">
                    <input type="radio" name="paypal-mode" value={env} checked={active} onChange={() => setMode(env)} />
                    {active ? "Actif" : "Activer"}
                  </label>
                </div>

                <div className="pp-fields">
                  <div className="br-field">
                    <label htmlFor={`paypal-${env}-id`}>Client ID</label>
                    <input id={`paypal-${env}-id`} className="pm-input pp-mono" value={draft.clientId} onChange={(e) => setDraft(env, "clientId", e.target.value)} autoComplete="off" spellCheck={false} />
                  </div>
                  <div className="br-field">
                    <label htmlFor={`paypal-${env}-secret`}>Secret</label>
                    <input id={`paypal-${env}-secret`} className="pm-input pp-mono" type="password" value={draft.secret} onChange={(e) => setDraft(env, "secret", e.target.value)} placeholder={view.secretSet ? "•••••••• enregistré" : ""} autoComplete="new-password" spellCheck={false} />
                    <small>{view.secretSet ? "Laissez vide pour garder le secret actuel." : "Chiffré sur le serveur dès l’enregistrement."}</small>
                  </div>
                  <div className="br-field">
                    <label htmlFor={`paypal-${env}-webhook`}>Webhook ID</label>
                    <input id={`paypal-${env}-webhook`} className="pm-input pp-mono" value={draft.webhookId} onChange={(e) => setDraft(env, "webhookId", e.target.value)} autoComplete="off" spellCheck={false} />
                    <small>Sans lui, un paiement en vérification reste « en attente ».</small>
                  </div>
                </div>

                <div className="pp-env-foot">
                  <span className="pp-state" data-ready={view.ready}>{view.ready ? "Identifiants enregistrés" : "Identifiants manquants"}</span>
                  <button type="button" className="pm-btn pp-test" onClick={() => void test(env)} disabled={!view.ready || Boolean(busy) || Boolean(draft.secret)} title={draft.secret ? "Enregistrez le nouveau secret avant de tester." : undefined}>
                    {busy === env ? <Loader2 className="pm-spin" aria-hidden="true" /> : <PlugZap aria-hidden="true" />}
                    Tester
                  </button>
                  {notice?.at === env ? <Answer notice={notice} /> : null}
                </div>
              </section>
            );
          })}
        </fieldset>

        <section className="pm-panel pp-hook" aria-labelledby="paypal-hook-title">
          <div>
            <h2 id="paypal-hook-title">Webhook PayPal</h2>
            <p>
              Ajoutez cette adresse dans votre application PayPal avec les événements <code>PAYMENT.CAPTURE.COMPLETED</code> et{" "}
              <code>PAYMENT.CAPTURE.DECLINED</code>, puis collez le Webhook ID ci-dessus.
            </p>
          </div>
          {config.webhookUrl ? (
            <div className="pp-url">
              <input readOnly className="pm-input pp-mono" aria-label="Adresse du webhook" value={config.webhookUrl} onFocus={(e) => e.currentTarget.select()} />
              <button type="button" className="pm-btn" onClick={() => void copyWebhook(config.webhookUrl)}>
                {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                <span aria-live="polite">{copied ? "Copié" : "Copier"}</span>
              </button>
            </div>
          ) : (
            <p className="pp-nourl">Définissez API_BASE_URL sur le serveur pour afficher l’adresse publique.</p>
          )}
        </section>

        <div className="pp-save">
          {switchingToLive ? (
            <label className="pp-confirm">
              <input type="checkbox" checked={liveConfirmed} onChange={(e) => setLiveConfirmed(e.target.checked)} />
              <span><strong>Passer en mode Live.</strong> Les prochains paiements seront réels.</span>
            </label>
          ) : notice?.at === "save" ? (
            <Answer notice={notice} />
          ) : (
            <p className="pp-pending">{dirty ? "Modifications non enregistrées." : "Aucune modification."}</p>
          )}
          <button type="submit" className="pp-submit" disabled={Boolean(busy) || (switchingToLive && !liveConfirmed)}>
            {busy === "save" ? <Loader2 className="pm-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}
            Enregistrer
          </button>
        </div>
      </form>
    </Shell>
  );
}

function Answer({ notice }: { notice: Notice }) {
  return (
    <p className="pp-answer" data-ok={notice.ok} role={notice.ok ? "status" : "alert"}>
      {notice.ok ? <CircleCheck aria-hidden="true" /> : <CircleAlert aria-hidden="true" />}
      {notice.message}
    </p>
  );
}

function Shell({ activeMode, children }: { activeMode?: Environment; children: React.ReactNode }) {
  return (
    <div className={`pm br pp ${pmFonts}`}>
      <Link href="/admin_ben/modules" className="pp-back">
        <ArrowLeft aria-hidden="true" /> Modules
      </Link>
      <header className="br-head">
        <div>
          <div className="pp-title">
            <h1>PayPal</h1>
            {activeMode ? <span className="pp-live" data-env={activeMode}>En service : {titles[activeMode]}</span> : null}
          </div>
          <p>PayPal et paiement en 4X, proposé automatiquement de 30 € à 2 000 €.</p>
        </div>
        <a className="pm-btn" href="https://developer.paypal.com/dashboard/" target="_blank" rel="noreferrer">
          Apps &amp; Credentials <ExternalLink aria-hidden="true" />
        </a>
      </header>
      {children}
    </div>
  );
}
