import type { ClientAuthResponse, ClientAuthUser } from "@/lib/api/clients";

const CLIENT_AUTH_TOKEN_KEY = "fgmc_client_token";
const CLIENT_AUTH_USER_KEY = "fgmc_client_user";
const CLIENT_SESSION_EVENT = "fgmc-client-session";
const CLIENT_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

// The user is never persisted: it lives in memory and is loaded from /api/client/me
// (which resolves it from the token cookie) once per page load.
let cachedUser: ClientAuthUser | null = null;
let hydrationAttemptedFor: string | null = null;

export type ClientSession = {
  token: string;
  user: ClientAuthUser | null;
};

function getStorage() {
  if (typeof window === "undefined") return null;
  return window.localStorage;
}

function getCookie(name: string): string | null {
  if (typeof document === "undefined") return null;

  const cookies = document.cookie ? document.cookie.split("; ") : [];
  for (const cookie of cookies) {
    const [key, ...valueParts] = cookie.split("=");
    if (key === name) {
      return decodeURIComponent(valueParts.join("="));
    }
  }

  return null;
}

function setCookie(name: string, value: string, maxAge: number) {
  if (typeof document === "undefined") return;

  const secure =
    typeof window !== "undefined" && window.location.protocol === "https:"
      ? "; Secure"
      : "";

  document.cookie = `${name}=${encodeURIComponent(
    value,
  )}; Max-Age=${maxAge}; Path=/; SameSite=Lax${secure}`;
}

function removeCookie(name: string) {
  setCookie(name, "", 0);
}

function emitClientSessionChange() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(CLIENT_SESSION_EVENT));
}

async function hydrateClientUser(token: string) {
  try {
    const response = await fetch("/api/client/me", {
      credentials: "same-origin",
      cache: "no-store",
    });

    if (getCookie(CLIENT_AUTH_TOKEN_KEY) !== token) return; // signed out or switched meanwhile

    if (response.status === 401) {
      clearClientSession();
      return;
    }
    if (!response.ok) return;

    cachedUser = (await response.json()) as ClientAuthUser;
    emitClientSessionChange();
  } catch {
    // Offline or server error: stay signed in without profile data; no retry until the next page load.
  }
}

export function getClientAuthToken(response: ClientAuthResponse): string {
  return response.access_token ?? response.token ?? "";
}

export function getClientAuthUser(
  response: ClientAuthResponse,
): ClientAuthUser | null {
  return response.client ?? response.user ?? null;
}

export function saveClientSession(response: ClientAuthResponse): ClientSession {
  const token = getClientAuthToken(response);
  const user = getClientAuthUser(response);

  if (!token) {
    throw new Error("La connexion a reussi, mais le serveur n'a pas renvoye de jeton.");
  }

  const storage = getStorage();
  setCookie(CLIENT_AUTH_TOKEN_KEY, token, CLIENT_COOKIE_MAX_AGE);
  // The token lives in the cookie only; drop any copy left by older versions.
  storage?.removeItem(CLIENT_AUTH_TOKEN_KEY);
  storage?.removeItem(CLIENT_AUTH_USER_KEY);
  cachedUser = user;
  hydrationAttemptedFor = token;

  emitClientSessionChange();

  return { token, user };
}

export function getClientSession(): ClientSession | null {
  const storage = getStorage();
  let token = getCookie(CLIENT_AUTH_TOKEN_KEY);

  // Sessions opened before the cookie-only change: migrate the token once, and always drop the stale copy.
  const legacyToken = storage?.getItem(CLIENT_AUTH_TOKEN_KEY);
  if (legacyToken) {
    if (!token) {
      setCookie(CLIENT_AUTH_TOKEN_KEY, legacyToken, CLIENT_COOKIE_MAX_AGE);
      token = legacyToken;
    }
    storage?.removeItem(CLIENT_AUTH_TOKEN_KEY);
  }

  if (!token) return null;

  // Drop the copy left in localStorage by older versions.
  storage?.removeItem(CLIENT_AUTH_USER_KEY);

  if (hydrationAttemptedFor !== token) {
    hydrationAttemptedFor = token;
    cachedUser = null;
    void hydrateClientUser(token);
  }

  const user = cachedUser;

  return { token, user };
}

export function clearClientSession() {
  const storage = getStorage();
  removeCookie(CLIENT_AUTH_TOKEN_KEY);
  storage?.removeItem(CLIENT_AUTH_TOKEN_KEY);
  storage?.removeItem(CLIENT_AUTH_USER_KEY);
  cachedUser = null;
  hydrationAttemptedFor = null;
  emitClientSessionChange();
}

export function subscribeToClientSession(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};

  window.addEventListener(CLIENT_SESSION_EVENT, onStoreChange);
  window.addEventListener("storage", onStoreChange);

  return () => {
    window.removeEventListener(CLIENT_SESSION_EVENT, onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}
