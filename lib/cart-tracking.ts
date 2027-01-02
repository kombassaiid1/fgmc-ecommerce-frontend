/**
 * Tells the shop what is in the visitor's cart, so that a cart left without an order can be followed up.
 * Everything here is best effort: a failure never gets in the way of shopping.
 */
import { getBackendBaseUrl } from "@/lib/backend-url";
import { getClientSession } from "@/lib/client-auth";
import { useCartStore } from "@/lib/stores/cart-store";

type Contact = { name?: string; email?: string; phone?: string };

const TOKEN_KEY = "fgmc-cart-token";
const DELAY_MS = 1500;

let contact: Contact = {};
let carrier: string | undefined;
let timer: number | undefined;

/** The id of the cart being filled; none until something is put in it. */
function readToken(create: boolean) {
  try {
    let token = window.localStorage.getItem(TOKEN_KEY);
    // randomUUID exists on https and localhost only.
    if (!token && create && window.crypto?.randomUUID) {
      token = window.crypto.randomUUID();
      window.localStorage.setItem(TOKEN_KEY, token);
    }
    return token;
  } catch {
    return null;
  }
}

function send(path: string, method: string, body?: unknown) {
  const session = getClientSession();
  // keepalive lets the request finish when the page is being closed.
  return fetch(`${getBackendBaseUrl()}/shop-carts/${path}`, {
    method,
    keepalive: true,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(session?.token ? { Authorization: `Bearer ${session.token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  }).catch(() => undefined);
}

function sync() {
  window.clearTimeout(timer);
  timer = undefined;
  const items = Object.values(useCartStore.getState().items).map((item) => ({
    id: item.productId,
    ...(item.variantId ? { variantId: item.variantId } : {}),
    quantity: item.qty,
  }));
  const token = readToken(items.length > 0);
  if (token) void send(token, "PUT", { items, ...contact, ...(carrier ? { carrier } : {}) });
}

export function scheduleCartSync() {
  window.clearTimeout(timer);
  timer = window.setTimeout(sync, DELAY_MS);
}

/** Sends a change still waiting, for when the visitor leaves. */
export function flushCartSync() {
  if (timer !== undefined) sync();
}

/** What the visitor has typed at checkout. Incomplete values are not kept. */
export function setCartContact(next: Contact) {
  const email = next.email?.trim() ?? "";
  const phone = next.phone?.trim() ?? "";
  const valid: Contact = {
    ...(next.name?.trim() ? { name: next.name.trim().slice(0, 120) } : {}),
    ...(/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? { email: email.slice(0, 160) } : {}),
    ...(phone.replace(/\D/g, "").length >= 8 ? { phone: phone.slice(0, 30) } : {}),
  };
  // A name alone gives no way to follow up.
  if (!valid.email && !valid.phone) return;
  if (JSON.stringify(valid) === JSON.stringify(contact)) return;
  contact = valid;
  scheduleCartSync();
}

/** The delivery method chosen at checkout. */
export function setCartCarrier(name: string | undefined) {
  const next = name?.trim().slice(0, 120) || undefined;
  if (!next || next === carrier) return;
  carrier = next;
  scheduleCartSync();
}

/** Call before emptying the cart of a placed order: it was bought, not abandoned. */
export function markCartOrdered(orderId: string) {
  // The live globe marks where the order came from.
  window.dispatchEvent(new Event("fgmc:ordered"));
  const token = readToken(false);
  if (!token) return;
  try {
    window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Storage is unavailable: nothing was tracked either.
  }
  void send(`${token}/ordered`, "POST", { orderId });
}
