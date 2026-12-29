"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, FileText, LoaderCircle, Monitor, Search, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { generateProductSeo, optimizeProductSeoContent, validateProductSeo, type ProductSeoGenerationInput, type SeoValidationResult } from "@/lib/api/seo";
import { applyProductSeoProposal, createSingleFlightAction, type ProductSeoCallbacks } from "@/lib/api/seo-generation-contract";
import { applyProductSeoContentPreview, parseProductSeoContentPreview, type ProductSeoContentOptimizationInput, type ProductSeoContentOptimizationResult } from "@/lib/api/seo-content-optimization";

export type SeoTabProps = {
  productId?: string;
  title: string;
  slug: string;
  /** HTML description */
  description: string;
  /** HTML short description */
  shortDescription: string;
  imageCount: number;
  metaTitle: string;
  metaDescription: string;
  /** Stored in metaKeywords; the first comma-separated entry is the focus keyphrase. */
  keyphrase: string;
  onMetaTitleChange: (value: string) => void;
  onMetaDescriptionChange: (value: string) => void;
  onKeyphraseChange: (value: string) => void;
  onSlugChange: (value: string) => void;
  onShortDescriptionChange: (value: string) => void;
  onDescriptionChange: (value: string) => void;
};

type Level = "good" | "ok" | "bad";
type Check = { id: string; level: Level; text: string };

const TITLE_MAX = 60;
const TITLE_MIN = 30;
const DESC_MAX = 156;
const DESC_MIN = 120;

const levelLabel: Record<Level, string> = {
  good: "Bon",
  ok: "À améliorer",
  bad: "Problème",
};

function norm(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function stripHtml(html: string) {
  return html
    .replace(/<\/(p|div|h[1-6]|li|br)>/gi, "$&\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ")
    .trim();
}

function Dot({ level }: { level: Level }) {
  return <span className={`pe-dot is-${level}`} role="img" aria-label={levelLabel[level]} />;
}

function LengthBar({ value, min, max }: { value: number; min: number; max: number }) {
  const state = value === 0 ? "" : value > max ? "is-bad" : value >= min ? "is-good" : "is-ok";
  return (
    <span className="pe-length">
      <span>
        <span className={state} style={{ width: `${Math.min(100, (value / max) * 100)}%` }} />
      </span>
      <small>{`${value} / ${max} caractères`}</small>
    </span>
  );
}

function Section({
  title,
  checks,
  level,
  defaultOpen = true,
}: {
  title: string;
  checks: Check[];
  level: Level;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const order: Level[] = ["bad", "ok", "good"];
  const groupLabel: Record<Level, string> = {
    bad: "Problèmes",
    ok: "Améliorations",
    good: "Bons résultats",
  };
  return (
    <section className="pe-card pe-analysis">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Dot level={level} />
        <h2>{title}</h2>
        <ChevronDown aria-hidden="true" />
      </button>
      {open
        ? order.map((lvl) => {
            const items = checks.filter((c) => c.level === lvl);
            if (!items.length) return null;
            return (
              <div key={lvl}>
                <h3>{`${groupLabel[lvl]} (${items.length})`}</h3>
                <ul>
                  {items.map((c) => (
                    <li key={c.id}>
                      <Dot level={c.level} />
                      <span>{c.text}</span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })
        : null}
    </section>
  );
}

export function SeoTab(props: SeoTabProps) {
  const {
    title,
    slug,
    shortDescription,
    metaTitle,
    metaDescription,
    keyphrase,
    onMetaTitleChange,
    onMetaDescriptionChange,
    onKeyphraseChange,
    onSlugChange,
    onShortDescriptionChange,
    onDescriptionChange,
  } = props;

  const [mode, setMode] = useState<"mobile" | "desktop">("mobile");
  const [host, setHost] = useState("votre-site.com");
  const [result, setResult] = useState<SeoValidationResult | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isOptimizingContent, setIsOptimizingContent] = useState(false);
  const [contentPreview, setContentPreview] = useState<ProductSeoContentOptimizationResult | null>(null);
  const [contentOptimizationError, setContentOptimizationError] = useState<string | null>(null);
  const generateAction = useRef(createSingleFlightAction(async (
    input: ProductSeoGenerationInput,
    callbacks: ProductSeoCallbacks,
  ) => {
    setIsGenerating(true);
    try {
      const response = await generateProductSeo(input);
      applyProductSeoProposal(response, callbacks);
      toast.success("SEO généré avec l’IA.");
    } catch {
      toast.error("Impossible de générer le SEO. Réessayez.");
    } finally {
      setIsGenerating(false);
    }
  })).current;
  const optimizeContentAction = useRef(createSingleFlightAction(async (
    input: ProductSeoContentOptimizationInput,
  ) => {
    setIsOptimizingContent(true);
    setContentOptimizationError(null);
    setContentPreview(null);
    try {
      const response = await optimizeProductSeoContent(input);
      setContentPreview(parseProductSeoContentPreview(response, input));
    } catch (error) {
      setContentOptimizationError(error instanceof Error ? error.message : "Impossible d’optimiser le contenu SEO.");
    } finally {
      setIsOptimizingContent(false);
    }
  })).current;

  useEffect(() => {
    try {
      setHost(window.location.host || "votre-site.com");
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    let requestTimeout: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(() => {
      setValidationError(null);
      requestTimeout = setTimeout(() => controller.abort(), 15_000);
      void validateProductSeo(
        {
          title: props.title,
          slug: props.slug,
          description: props.description,
          shortDescription: props.shortDescription,
          imageCount: props.imageCount,
          metaTitle: props.metaTitle,
          metaDescription: props.metaDescription,
          keyphrase: props.keyphrase,
        },
        controller.signal,
      )
        .then((next) => {
          if (active) setResult(next);
        })
        .catch((error: unknown) => {
          if (active && !(error instanceof DOMException && error.name === "AbortError")) {
            setValidationError(
              error instanceof Error ? error.message : "Impossible de valider le SEO.",
            );
          }
        })
        .finally(() => {
          if (requestTimeout) clearTimeout(requestTimeout);
        });
    }, 400);

    return () => {
      active = false;
      clearTimeout(timer);
      if (requestTimeout) clearTimeout(requestTimeout);
      controller.abort();
    };
  }, [
    props.title,
    props.slug,
    props.description,
    props.shortDescription,
    props.imageCount,
    props.metaTitle,
    props.metaDescription,
    props.keyphrase,
  ]);

  const effTitle = result?.effTitle ?? (metaTitle.trim() || title.trim());
  const previewTitle = effTitle || "Titre du produit";
  const fallbackDesc = stripHtml(shortDescription).replace(/\s+/g, " ");
  const previewDesc = (metaDescription.trim() || fallbackDesc || "Ajoutez une méta description pour contrôler l'extrait affiché dans les résultats de recherche.");
  const cutTitle = previewTitle.length > TITLE_MAX ? `${previewTitle.slice(0, TITLE_MAX - 1).trimEnd()}…` : previewTitle;
  const cutDesc = previewDesc.length > DESC_MAX ? `${previewDesc.slice(0, DESC_MAX - 1).trimEnd()}…` : previewDesc;
  const focus = keyphrase.split(",")[0].trim();

  const handleGenerate = () => {
    const input: ProductSeoGenerationInput = {
      ...(props.productId ? { productId: props.productId } : {}),
      title: props.title,
      slug: props.slug,
      description: props.description,
      shortDescription: props.shortDescription,
      imageCount: props.imageCount,
      metaTitle: props.metaTitle,
      metaDescription: props.metaDescription,
      keyphrase: props.keyphrase,
    };
    void generateAction(input, {
      onKeyphraseChange,
      onMetaTitleChange,
      onSlugChange,
      onMetaDescriptionChange,
    });
  };

  const handleOptimizeContent = () => {
    const input: ProductSeoContentOptimizationInput = {
      ...(props.productId ? { productId: props.productId } : {}),
      title: props.title,
      slug: props.slug,
      description: props.description,
      shortDescription: props.shortDescription,
      imageCount: props.imageCount,
      metaTitle: props.metaTitle,
      metaDescription: props.metaDescription,
      keyphrase: props.keyphrase,
    };
    void optimizeContentAction(input);
  };

  const handleApplyContentPreview = () => {
    if (!contentPreview) return;
    if (contentPreview.preview.shortDescription.before !== props.shortDescription ||
        contentPreview.preview.description.before !== props.description) {
      setContentPreview(null);
      setContentOptimizationError("Le contenu a changé depuis l’aperçu. Relancez l’optimisation.");
      return;
    }
    applyProductSeoContentPreview(contentPreview.preview, { onShortDescriptionChange, onDescriptionChange });
    setContentPreview(null);
    toast.success("Les descriptions sont prêtes. Enregistrez le produit pour sauvegarder.");
  };

  return (
    <div className="pe-grid">
      <div className="pe-column">
        {contentPreview ? (
          <section className="pe-card" aria-label="Aperçu du contenu SEO">
            <h2>Aperçu avant application</h2>
            {(["shortDescription", "description"] as const).map((field) => (
              <div key={field} className="pe-pair">
                {(["before", "after"] as const).map((version) => {
                  const name = `${field === "shortDescription" ? "Résumé" : "Description"} ${version === "before" ? "avant" : "après"}`;
                  return (
                    <div key={version} className="pm-field">
                      <span>{name}</span>
                      <iframe
                        title={name}
                        sandbox=""
                        srcDoc={`<!doctype html><meta charset="utf-8"><style>body{font:14px/1.55 system-ui,sans-serif;color:#1f2937;margin:12px}img,video,iframe{max-width:100%;height:auto}h2{font-size:1.05em}li{margin:.25em 0}</style>${contentPreview.preview[field][version]}`}
                        className="pe-frame"
                      />
                    </div>
                  );
                })}
              </div>
            ))}
            <p className="pm-muted">
              {contentPreview.validation.remainingIssues.length
                ? `Vérifié en ${contentPreview.validation.attempts} passage(s), points restants : ${contentPreview.validation.remainingIssues.join(", ")}`
                : `Validé en ${contentPreview.validation.attempts} passage(s)`}
            </p>
            <div className="pe-actions">
              <button type="button" className="pm-btn" onClick={() => setContentPreview(null)}>Annuler</button>
              <button type="button" className="pm-btn is-primary" onClick={handleApplyContentPreview}>Appliquer</button>
            </div>
          </section>
        ) : null}

        <section className="pe-card">
          <h2>Référencement</h2>
          <label className="pm-field">
            <span>Expression-clé principale</span>
            <input type="text" className="pm-input" autoComplete="off" placeholder="ex : machine à coudre industrielle" value={keyphrase} onChange={(event) => onKeyphraseChange(event.target.value)} />
            <small>Les mots que vos clients tapent sur Google. Seul le premier, avant la virgule, est analysé.</small>
          </label>
          <div className="pm-field">
            <label htmlFor="seo-title">Titre SEO</label>
            <div className="pe-joined">
              <input id="seo-title" type="text" className="pm-input" autoComplete="off" placeholder={title} value={metaTitle} onChange={(event) => onMetaTitleChange(event.target.value)} />
              <button type="button" className="pm-btn" disabled={!title.trim()} onClick={() => onMetaTitleChange(title)}>Reprendre le nom</button>
            </div>
            <LengthBar value={effTitle.length} min={TITLE_MIN} max={TITLE_MAX} />
          </div>
          <label className="pm-field">
            <span>Slug</span>
            <input type="text" className="pm-input" autoComplete="off" value={slug} onChange={(event) => onSlugChange(event.target.value)} />
          </label>
          <div className="pm-field">
            <label htmlFor="seo-description">Méta description</label>
            <textarea id="seo-description" className="pm-input pe-textarea" rows={3} value={metaDescription} onChange={(event) => onMetaDescriptionChange(event.target.value)} />
            <LengthBar value={metaDescription.trim().length} min={DESC_MIN} max={DESC_MAX} />
          </div>
        </section>

        {validationError ? <p className="pm-alert" role="alert">{validationError}</p> : null}
        {result ? <Section title="Analyse SEO" checks={[...result.keyChecks, ...result.contentChecks]} level={result.seoLevel} /> : null}
        {result && result.readLevel ? (
          <Section title="Analyse de lisibilité" checks={result.readChecks} level={result.readLevel} defaultOpen={false} />
        ) : null}
      </div>

      <div className="pe-column">
        <section className="pe-card">
          <div className="pe-card-head">
            <h2>Sur Google</h2>
            <div className="pm-segments" role="group" aria-label="Type d’aperçu">
              {(
                [
                  ["mobile", "Mobile", Smartphone],
                  ["desktop", "Ordinateur", Monitor],
                ] as const
              ).map(([key, label, Icon]) => (
                <button key={key} type="button" aria-pressed={mode === key} aria-label={label} title={label} onClick={() => setMode(key)}>
                  <Icon aria-hidden="true" />
                </button>
              ))}
            </div>
          </div>

          <div className={mode === "mobile" ? "pe-snippet is-mobile" : "pe-snippet"}>
            <div className="pe-snippet-site">
              <span aria-hidden="true">{host.charAt(0).toUpperCase()}</span>
              <div>
                <p>{host}</p>
                <small>https://{host} › {slug || "url-du-produit"}</small>
              </div>
            </div>
            <p className="pe-snippet-title">{cutTitle}</p>
            <p>{focus ? highlight(cutDesc, focus) : cutDesc}</p>
          </div>

          <p className="pe-scores" role="status">
            {result ? (
              <>
                <span><Dot level={result.seoLevel} /> SEO : {levelLabel[result.seoLevel]}</span>
                {result.readLevel ? <span><Dot level={result.readLevel} /> Lisibilité : {levelLabel[result.readLevel]}</span> : null}
              </>
            ) : (
              validationError ? "Analyse indisponible." : "Analyse en cours…"
            )}
          </p>
        </section>

        <section className="pe-card">
          <h2>Rédiger avec l’IA</h2>
          <div className="pe-writers">
            <button type="button" onClick={handleGenerate} disabled={isGenerating || isOptimizingContent} aria-busy={isGenerating}>
              {isGenerating ? <LoaderCircle className="pm-spin" aria-hidden="true" /> : <Search aria-hidden="true" />}
              <strong>{isGenerating ? "Génération en cours…" : "Remplir les champs SEO"}</strong>
              <small>Expression-clé, titre, slug et méta description.</small>
            </button>
            <button type="button" onClick={handleOptimizeContent} disabled={isOptimizingContent || isGenerating} aria-busy={isOptimizingContent}>
              {isOptimizingContent ? <LoaderCircle className="pm-spin" aria-hidden="true" /> : <FileText aria-hidden="true" />}
              <strong>{isOptimizingContent ? "Optimisation en cours…" : "Optimiser les descriptions"}</strong>
              <small>Vous voyez le résultat avant de remplacer.</small>
            </button>
          </div>
          {contentOptimizationError ? <p className="pm-alert" role="alert">{contentOptimizationError}</p> : null}
        </section>
      </div>
    </div>
  );
}

function highlight(text: string, key: string) {
  const idx = norm(text).indexOf(norm(key));
  // norm() can change length only with exotic characters; guard to keep slicing safe.
  if (idx === -1 || norm(text).length !== text.length) return text;
  return (
    <>
      {text.slice(0, idx)}
      <strong>{text.slice(idx, idx + key.length)}</strong>
      {text.slice(idx + key.length)}
    </>
  );
}
