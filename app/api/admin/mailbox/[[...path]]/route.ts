import { cookies } from "next/headers";
import { ADMIN_TOKEN_COOKIE } from "@/lib/admin-auth";
import { getBackendBaseUrl } from "@/lib/backend-url";

type Context = { params: Promise<{ path?: string[] }> };

/** Forwards the e-mail page's calls to /admin/mailbox/* on the backend, adding the admin token. */
async function forward(request: Request, { params }: Context) {
  const token = (await cookies()).get(ADMIN_TOKEN_COOKIE)?.value;
  if (!token) return Response.json({ message: "Authentification requise." }, { status: 401 });

  const { path = [] } = await params;
  if (path.some((segment) => segment === ".." || segment === ".")) return Response.json({ message: "Adresse non autorisée." }, { status: 404 });
  const contentType = request.headers.get("content-type");

  try {
    const upstream = await fetch(`${getBackendBaseUrl()}/admin/mailbox/${path.map(encodeURIComponent).join("/")}${new URL(request.url).search}`, {
      method: request.method,
      headers: { Authorization: `Bearer ${token}`, ...(contentType ? { "Content-Type": contentType } : {}) },
      body: request.method === "GET" ? undefined : await request.arrayBuffer(),
      cache: "no-store",
    });
    const headers: Record<string, string> = {
      "Content-Type": upstream.headers.get("content-type") ?? "application/json",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    };
    const disposition = upstream.headers.get("content-disposition");
    if (disposition) headers["Content-Disposition"] = disposition;
    return new Response(upstream.body, { status: upstream.status, headers });
  } catch {
    return Response.json({ message: "Impossible de joindre le serveur." }, { status: 502 });
  }
}

export const GET = forward;
export const PATCH = forward;
export const POST = forward;
