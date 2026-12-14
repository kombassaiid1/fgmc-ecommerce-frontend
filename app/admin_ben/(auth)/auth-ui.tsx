"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, type InputHTMLAttributes, type ReactNode } from "react";
import { AlertCircle, ArrowLeft, Eye, EyeOff, Loader2 } from "lucide-react";

import styles from "./auth.module.css";

/** Frame of the three back-office sign-in pages: the workshop on one side, sewn to the form on the other. */
export function AuthFrame({ title, intro, children }: { title: string; intro: ReactNode; children: ReactNode }) {
  return (
    <div className={styles.page}>
      <aside className={styles.bench}>
        <Link href="/" className={styles.logo} title="Voir la boutique">
          <Image src="/logo.png" alt="FGMC, France Générale Machines à Coudre" width={180} height={72} priority />
        </Link>
        <p className={styles.motto}>L’atelier de la boutique</p>
        <p className={styles.mottoText}>Commandes, produits et clients : tout se règle ici.</p>
        {/* A row of stitches, sewn once when the page opens. */}
        <svg className={styles.stitch} viewBox="0 0 400 90" fill="none" aria-hidden="true">
          <defs>
            <mask id="sewn">
              <path className={styles.sew} d="M-10 62 C 70 10, 140 96, 222 52 S 330 30, 366 48" pathLength={1} stroke="#fff" strokeWidth="8" />
            </mask>
          </defs>
          <path d="M-10 62 C 70 10, 140 96, 222 52 S 330 30, 366 48" mask="url(#sewn)" className={styles.thread} />
          {/* The needle, its eye on the end of the thread. */}
          <g className={styles.needle}>
            <path d="M356 54 L 396 22 L 363 60 Z" />
            <ellipse cx="362" cy="52" rx="3.5" ry="1.4" transform="rotate(-40 362 52)" />
          </g>
        </svg>
      </aside>

      <main className={styles.side}>
        <div className={styles.column}>
          <h1 className={styles.title}>{title}</h1>
          <p className={styles.intro}>{intro}</p>
          {children}
          <Link href="/" className={styles.shopLink}>
            <ArrowLeft size={16} aria-hidden="true" />
            Retour à la boutique
          </Link>
        </div>
      </main>
    </div>
  );
}

type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value" | "id"> & {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: ReactNode;
};

export function Field({ id, label, value, onChange, hint, type = "text", ...input }: FieldProps) {
  const [shown, setShown] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const isPassword = type === "password";
  const note = isPassword && capsLock ? "La touche Verr. Maj est activée." : hint;

  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <div className={styles.control}>
        <input
          {...input}
          id={id}
          type={isPassword && shown ? "text" : type}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyUp={(event) => setCapsLock(event.getModifierState("CapsLock"))}
          aria-describedby={note ? `${id}-hint` : undefined}
        />
        {isPassword ? (
          <button type="button" onClick={() => setShown((v) => !v)} aria-label={shown ? "Masquer le mot de passe" : "Afficher le mot de passe"}>
            {shown ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
          </button>
        ) : null}
      </div>
      {note ? <p id={`${id}-hint`} className={styles.hint}>{note}</p> : null}
    </div>
  );
}

export function FormError({ children }: { children?: ReactNode }) {
  return children ? (
    <p className={styles.error} role="alert">
      <AlertCircle size={18} aria-hidden="true" />
      <span>{children}</span>
    </p>
  ) : null;
}

export function Submit({ pending, busy, children }: { pending: boolean; busy: string; children: ReactNode }) {
  return (
    <button type="submit" className={styles.submit} disabled={pending}>
      {pending ? <Loader2 size={18} className={styles.spin} aria-hidden="true" /> : null}
      {pending ? busy : children}
    </button>
  );
}
