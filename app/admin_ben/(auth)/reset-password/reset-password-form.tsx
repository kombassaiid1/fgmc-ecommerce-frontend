"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { resetAdminPassword } from "@/lib/api/admin-password";
import { AuthFrame, Field, FormError, Submit } from "../auth-ui";
import styles from "../auth.module.css";

const MIN_PASSWORD = 8;

export function ResetPasswordForm({ token }: { token: string }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (password !== confirm) {
      setError("Les deux mots de passe sont différents. Saisissez-les à nouveau.");
      return;
    }
    setError("");
    setPending(true);
    try {
      await resetAdminPassword(token, password);
      setDone(true);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "La modification a échoué. Réessayez dans un instant.");
    } finally {
      setPending(false);
    }
  }

  if (done || !token) {
    return (
      <AuthFrame
        title={done ? "Mot de passe modifié" : "Lien incomplet"}
        intro={done ? "Vous pouvez vous connecter avec votre nouveau mot de passe." : "Ouvrez le lien reçu par e-mail, ou demandez-en un nouveau."}>
        <Link href={done ? "/admin_ben/login" : "/admin_ben/forgot-password"} className={styles.submit}>
          {done ? "Se connecter" : "Demander un nouveau lien"}
        </Link>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame title="Nouveau mot de passe" intro="Choisissez un mot de passe que vous n’utilisez nulle part ailleurs.">
      <form onSubmit={submit} className={styles.form}>
        <FormError>{error}</FormError>
        <Field id="password" label="Nouveau mot de passe" type="password" autoComplete="new-password" value={password} onChange={setPassword} minLength={MIN_PASSWORD} maxLength={72} hint={`Au moins ${MIN_PASSWORD} caractères.`} required autoFocus />
        <Field id="confirm" label="Confirmez le mot de passe" type="password" autoComplete="new-password" value={confirm} onChange={setConfirm} required />
        <Submit pending={pending} busy="Enregistrement…">Enregistrer le mot de passe</Submit>
        <Link href="/admin_ben/forgot-password" className={styles.link}>Demander un nouveau lien</Link>
      </form>
    </AuthFrame>
  );
}
