"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { requestAdminPasswordReset } from "@/lib/api/admin-password";
import { AuthFrame, Field, FormError, Submit } from "../auth-ui";
import styles from "../auth.module.css";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setPending(true);
    try {
      await requestAdminPasswordReset(email.trim());
      setSent(true);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "L’envoi a échoué. Réessayez dans un instant.");
    } finally {
      setPending(false);
    }
  }

  if (sent) {
    return (
      <AuthFrame
        title="Consultez votre boîte mail"
        intro={<>Si un compte existe pour <strong>{email.trim()}</strong>, un lien vient de partir. Il est valable 15 minutes. Pensez à regarder dans les indésirables.</>}>
        <div className={styles.form}>
          <Link href="/admin_ben/login" className={styles.submit}>Revenir à la connexion</Link>
          <button type="button" className={styles.link} onClick={() => setSent(false)}>Utiliser une autre adresse</button>
        </div>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title="Mot de passe oublié" intro="Indiquez l’adresse e-mail de votre compte. Nous vous envoyons un lien pour choisir un nouveau mot de passe.">
      <form onSubmit={submit} className={styles.form}>
        <FormError>{error}</FormError>
        <Field id="email" label="Adresse e-mail" type="email" autoComplete="email" value={email} onChange={setEmail} required autoFocus />
        <Submit pending={pending} busy="Envoi…">Envoyer le lien</Submit>
        <Link href="/admin_ben/login" className={styles.link}>Revenir à la connexion</Link>
      </form>
    </AuthFrame>
  );
}
