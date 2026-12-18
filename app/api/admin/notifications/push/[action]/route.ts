import { cookies } from 'next/headers';
import { ADMIN_TOKEN_COOKIE } from '@/lib/admin-auth';
import { getBackendBaseUrl } from '@/lib/backend-url';

type Context = { params: Promise<{ action: string }> };

const ALLOWED: Record<string, 'GET' | 'POST'> = { key: 'GET', subscribe: 'POST', unsubscribe: 'POST' };

/** Forwards the browser's push subscription (and the public key it needs) to the backend, adding the admin token. */
async function forward(request: Request, { params }: Context) {
  const { action } = await params;
  if (ALLOWED[action] !== request.method) return Response.json({ message: 'Introuvable.' }, { status: 404 });

  const token = (await cookies()).get(ADMIN_TOKEN_COOKIE)?.value;
  if (!token) return Response.json({ message: 'Authentification requise.' }, { status: 401 });

  const body = request.method === 'POST' ? await request.text() : undefined;
  try {
    const upstream = await fetch(`${getBackendBaseUrl()}/notifications/push/${action}`, {
      method: request.method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body,
      cache: 'no-store',
    });
    return new Response(await upstream.text(), {
      status: upstream.status,
      headers: { 'Content-Type': upstream.headers.get('content-type') ?? 'application/json', 'Cache-Control': 'no-store' },
    });
  } catch {
    return Response.json({ message: 'Impossible de joindre le serveur.' }, { status: 502 });
  }
}

export const GET = forward;
export const POST = forward;
