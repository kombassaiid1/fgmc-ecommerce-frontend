export type Person = { name: string; address: string };
export type FolderKind = "inbox" | "sent" | "drafts" | "archive" | "junk" | "trash" | "other";
export type Folder = { path: string; name: string; kind: FolderKind; total: number; unread: number };
export type Account = { account: string; canSend: boolean; folders: Folder[] };
export type Row = { uid: number; subject: string; from: Person[]; to: Person[]; date: string; seen: boolean; flagged: boolean; attachments: boolean };
export type Listing = { total: number; page: number; pageSize: number; messages: Row[] };
export type Mail = {
  uid: number;
  subject: string;
  from: Person[];
  to: Person[];
  cc: Person[];
  replyTo: Person[];
  date: string | null;
  flagged: boolean;
  html: string | null;
  text: string;
  messageId: string;
  references: string;
  attachments: Array<{ index: number; name: string; size: number }>;
};

export const BASE = "/frontend-api/admin/mailbox";

export async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE}${path}`, { cache: "no-store", ...init });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(Array.isArray(data.message) ? data.message.join(" ") : data.message || "Action impossible.");
  return data as T;
}

export type Change = { seen?: boolean; flagged?: boolean; moveTo?: "inbox" | "archive" | "junk" | "trash" };

export const patch = (uid: number, folder: string, change: Change) =>
  call(`/messages/${uid}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ folder, ...change }) });

export const nameOf = (person?: Person) => person?.name || person?.address || "(inconnu)";
export const fullOf = (person: Person) => (person.name ? `${person.name} <${person.address}>` : person.address);

/** Gmail's habit: the hour today, the day this year, the full date before that. */
export function shortDate(value: string) {
  const date = new Date(value);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  if (date.getFullYear() === now.getFullYear()) return date.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  return date.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export const size = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} Mo` : `${Math.max(1, Math.round(bytes / 1024))} Ko`);
