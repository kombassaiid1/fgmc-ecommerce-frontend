"use client";

import { useState, type FormEvent } from "react";
import { Loader2, Maximize2, Minus, Paperclip, X } from "lucide-react";
import { toast } from "sonner";

import { call, size } from "./mail-api";

export type Draft = { to: string; cc: string; subject: string; text: string; inReplyTo?: string; references?: string };
export const EMPTY_DRAFT: Draft = { to: "", cc: "", subject: "", text: "" };

const MAX_BYTES = 15 * 1024 * 1024;

/** The window at the bottom right, as in Gmail. Closing it asks first when something was written. */
export function Compose({ initial, onClose, onSent }: { initial: Draft; onClose: () => void; onSent: () => void }) {
  const [draft, setDraft] = useState(initial);
  const [bcc, setBcc] = useState("");
  const [showCopies, setShowCopies] = useState(Boolean(initial.cc));
  const [files, setFiles] = useState<File[]>([]);
  const [small, setSmall] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const set = (key: keyof Draft, value: string) => setDraft((current) => ({ ...current, [key]: value }));
  const dirty = draft.to !== initial.to || draft.cc !== initial.cc || draft.subject !== initial.subject || draft.text !== initial.text || bcc !== "" || files.length > 0;

  const close = () => {
    if (!dirty || window.confirm("Abandonner ce message ?")) onClose();
  };

  async function send(event: FormEvent) {
    event.preventDefault();
    if (files.reduce((total, file) => total + file.size, 0) > MAX_BYTES) {
      setError("Les pièces jointes dépassent 15 Mo au total.");
      return;
    }
    if (!draft.subject.trim() && !window.confirm("Envoyer ce message sans objet ?")) return;
    setError("");
    setSending(true);
    const body = new FormData();
    // Only the fields the server knows: the draft also carries a React `key` that the API rejects.
    const fields = { to: draft.to, cc: draft.cc, bcc, subject: draft.subject, text: draft.text, inReplyTo: draft.inReplyTo, references: draft.references };
    for (const [key, value] of Object.entries(fields)) if (value) body.append(key, value);
    for (const file of files) body.append("files", file);
    try {
      const result = await call<{ saved: boolean }>("/send", { method: "POST", body });
      toast.success(result.saved ? "Message envoyé" : "Message envoyé, mais non copié dans « Envoyés »");
      onSent();
    } catch (e) {
      setError(e instanceof Error ? e.message : "L’envoi a échoué.");
      setSending(false);
    }
  }

  return (
    <section className="gm-compose" data-small={small || undefined} aria-label="Nouveau message">
      <header>
        <strong>{draft.subject.trim() || "Nouveau message"}</strong>
        <button type="button" onClick={() => setSmall((v) => !v)} aria-label={small ? "Agrandir" : "Réduire"}>
          {small ? <Maximize2 size={16} /> : <Minus size={16} />}
        </button>
        <button type="button" onClick={close} aria-label="Fermer">
          <X size={18} />
        </button>
      </header>
      <form onSubmit={send} hidden={small}>
        <div className="gm-line">
          <label htmlFor="gm-to">À</label>
          <input id="gm-to" value={draft.to} onChange={(e) => set("to", e.target.value)} required autoFocus={!initial.to} />
          {!showCopies ? (
            <button type="button" onClick={() => setShowCopies(true)}>Cc, Cci</button>
          ) : null}
        </div>
        {showCopies ? (
          <>
            <label className="gm-line">
              <span>Cc</span>
              <input value={draft.cc} onChange={(e) => set("cc", e.target.value)} />
            </label>
            <label className="gm-line">
              <span>Cci</span>
              <input value={bcc} onChange={(e) => setBcc(e.target.value)} />
            </label>
          </>
        ) : null}
        <label className="gm-line">
          <span>Objet</span>
          <input value={draft.subject} onChange={(e) => set("subject", e.target.value)} />
        </label>
        <textarea value={draft.text} onChange={(e) => set("text", e.target.value)} aria-label="Message" autoFocus={Boolean(initial.to)} />
        {files.length ? (
          <ul className="gm-files">
            {files.map((file, index) => (
              <li key={`${file.name}-${index}`}>
                {file.name} <small>{size(file.size)}</small>
                <button type="button" aria-label={`Retirer ${file.name}`} onClick={() => setFiles((list) => list.filter((_, i) => i !== index))}>
                  <X size={14} />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {error ? <p className="gm-error" role="alert">{error}</p> : null}
        <footer>
          <button type="submit" className="gm-send" disabled={sending}>
            {sending ? <Loader2 size={16} className="gm-spin" /> : null}
            {sending ? "Envoi…" : "Envoyer"}
          </button>
          <label className="gm-attach" title="Joindre des fichiers">
            <Paperclip size={18} aria-hidden="true" />
            <span className="sr-only">Joindre des fichiers</span>
            <input
              type="file"
              multiple
              className="sr-only"
              onChange={(e) => {
                const added = Array.from(e.target.files ?? []);
                setFiles((list) => [...list, ...added].slice(0, 10));
                e.target.value = "";
              }}
            />
          </label>
        </footer>
      </form>
    </section>
  );
}
