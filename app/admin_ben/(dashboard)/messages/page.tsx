"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Banner, Button, Pagination, Spinner } from "@shopify/polaris";
import { PiArrowSquareOutBold, PiChatCircleDotsDuotone, PiEnvelopeSimpleDuotone, PiFileTextDuotone, PiMagnifyingGlassBold, PiPhoneDuotone, PiTrashDuotone, PiTrayDuotone, PiXBold } from "react-icons/pi";
import { toast } from "sonner";

type Message = { id: string; name: string; email: string; phone: string | null; subject: string | null; message: string; isRead: boolean; createdAt: string };
type Result = { data: Message[]; meta: { total: number; page: number; totalPages: number; hasNextPage: boolean; hasPreviousPage: boolean } };

const LIMIT = 15;

async function call<T>(path = "", init?: RequestInit): Promise<T> {
  const response = await fetch(`/frontend-api/admin/contact${path}`, { cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(Array.isArray(data.message) ? data.message.join(" ") : data.message || "Action impossible.");
  return data as T;
}

const fullDate = (value: string) => new Date(value).toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "short" });

/** « il y a 5 min », « hier », then the plain date once it is older than a week. */
function shortDate(value: string): string {
  const date = new Date(value);
  const minutes = Math.round((Date.now() - date.getTime()) / 60_000);
  if (minutes < 1) return "À l’instant";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h`;
  const days = Math.round(hours / 24);
  if (days === 1) return "Hier";
  if (days < 7) return `${days} j`;
  return date.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "?";

const AVATAR_TONES = ["bg-[#e3ecfa] text-[#153675]", "bg-[#e6f4ee] text-[#1b6b4a]", "bg-[#fdeceb] text-[#a3202a]", "bg-[#f1ebfa] text-[#5b3a99]", "bg-[#fdf1dd] text-[#8a5a00]"];
const avatarTone = (name: string) => AVATAR_TONES[[...name].reduce((sum, char) => sum + char.charCodeAt(0), 0) % AVATAR_TONES.length];

/** The product page's « Demander un devis » form writes these lines; read them back as fields. */
type QuoteRequest = { product: string; reference: string | null; quantity: string | null; page: string | null; note: string };

function parseQuote(message: Message): QuoteRequest | null {
  const product = message.message.match(/^Demande de devis : (.+)$/m)?.[1]?.trim();
  if (!product) return null;
  const note = message.message.split(/Message du client :\n/)[1]?.trim() ?? "";
  return {
    product,
    reference: message.message.match(/^Référence : (.+)$/m)?.[1]?.trim() ?? null,
    quantity: message.message.match(/^Quantité souhaitée : (.+)$/m)?.[1]?.trim() ?? null,
    page: message.message.match(/^Page : (https?:\/\/\S+)$/m)?.[1] ?? null,
    note,
  };
}

/** Opens the shop's own mailbox (/admin_ben/email) with the reply already started. */
function replyLink(message: Message, quote: QuoteRequest | null): string {
  const subject = quote ? `Votre demande de devis - ${quote.product}` : `Re : ${message.subject || "votre message"}`;
  const body = quote
    ? `Bonjour ${message.name},\n\nMerci pour votre demande de devis concernant « ${quote.product} »${quote.quantity ? ` (quantité : ${quote.quantity})` : ""}.\n\n`
    : `Bonjour ${message.name},\n\n`;
  return `/admin_ben/email?${new URLSearchParams({ to: message.email, subject, body }).toString()}`;
}

const preview = (message: Message) => {
  const quote = parseQuote(message);
  if (quote) return `${quote.product}${quote.quantity ? ` · quantité ${quote.quantity}` : ""}`;
  return message.subject || message.message.replace(/\s+/g, " ");
};

/** The messages visitors send from the contact form and the product quote requests. */
export default function MessagesPage() {
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Result | null>(null);
  const [totalCount, setTotalCount] = useState<number | null>(null);
  const [unreadCount, setUnreadCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // The search waits for a pause in typing.
  useEffect(() => {
    const id = window.setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(id);
  }, [search]);

  const load = useCallback(() => {
    const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
    if (query) params.set("search", query);
    if (filter === "unread") params.set("isRead", "false");
    call<Result>(`?${params.toString()}`)
      .then((loaded) => {
        setResult(loaded);
        setError(null);
      })
      .catch((loadError: unknown) => setError(loadError instanceof Error ? loadError.message : "Impossible de charger les messages."));
    // Counts for the filter tabs, whatever the search is.
    call<Result>("?page=1&limit=1").then((all) => setTotalCount(all.meta.total)).catch(() => undefined);
    call<Result>("?page=1&limit=1&isRead=false").then((unread) => setUnreadCount(unread.meta.total)).catch(() => undefined);
  }, [page, query, filter]);
  useEffect(load, [load]);

  const selected = result?.data.find((message) => message.id === selectedId) ?? null;
  const quote = useMemo(() => (selected ? parseQuote(selected) : null), [selected]);

  async function open(message: Message) {
    setSelectedId(message.id);
    if (message.isRead) return;
    try {
      await call(`/${message.id}/read`, { method: "PATCH" });
      setResult((current) => (current ? { ...current, data: current.data.map((item) => (item.id === message.id ? { ...item, isRead: true } : item)) } : current));
      setUnreadCount((count) => (count == null ? count : Math.max(0, count - 1)));
    } catch {
      // Reading the message still works; it just stays marked as new.
    }
  }

  async function remove(message: Message) {
    if (!window.confirm(`Supprimer le message de ${message.name} ? Cette action est définitive.`)) return;
    try {
      await call(`/${message.id}`, { method: "DELETE" });
      toast.success("Message supprimé.");
      setSelectedId(null);
      load();
    } catch (deleteError) {
      toast.error(deleteError instanceof Error ? deleteError.message : "Suppression impossible.");
    }
  }

  const filtering = Boolean(query) || filter === "unread";

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-[#dce4ea] pb-5">
        <div>
          <h1 className="text-[1.75rem] font-bold leading-tight text-[#0b1f4d]">Messages</h1>
          <p className="mt-1 max-w-xl text-sm text-[#667085]">Les messages du formulaire de contact et les demandes de devis de vos clients.</p>
        </div>
        {unreadCount != null ? (
          <p className={`flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-semibold ${unreadCount > 0 ? "bg-[#fdeceb] text-[#a3202a]" : "bg-[#e6f4ee] text-[#1b6b4a]"}`} role="status">
            <span className={`size-2 rounded-full ${unreadCount > 0 ? "bg-[#c8102e]" : "bg-[#1b9a6c]"}`} aria-hidden="true" />
            {unreadCount > 0 ? `${unreadCount} ${unreadCount > 1 ? "messages à lire" : "message à lire"}` : "Tout est lu"}
          </p>
        ) : null}
      </header>

      {error ? <Banner tone="critical" title="Messages indisponibles">{error}</Banner> : null}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        {/* Inbox */}
        <section aria-label="Boîte de réception" className="overflow-hidden rounded-2xl border border-[#dce4ea] bg-white">
          <div className="space-y-3 border-b border-[#edf0f3] p-3">
            <label className="relative block">
              <span className="sr-only">Rechercher un message</span>
              <PiMagnifyingGlassBold className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#667085]" aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Nom, e-mail ou contenu"
                autoComplete="off"
                className="h-10 w-full rounded-lg border border-[#d0d5dd] bg-white pl-9 pr-3 text-sm text-[#1d2433] placeholder:text-[#98a2b3] focus-visible:border-[#2456a6] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#2456a6]"
              />
            </label>
            <div role="tablist" aria-label="Filtrer les messages" className="grid grid-cols-2 gap-1 rounded-lg bg-[#f2f4f7] p-1">
              {([["all", "Tous", totalCount], ["unread", "Non lus", unreadCount]] as const).map(([value, label, count]) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={filter === value}
                  onClick={() => { setFilter(value); setPage(1); }}
                  className={`flex h-8 cursor-pointer items-center justify-center gap-2 rounded-md text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[#2456a6] ${filter === value ? "bg-white text-[#0b1f4d] shadow-sm" : "text-[#667085] hover:text-[#1d2433]"}`}>
                  {label}
                  {count != null ? <span className={`rounded-full px-1.5 text-xs tabular-nums ${value === "unread" && count > 0 ? "bg-[#c8102e] text-white" : "bg-[#e4e7ec] text-[#475467]"}`}>{count}</span> : null}
                </button>
              ))}
            </div>
          </div>

          {!result ? (
            <div className="flex justify-center p-12"><Spinner accessibilityLabel="Chargement des messages" /></div>
          ) : result.data.length === 0 ? (
            <div className="grid justify-items-center gap-2 px-6 py-14 text-center">
              <PiTrayDuotone className="size-10 text-[#98a2b3]" aria-hidden="true" />
              <p className="font-semibold text-[#1d2433]">{filtering ? "Aucun message ne correspond" : "Aucun message pour le moment"}</p>
              <p className="max-w-xs text-sm text-[#667085]">{filtering ? "Changez votre recherche ou revenez à tous les messages." : "Les messages et demandes de devis de vos clients apparaîtront ici."}</p>
              {filtering ? <Button onClick={() => { setSearch(""); setFilter("all"); }}>Voir tous les messages</Button> : null}
            </div>
          ) : (
            <ul>
              {result.data.map((message) => {
                const isQuote = parseQuote(message) != null;
                const active = message.id === selectedId;
                return (
                  <li key={message.id} className="border-b border-[#edf0f3] last:border-b-0">
                    <button
                      type="button"
                      onClick={() => void open(message)}
                      aria-current={active ? "true" : undefined}
                      className={`relative flex w-full cursor-pointer gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[#f6f8fb] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#2456a6] ${active ? "bg-[#eef4fc]" : ""}`}>
                      {!message.isRead ? <span className="absolute inset-y-0 left-0 w-1 bg-[#c8102e]" aria-hidden="true" /> : null}
                      <span className={`grid size-10 shrink-0 place-items-center rounded-full text-sm font-bold ${avatarTone(message.name)}`} aria-hidden="true">{initials(message.name)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-3">
                          <span className={`truncate text-sm ${message.isRead ? "font-medium text-[#475467]" : "font-bold text-[#0b1f4d]"}`}>{message.name}</span>
                          <time dateTime={message.createdAt} title={fullDate(message.createdAt)} className={`shrink-0 text-xs tabular-nums ${message.isRead ? "text-[#98a2b3]" : "font-semibold text-[#c8102e]"}`}>{shortDate(message.createdAt)}</time>
                        </span>
                        {isQuote ? (
                          <span className="mt-0.5 flex items-center gap-1.5 text-xs font-semibold text-[#153675]">
                            <PiFileTextDuotone className="size-4 shrink-0" aria-hidden="true" />Demande de devis
                          </span>
                        ) : null}
                        <span className={`mt-0.5 line-clamp-2 text-sm ${message.isRead ? "text-[#667085]" : "text-[#344054]"}`}>{preview(message)}</span>
                        {!message.isRead ? <span className="sr-only">Non lu</span> : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          {result && result.meta.totalPages > 1 ? (
            <div className="flex justify-center border-t border-[#edf0f3] p-3">
              <Pagination hasPrevious={result.meta.hasPreviousPage} hasNext={result.meta.hasNextPage} onPrevious={() => setPage((value) => value - 1)} onNext={() => setPage((value) => value + 1)} label={`Page ${result.meta.page} sur ${result.meta.totalPages}`} />
            </div>
          ) : null}
        </section>

        {/* Reading pane */}
        <section aria-label="Message sélectionné" className="rounded-2xl border border-[#dce4ea] bg-white lg:sticky lg:top-4">
          {selected ? (
            <article>
              <header className="flex items-start gap-4 border-b border-[#edf0f3] p-5">
                <span className={`grid size-12 shrink-0 place-items-center rounded-full text-base font-bold ${avatarTone(selected.name)}`} aria-hidden="true">{initials(selected.name)}</span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-lg font-bold leading-snug text-[#0b1f4d]">{quote ? `Demande de devis · ${quote.product}` : selected.subject || "Sans sujet"}</h2>
                  <p className="mt-0.5 text-sm text-[#667085]">
                    <span className="font-semibold text-[#344054]">{selected.name}</span> · <time dateTime={selected.createdAt}>{fullDate(selected.createdAt)}</time>
                  </p>
                </div>
                <button type="button" onClick={() => setSelectedId(null)} aria-label="Fermer le message" className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg text-[#667085] transition-colors hover:bg-[#f2f4f7] focus-visible:outline-2 focus-visible:outline-[#2456a6] lg:hidden">
                  <PiXBold className="size-5" aria-hidden="true" />
                </button>
              </header>

              <div className="space-y-5 p-5">
                {quote ? (
                  <div className="overflow-hidden rounded-xl border border-[#c9d7ef] bg-[#f3f7fd]">
                    <div className="flex items-center justify-between gap-3 border-b border-[#c9d7ef] bg-[#153675] px-4 py-2.5 text-white">
                      <p className="flex items-center gap-2 text-sm font-semibold"><PiFileTextDuotone className="size-5" aria-hidden="true" />Produit à chiffrer</p>
                      {quote.page ? (
                        <a href={quote.page} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-sm font-semibold underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-white">
                          Voir la fiche<PiArrowSquareOutBold className="size-4" aria-hidden="true" /><span className="sr-only">(nouvel onglet)</span>
                        </a>
                      ) : null}
                    </div>
                    <dl className="grid gap-x-6 gap-y-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
                      <div className="min-w-0"><dt className="text-xs font-semibold text-[#667085]">Produit</dt><dd className="mt-0.5 font-bold text-[#0b1f4d]">{quote.product}</dd></div>
                      {quote.reference ? <div><dt className="text-xs font-semibold text-[#667085]">Référence</dt><dd className="mt-0.5 font-semibold tabular-nums text-[#1d2433]">{quote.reference}</dd></div> : null}
                      {quote.quantity ? <div><dt className="text-xs font-semibold text-[#667085]">Quantité</dt><dd className="mt-0.5 text-2xl font-bold leading-none tabular-nums text-[#c8102e]">{quote.quantity}</dd></div> : null}
                    </dl>
                  </div>
                ) : null}

                {quote ? (
                  quote.note ? (
                    <div>
                      <h3 className="mb-1.5 text-sm font-semibold text-[#667085]">Précisions du client</h3>
                      <p className="max-w-[65ch] whitespace-pre-wrap text-[15px] leading-7 text-[#1d2433]">{quote.note}</p>
                    </div>
                  ) : (
                    <p className="text-sm text-[#667085]">Le client n’a pas ajouté de précisions.</p>
                  )
                ) : (
                  <p className="max-w-[65ch] whitespace-pre-wrap text-[15px] leading-7 text-[#1d2433]">{selected.message}</p>
                )}

                <ul className="flex flex-wrap gap-2 border-t border-[#edf0f3] pt-4 text-sm">
                  <li>
                    <a href={`mailto:${selected.email}`} className="flex min-h-10 items-center gap-2 rounded-lg bg-[#f2f4f7] px-3 font-semibold text-[#2456a6] transition-colors hover:bg-[#e4e9f1] focus-visible:outline-2 focus-visible:outline-[#2456a6]">
                      <PiEnvelopeSimpleDuotone className="size-5" aria-hidden="true" />{selected.email}
                    </a>
                  </li>
                  {selected.phone ? (
                    <li>
                      <a href={`tel:${selected.phone.replace(/\s+/g, "")}`} className="flex min-h-10 items-center gap-2 rounded-lg bg-[#f2f4f7] px-3 font-semibold text-[#2456a6] transition-colors hover:bg-[#e4e9f1] focus-visible:outline-2 focus-visible:outline-[#2456a6]">
                        <PiPhoneDuotone className="size-5" aria-hidden="true" />{selected.phone}
                      </a>
                    </li>
                  ) : null}
                </ul>
              </div>

              <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#edf0f3] bg-[#fafbfc] px-5 py-3.5">
                <Button variant="primary" url={replyLink(selected, quote)}>
                  {quote ? "Répondre avec un devis" : "Répondre par e-mail"}
                </Button>
                <button type="button" onClick={() => void remove(selected)} className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-3 text-sm font-semibold text-[#a3202a] transition-colors hover:bg-[#fdeceb] focus-visible:outline-2 focus-visible:outline-[#a3202a]">
                  <PiTrashDuotone className="size-5" aria-hidden="true" />Supprimer
                </button>
              </footer>
            </article>
          ) : (
            <div className="grid min-h-72 place-items-center p-8 text-center">
              <div className="grid justify-items-center gap-2">
                <PiChatCircleDotsDuotone className="size-12 text-[#b6c4dc]" aria-hidden="true" />
                <p className="font-semibold text-[#1d2433]">Aucun message ouvert</p>
                <p className="max-w-xs text-sm text-[#667085]">Choisissez un message dans la liste pour le lire et y répondre.</p>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
