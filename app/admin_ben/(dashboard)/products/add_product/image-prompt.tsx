"use client";

import { useState } from "react";
import { Check, ChevronDown, ChevronUp, Clipboard, ExternalLink } from "lucide-react";

const PROMPT = `Je te donne la photo de mon produit : travaille uniquement sur cette image. Ne cherche aucune photo sur internet et ne crée pas un autre produit à la place. Si aucune image n'est jointe, demande-la-moi et attends.

Retouche-la pour une boutique en ligne.

Format : image carrée (ratio 1:1), dans la plus haute résolution possible.
Cadrage : le produit entier, centré, occupant environ 85 % de l'image, avec une petite marge tout autour. Ne coupe aucune partie.
Fond : blanc pur et uni (#FFFFFF), avec une ombre légère et naturelle sous le produit.
Lumière : douce et homogène, image nette, couleurs fidèles.

Important : ne modifie pas le produit. Garde exactement sa forme, ses proportions, ses couleurs, ses pièces, ses boutons, ses logos et ses inscriptions. N'ajoute aucun accessoire, texte, logo ou filigrane. Retire seulement le décor autour du produit.`;

/** Ready-made ChatGPT prompt that turns a photo of the product into a square shop picture. */
export function ImagePromptHelper() {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(PROMPT);
      setStatus("copied");
      window.setTimeout(() => setStatus("idle"), 2500);
    } catch {
      // No clipboard access: show the text so that it can be selected by hand.
      setStatus("failed");
      setOpen(true);
    }
  };

  return (
    <div className="pe-prompt">
      <p>Photo pas carrée ? Copiez ce prompt, collez-le dans ChatGPT avec votre photo, puis importez le résultat ici.</p>
      <div className="pe-prompt-actions">
        <button type="button" className="pm-btn" onClick={() => void copy()}>
          {status === "copied" ? <Check aria-hidden="true" /> : <Clipboard aria-hidden="true" />}
          {status === "copied" ? "Prompt copié" : "Copier le prompt"}
        </button>
        <a className="pm-btn" href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">
          <ExternalLink aria-hidden="true" />
          Ouvrir ChatGPT
        </a>
        <button type="button" className="pm-link" aria-expanded={open} aria-controls="image-prompt-text" onClick={() => setOpen((value) => !value)}>
          {open ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
          {open ? "Masquer le prompt" : "Voir le prompt"}
        </button>
      </div>
      <span role="status">{status === "failed" ? "Copie impossible : sélectionnez le texte ci-dessous et copiez-le." : ""}</span>
      <p id="image-prompt-text" className="pe-prompt-text" hidden={!open}>
        {PROMPT}
      </p>
      <p className="pm-muted">Comparez toujours le résultat avec la vraie machine : une IA peut modifier des détails.</p>
    </div>
  );
}
