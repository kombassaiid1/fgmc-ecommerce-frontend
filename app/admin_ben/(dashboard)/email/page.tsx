"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertOctagon, Archive, ArrowLeft, ChevronLeft, ChevronRight, File, Folder as FolderIcon, Inbox, MailOpen, Paperclip, Pencil,
  RefreshCw, Search, Send, Star, Trash2, type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";

import { Compose, EMPTY_DRAFT, type Draft } from "./compose";
import { call, nameOf, patch, shortDate, type Account, type Change, type FolderKind, type Listing, type Mail, type Row } from "./mail-api";
import { Reader } from "./reader";
import "./email.css";

const LOOK: Record<FolderKind, { icon: LucideIcon; label?: string }> = {
  inbox: { icon: Inbox, label: "Boîte de réception" },
  sent: { icon: Send, label: "Messages envoyés" },
  drafts: { icon: File, label: "Brouillons" },
  archive: { icon: Archive, label: "Archives" },
  junk: { icon: AlertOctagon, label: "Spam" },
  trash: { icon: Trash2, label: "Corbeille" },
  other: { icon: FolderIcon },
};

const errorText = (error: unknown) => (error instanceof Error ? error.message : "Action impossible.");

export default function EmailPage() {
  const [account, setAccount] = useState<Account | null>(null);
  const [folder, setFolder] = useState("INBOX");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [listing, setListing] = useState<Listing | null>(null);
  const [mail, setMail] = useState<Mail | null>(null);
  const [opening, setOpening] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<(Draft & { key: number }) | null>(null);
  // Only the latest list request may fill the screen: a slow earlier one must not replace it.
  const latest = useRef(0);

  const loadFolders = useCallback(() => {
    call<Account>("/folders").then(setAccount).catch((e) => setError(errorText(e)));
  }, []);

  const load = useCallback(() => {
    const request = ++latest.current;
    setLoading(true);
    const params = new URLSearchParams({ folder, page: String(page) });
    if (query) params.set("q", query);
    call<Listing>(`/messages?${params}`)
      .then((result) => {
        if (request !== latest.current) return;
        setListing(result);
        setError("");
      })
      .catch((e) => {
        if (request === latest.current) setError(errorText(e));
      })
      .finally(() => {
        if (request === latest.current) setLoading(false);
      });
  }, [folder, page, query]);

  useEffect(loadFolders, [loadFolders]);
  useEffect(load, [load]);

  // A link such as /admin_ben/email?to=…&subject=…&body=… (from the Messages page) opens the composer already filled in.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const to = params.get("to");
    if (!to) return;
    setDraft({ ...EMPTY_DRAFT, to, subject: params.get("subject") ?? "", text: params.get("body") ?? "", key: Date.now() });
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  const kind = account?.folders.find((f) => f.path === folder)?.kind ?? "inbox";
  const has = (wanted: FolderKind) => account?.folders.some((f) => f.kind === wanted);
  const outgoing = kind === "sent" || kind === "drafts";

  const goTo = (path: string) => {
    setMail(null);
    if (path === folder) return;
    setFolder(path);
    setPage(1);
    setSearch("");
    setQuery("");
    setListing(null);
  };

  const change = (uid: number, values: Partial<Row>) =>
    setListing((list) => list && { ...list, messages: list.messages.map((m) => (m.uid === uid ? { ...m, ...values } : m)) });

  async function open(row: Row) {
    setOpening(row.uid);
    try {
      setMail(await call<Mail>(`/messages/${row.uid}?folder=${encodeURIComponent(folder)}`));
      change(row.uid, { seen: true });
      loadFolders();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setOpening(null);
    }
  }

  async function act(uid: number, action: Change, done?: string) {
    try {
      await patch(uid, folder, action);
      if (done) toast.success(done);
      if (action.moveTo) {
        setMail(null);
        load();
      }
      loadFolders();
    } catch (e) {
      toast.error(errorText(e));
      load();
    }
  }

  const star = (uid: number, flagged: boolean) => {
    change(uid, { flagged });
    setMail((m) => (m && m.uid === uid ? { ...m, flagged } : m));
    act(uid, { flagged });
  };

  const markUnread = (uid: number) => {
    setMail(null);
    change(uid, { seen: false });
    act(uid, { seen: false });
  };

  const compose = (initial: Draft) => {
    if (draft && !window.confirm("Remplacer le message en cours d’écriture ?")) return;
    setDraft({ ...initial, key: Date.now() });
  };

  const refresh = () => {
    load();
    loadFolders();
  };

  const first = listing?.total ? (listing.page - 1) * listing.pageSize + 1 : 0;
  const last = listing ? Math.min(listing.page * listing.pageSize, listing.total) : 0;

  const tool = (label: string, Icon: LucideIcon, onClick: () => void) => (
    <button type="button" onClick={onClick} aria-label={label} title={label}>
      <Icon size={18} aria-hidden="true" />
    </button>
  );

  return (
    <div className="gm">
      <header className="gm-top">
        <h1>E-mail</h1>
        <form
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            setMail(null);
            setPage(1);
            setQuery(search.trim());
          }}>
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              if (!e.target.value) {
                setQuery("");
                setPage(1);
              }
            }}
            placeholder="Rechercher dans ce dossier, puis Entrée"
            aria-label="Rechercher dans les e-mails"
          />
        </form>
        <span className="gm-account">{account?.account}</span>
      </header>

      <div className="gm-body">
        <nav className="gm-side" aria-label="Dossiers">
          <button type="button" className="gm-new" onClick={() => compose(EMPTY_DRAFT)} disabled={!account?.canSend}>
            <Pencil size={18} aria-hidden="true" /> Nouveau message
          </button>
          {account && !account.canSend ? <p className="gm-note">L’envoi est désactivé dans les paramètres E-mails.</p> : null}
          <ul>
            {account?.folders.map((f) => {
              const { icon: Icon, label } = LOOK[f.kind];
              return (
                <li key={f.path}>
                  <button type="button" onClick={() => goTo(f.path)} aria-current={f.path === folder ? "page" : undefined} title={f.path}>
                    <Icon size={18} aria-hidden="true" />
                    <span>{label ?? f.name}</span>
                    {f.unread && f.kind !== "trash" ? <b>{f.unread}</b> : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <section className="gm-main" aria-busy={loading || opening !== null}>
          <div className="gm-tools">
            {mail ? (
              <>
                {tool("Retour à la liste", ArrowLeft, () => { setMail(null); load(); })}
                {has("archive") && kind !== "archive" ? tool("Archiver", Archive, () => act(mail.uid, { moveTo: "archive" }, "Message archivé")) : null}
                {has("junk") && kind !== "junk" ? tool("Signaler comme spam", AlertOctagon, () => act(mail.uid, { moveTo: "junk" }, "Déplacé dans le spam")) : null}
                {kind === "trash" || kind === "junk" ? tool("Remettre dans la boîte de réception", Inbox, () => act(mail.uid, { moveTo: "inbox" }, "Remis dans la boîte de réception")) : null}
                {has("trash") && kind !== "trash" ? tool("Mettre à la corbeille", Trash2, () => act(mail.uid, { moveTo: "trash" }, "Déplacé dans la corbeille")) : null}
                {tool("Marquer comme non lu", MailOpen, () => markUnread(mail.uid))}
                <button type="button" onClick={() => star(mail.uid, !mail.flagged)} aria-pressed={mail.flagged} aria-label="Suivre" title="Suivre">
                  <Star size={18} className={mail.flagged ? "gm-starred" : undefined} />
                </button>
              </>
            ) : (
              <>
                <button type="button" onClick={refresh} aria-label="Actualiser" title="Actualiser">
                  <RefreshCw size={18} className={loading ? "gm-spin" : undefined} />
                </button>
                <span className="gm-range">{listing?.total ? `${first} à ${last} sur ${listing.total}` : ""}</span>
                <button type="button" onClick={() => setPage((p) => p - 1)} disabled={page <= 1 || loading} aria-label="Plus récents"><ChevronLeft size={18} /></button>
                <button type="button" onClick={() => setPage((p) => p + 1)} disabled={!listing || last >= listing.total || loading} aria-label="Plus anciens"><ChevronRight size={18} /></button>
              </>
            )}
          </div>

          {error ? (
            <div className="gm-empty" role="alert">
              <p>{error}</p>
              <button type="button" onClick={refresh}>Réessayer</button>
            </div>
          ) : mail ? (
            <Reader key={`${folder}-${mail.uid}`} mail={mail} folder={folder} account={account?.account ?? ""} onCompose={compose} />
          ) : !listing ? (
            <p className="gm-empty">Chargement des messages…</p>
          ) : !listing.messages.length ? (
            <p className="gm-empty">{query ? "Aucun message ne correspond à cette recherche." : "Ce dossier est vide."}</p>
          ) : (
            <ul className="gm-list">
              {listing.messages.map((row) => (
                <li key={row.uid} data-unread={!row.seen || undefined} data-opening={opening === row.uid || undefined}>
                  <button type="button" className="gm-star" onClick={() => star(row.uid, !row.flagged)} aria-pressed={row.flagged} aria-label="Suivre">
                    <Star size={18} className={row.flagged ? "gm-starred" : undefined} />
                  </button>
                  <button type="button" className="gm-row" onClick={() => open(row)} disabled={opening !== null}>
                    <span className="gm-from">{outgoing ? `À : ${row.to.map(nameOf).join(", ")}` : nameOf(row.from[0])}</span>
                    <span className="gm-subject">{row.subject || "(sans objet)"}</span>
                    {row.attachments ? <Paperclip size={15} aria-label="Avec pièce jointe" /> : <span />}
                    <time>{shortDate(row.date)}</time>
                    {!row.seen ? <span className="sr-only">non lu</span> : null}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {draft ? (
        <Compose
          key={draft.key}
          initial={draft}
          onClose={() => setDraft(null)}
          onSent={() => {
            setDraft(null);
            loadFolders();
            if (kind === "sent") load();
          }}
        />
      ) : null}
    </div>
  );
}
