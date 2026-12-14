"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import { AuthFrame, Field, FormError, Submit } from "../auth-ui";
import styles from "../auth.module.css";
import { adminLoginAction, type AdminLoginFormState } from "./actions";

export function AdminLoginForm() {
  const [state, formAction, pending] = useActionState<AdminLoginFormState, FormData>(adminLoginAction, {});
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  return (
    <AuthFrame title="Connexion" intro="Accédez à l’administration de FGMC.">
      <form action={formAction} className={styles.form}>
        <FormError>{state.error}</FormError>
        <Field id="email" name="email" label="Adresse e-mail" type="email" autoComplete="username" value={email} onChange={setEmail} required autoFocus />
        <Field id="password" name="password" label="Mot de passe" type="password" autoComplete="current-password" value={password} onChange={setPassword} required />
        <Link href="/admin_ben/forgot-password" className={styles.link}>
          Mot de passe oublié ?
        </Link>
        <Submit pending={pending} busy="Connexion…">Se connecter</Submit>
      </form>
    </AuthFrame>
  );
}
