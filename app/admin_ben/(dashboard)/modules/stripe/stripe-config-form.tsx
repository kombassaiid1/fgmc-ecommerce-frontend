"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, Check, CircleAlert, CircleCheck, Copy, ExternalLink, Loader2, PlugZap } from "lucide-react";
import { getStripePublicConfig, type StripePublicConfig } from "@/lib/api/stripe";
import { pmFonts } from "../../products/fonts";
import "../../products/products-table.css";
import "../../products/marques/brands.css";
import "../paypal/paypal.css";
import "./stripe.css";

type Environment = "sandbox" | "live";
type EnvView = { publishableKey: string; secretKeySet: boolean; secretKeyHint: string; webhookSecretSet: boolean; ready: boolean };
type Config = { mode: Environment; sandbox: EnvView; live: EnvView; webhookUrl: string };
type Draft = { publishableKey: string; secretKey: string; webhookSecret: string };
type Account = { accountId: string; businessName: string; country: string; defaultCurrency: string; chargesEnabled: boolean };
// `at` keeps each answer next to the button that asked for it.
type Notice = { at: "save" | Environment; ok: boolean; message: string; account?: Account };

const API = "/frontend-api/admin/stripe-integration";
const ENVIRONMENTS = ["sandbox", "live"] as const;
const titles: Record<Environment, string> = { sandbox: "Sandbox", live: "Live" };
const hints: Record<Environment, string> = { sandbox: "Cartes de test, aucun argent débité.", live: "Vrais paiements, encaissés sur votre compte." };

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init });
  const data = await response.json();
  if (!response.ok) throw new Error(Array.isArray(data.message) ? data.message.join(" ") : data.message || "Opération impossible.");
  return data as T;
}

const reason = (error: unknown) => (error instanceof Error ? error.message : "Opération impossible.");

/** What is wrong with a key typed in one environment; empty when it is fine or not typed. */
function keyError(field: keyof Draft, env: Environment, value: string) {
  if (!value) return "";
  if (field === "webhookSecret") return value.startsWith("whsec_") ? "" : "Ce secret doit commencer par whsec_.";
  const tag = env === "sandbox" ? "test" : "live";
  if (field === "publishableKey") return value.startsWith(`pk_${tag}_`) ? "" : `Cette clé doit commencer par pk_${tag}_.`;
  return new RegExp(`^(sk|rk)_${tag}_`).test(value) ? "" : `Cette clé doit commencer par sk_${tag}_ ou rk_${tag}_.`;
}

export default function StripeConfigForm() {
  const [config, setConfig] = useState<Config | null>(null);
  const [methods, setMethods] = useState<StripePublicConfig | null>(null);
  const [mode, setMode] = useState<Environment>("sandbox");
  const [drafts, setDrafts] = useState<Record<Environment, Draft> | null>(null);
  const [busy, setBusy] = useState<"save" | Environment | "">("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [loadError, setLoadError] = useState("");
  const [liveConfirmed, setLiveConfirmed] = useState(false);
  const [copied, setCopied] = useState(false);

  const apply = useCallback((data: Config) => {
    const draft = (view: EnvView): Draft => ({ publishableKey: view.publishableKey, secretKey: "", webhookSecret: "" });
    setConfig(data);
    setMode(data.mode);
    setDrafts({ sandbox: draft(data.sandbox), live: draft(data.live) });
    setLiveConfirmed(false);
  }, []);

  // Which pay-later methods the active account allows; the page works without the answer.
  const readMethods = useCallback(() => {
    getStripePublicConfig().then(setMethods).catch(() => setMethods(null));
  }, []);

  useEffect(() => {
    request<Config>(API).then(apply).catch((error: unknown) => setLoadError(reason(error)));
    readMethods();
  }, [apply, readMethods]);

  if (loadError || !config || !drafts) {
    return (
      <Shell>
        {loadError ? (
          <p className="pm-alert" role="alert">{loadError}</p>
        ) : (
          <div className="pp-skeleton" aria-busy="true" aria-label="Chargement de la configuration Stripe" />
        )}
      </Shell>
    );
  }

  const switchingToLive = mode === "live" && config.mode !== "live";
  const dirty =
    mode !== config.mode ||
    ENVIRONMENTS.some((env) => drafts[env].secretKey || drafts[env].webhookSecret || drafts[env].publishableKey !== config[env].publishableKey);
  const invalid = ENVIRONMENTS.some((env) => (Object.keys(drafts[env]) as (keyof Draft)[]).some((field) => keyError(field, env, drafts[env][field])));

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
    setNotice(null);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (invalid) {
      setNotice({ at: "save", ok: false, message: "Corrigez les clés signalées en rouge avant d’enregistrer." });
      return;
    }
    setBusy("save");
    setNotice(null);
    try {
      apply(await request<Config>(API, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode, ...drafts }) }));
      setNotice({ at: "save", ok: true, message: `Configuration enregistrée. Environnement actif : ${titles[mode]}.` });
      readMethods();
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
      const account = await request<Account>(`${API}/test`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ environment: env }) });
      setNotice({ at: env, ok: true, message: "Stripe a accepté la clé.", account });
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
          <legend className="visually-hidden">Environnement Stripe actif</legend>
          {ENVIRONMENTS.map((env) => {
            const view = config[env];
            const draft = drafts[env];
            const active = mode === env;
            const id = `stripe-${env}`;
            return (
              <section key={env} className={`pm-panel pp-env${active ? " is-active" : ""}`} aria-labelledby={`${id}-title`}>
                <div className="pp-env-top">
                  <div>
                    <h2 id={`${id}-title`}>{titles[env]}</h2>
                    <p>{hints[env]}</p>
                  </div>
                  <label className="pp-choose">
                    <input type="radio" name="stripe-mode" value={env} checked={active} onChange={() => setMode(env)} />
                    {active ? "Actif" : "Activer"}
                  </label>
                </div>

                <div className="pp-fields">
                  <Field id={`${id}-pk`} label="Clé publique" value={draft.publishableKey} error={keyError("publishableKey", env, draft.publishableKey)} placeholder={env === "sandbox" ? "pk_test_…" : "pk_live_…"} onChange={(value) => setDraft(env, "publishableKey", value)} />
                  <Field
                    id={`${id}-sk`}
                    label="Clé secrète"
                    secret
                    value={draft.secretKey}
                    error={keyError("secretKey", env, draft.secretKey)}
                    placeholder={view.secretKeySet ? `${view.secretKeyHint} enregistrée` : env === "sandbox" ? "sk_test_…" : "sk_live_…"}
                    help={view.secretKeySet ? "Laissez vide pour garder la clé actuelle." : "Chiffrée sur le serveur dès l’enregistrement."}
                    onChange={(value) => setDraft(env, "secretKey", value)}
                  />
                  <Field
                    id={`${id}-wh`}
                    label="Secret du webhook"
                    secret
                    value={draft.webhookSecret}
                    error={keyError("webhookSecret", env, draft.webhookSecret)}
                    placeholder={view.webhookSecretSet ? "•••••••• enregistré" : "whsec_…"}
                    help={view.webhookSecretSet ? "Laissez vide pour garder le secret actuel." : "Sans lui, un paiement peut rester « en attente »."}
                    onChange={(value) => setDraft(env, "webhookSecret", value)}
                  />
                </div>

                <div className="pp-env-foot">
                  <span className="pp-state" data-ready={view.ready}>{view.ready ? "Clés enregistrées" : "Clés manquantes"}</span>
                  <button type="button" className="pm-btn pp-test" onClick={() => void test(env)} disabled={!view.secretKeySet || Boolean(busy) || Boolean(draft.secretKey)} title={draft.secretKey ? "Enregistrez la nouvelle clé avant de la tester." : undefined}>
                    {busy === env ? <Loader2 className="pm-spin" aria-hidden="true" /> : <PlugZap aria-hidden="true" />}
                    Tester
                  </button>
                  {notice?.at === env ? <Answer notice={notice} /> : null}
                </div>
              </section>
            );
          })}
        </fieldset>

        {methods?.enabled ? (
          <section className="pm-panel sp-methods" aria-labelledby="stripe-methods-title">
            <div>
              <h2 id="stripe-methods-title">Payer en plusieurs fois</h2>
              <p>D’après votre compte Stripe {titles[methods.mode]}. Activez-les chez Stripe pour les proposer au paiement.</p>
            </div>
            <ul>
              {([["Klarna", methods.klarna], ["Alma", methods.alma]] as const).map(([name, on]) => (
                <li key={name} className="pp-state" data-ready={Boolean(on)}>
                  {name} : {on ? "proposé" : "non activé"}
                </li>
              ))}
            </ul>
            <a className="pm-btn" href={`https://dashboard.stripe.com/${methods.mode === "sandbox" ? "test/" : ""}settings/payment_methods`} target="_blank" rel="noreferrer">
              Moyens de paiement <ExternalLink aria-hidden="true" />
            </a>
          </section>
        ) : null}

        <section className="pm-panel pp-hook" aria-labelledby="stripe-hook-title">
          <div>
            <h2 id="stripe-hook-title">Webhook Stripe</h2>
            <p>
              Ajoutez cette adresse dans Développeurs, Webhooks avec les événements <code>checkout.session.completed</code>,{" "}
              <code>checkout.session.async_payment_succeeded</code> et <code>checkout.session.async_payment_failed</code>, puis collez le secret ci-dessus.
            </p>
          </div>
          {config.webhookUrl ? (
            <div>
              <div className="pp-url">
                <input readOnly className="pm-input pp-mono" aria-label="Adresse du webhook" value={config.webhookUrl} onFocus={(e) => e.currentTarget.select()} />
                <button type="button" className="pm-btn" onClick={() => void copyWebhook(config.webhookUrl)}>
                  {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                  <span aria-live="polite">{copied ? "Copié" : "Copier"}</span>
                </button>
              </div>
              {config.webhookUrl.includes("localhost") ? (
                <p className="sp-local">
                  En local, lancez <code>stripe listen --forward-to {config.webhookUrl}</code> et utilisez le secret affiché.
                </p>
              ) : null}
            </div>
          ) : (
            <p>Définissez API_BASE_URL sur le serveur pour afficher l’adresse publique.</p>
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
          {switchingToLive && notice?.at === "save" ? <Answer notice={notice} /> : null}
          <button type="submit" className="pp-submit" disabled={Boolean(busy) || !dirty || (switchingToLive && !liveConfirmed)}>
            {busy === "save" ? <Loader2 className="pm-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}
            Enregistrer
          </button>
        </div>
      </form>
    </Shell>
  );
}

function Field({ id, label, value, onChange, error, help, placeholder, secret = false }: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error: string;
  help?: string;
  placeholder: string;
  secret?: boolean;
}) {
  const note = error || help;
  return (
    <div className={`br-field${error ? " sp-invalid" : ""}`}>
      <label htmlFor={id}>{label}</label>
      <input id={id} className="pm-input pp-mono" type={secret ? "password" : "text"} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete={secret ? "new-password" : "off"} spellCheck={false} aria-invalid={Boolean(error)} aria-describedby={note ? `${id}-note` : undefined} />
      {note ? <small id={`${id}-note`}>{note}</small> : null}
    </div>
  );
}

function Answer({ notice }: { notice: Notice }) {
  const account = notice.account;
  return (
    <div className="pp-answer" data-ok={notice.ok} role={notice.ok ? "status" : "alert"}>
      {notice.ok ? <CircleCheck aria-hidden="true" /> : <CircleAlert aria-hidden="true" />}
      <div>
        {notice.message}
        {account ? (
          <dl className="sp-account">
            <dt>Compte</dt>
            <dd>{account.businessName || account.accountId}</dd>
            <dt>Identifiant</dt>
            <dd>{account.accountId}</dd>
            <dt>Pays, devise</dt>
            <dd>{account.country || "—"}, {account.defaultCurrency?.toUpperCase() || "—"}</dd>
            <dt>Paiements</dt>
            <dd>{account.chargesEnabled ? "Activés" : "Pas encore activés"}</dd>
          </dl>
        ) : null}
      </div>
    </div>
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
            <h1>Stripe</h1>
            {activeMode ? <span className="pp-live" data-env={activeMode}>En service : {titles[activeMode]}</span> : null}
          </div>
          <p>Paiement par carte, Klarna et Alma.</p>
        </div>
        <a className="pm-btn" href="https://dashboard.stripe.com/apikeys" target="_blank" rel="noreferrer">
          Clés API <ExternalLink aria-hidden="true" />
        </a>
      </header>
      {children}
    </div>
  );
}
