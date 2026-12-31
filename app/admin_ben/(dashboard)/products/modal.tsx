"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";

/** A native modal dialog: the browser traps the focus, closes on Escape and gives the focus back. */
export function Modal({
  title,
  wide,
  className,
  busy,
  onClose,
  footer,
  children,
}: {
  title: string;
  wide?: boolean;
  className?: string;
  /** While true the dialog cannot be closed. */
  busy?: boolean;
  onClose: () => void;
  footer: React.ReactNode;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className={["pm pm-dialog", wide && "is-wide", className].filter(Boolean).join(" ")}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <header className="pm-dialog-head">
        <h2 id={titleId}>{title}</h2>
        <button type="button" className="pm-icon-btn" aria-label="Fermer" disabled={busy} onClick={onClose}>
          <X aria-hidden="true" />
        </button>
      </header>
      <div className="pm-dialog-body">{children}</div>
      <footer className="pm-dialog-foot">{footer}</footer>
    </dialog>
  );
}
