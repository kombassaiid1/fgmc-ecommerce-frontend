"use client";

import { useState } from "react";
import { BlockStack, Box, Button, Collapsible, InlineStack, Text } from "@shopify/polaris";
import { CheckIcon, ChevronDownIcon, ChevronUpIcon, ClipboardIcon, ExternalIcon } from "@shopify/polaris-icons";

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
    <Box background="bg-surface-secondary" borderRadius="200" padding="300">
      <BlockStack gap="200">
        <Text as="p" variant="bodySm">
          Photo pas carrée ? Copiez ce prompt, collez-le dans ChatGPT avec votre photo, puis importez le résultat ici.
        </Text>
        <InlineStack gap="200" blockAlign="center">
          <Button icon={status === "copied" ? CheckIcon : ClipboardIcon} onClick={() => void copy()}>
            {status === "copied" ? "Prompt copié" : "Copier le prompt"}
          </Button>
          <Button url="https://chatgpt.com/" target="_blank" icon={ExternalIcon}>
            Ouvrir ChatGPT
          </Button>
          <Button
            variant="plain"
            icon={open ? ChevronUpIcon : ChevronDownIcon}
            ariaExpanded={open}
            ariaControls="image-prompt-text"
            onClick={() => setOpen((value) => !value)}
          >
            {open ? "Masquer le prompt" : "Voir le prompt"}
          </Button>
        </InlineStack>
        <span role="status">
          {status === "failed" ? (
            <Text as="span" variant="bodySm" tone="critical">
              Copie impossible : sélectionnez le texte ci-dessous et copiez-le.
            </Text>
          ) : null}
        </span>
        <Collapsible id="image-prompt-text" open={open}>
          <div style={{ whiteSpace: "pre-wrap", userSelect: "all" }}>
            <Text as="p" variant="bodySm">
              {PROMPT}
            </Text>
          </div>
        </Collapsible>
        <Text as="p" variant="bodySm" tone="subdued">
          Comparez toujours le résultat avec la vraie machine : une IA peut modifier des détails.
        </Text>
      </BlockStack>
    </Box>
  );
}
