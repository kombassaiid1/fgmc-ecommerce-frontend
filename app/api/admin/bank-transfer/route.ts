import { cookies } from 'next/headers';
import { ADMIN_TOKEN_COOKIE } from '@/lib/admin-auth';
import { getBackendBaseUrl } from '@/lib/backend-url';

async function proxy(request: Request, method: 'GET' | 'PATCH') {
  const token = (await cookies()).get(ADMIN_TOKEN_COOKIE)?.value;
  if (!token) return Response.json({ message: 'Authentification requise.' }, { status: 401 });
  const body = method === 'GET' ? undefined : await request.text();
  try {
    const upstream = await fetch(`${getBackendBaseUrl()}/admin/bank-transfer`, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body,
      cache: 'no-store',
    });
    return new Response(await upstream.text(), { status: upstream.status, headers: { 'Content-Type': upstream.headers.get('content-type') ?? 'application/json' } });
  } catch {
    return Response.json({ message: 'Impossible de joindre le serveur.' }, { status: 502 });
  }
}

export function GET(request: Request) { return proxy(request, 'GET'); }
export function PATCH(request: Request) { return proxy(request, 'PATCH'); }
