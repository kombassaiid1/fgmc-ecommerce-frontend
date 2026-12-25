import { cookies } from 'next/headers';
import { ADMIN_TOKEN_COOKIE } from '@/lib/admin-auth';
import { getBackendBaseUrl } from '@/lib/backend-url';

// Binary, so it cannot go through proxyPrestashop, which reads text.
export async function GET(_request: Request, context: { params: Promise<{ id: string; imageId: string }> }) {
  const token = (await cookies()).get(ADMIN_TOKEN_COOKIE)?.value;
  if (!token) return new Response(null, { status: 401 });
  const { id, imageId } = await context.params;
  try {
    const upstream = await fetch(
      `${getBackendBaseUrl()}/admin/prestashop-integration/products/${encodeURIComponent(id)}/images/${encodeURIComponent(imageId)}`,
      { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' },
    );
    if (!upstream.ok) return new Response(null, { status: upstream.status });
    return new Response(upstream.body, {
      headers: {
        'Content-Type': upstream.headers.get('content-type') ?? 'image/jpeg',
        'Cache-Control': 'private, max-age=3600',
      },
    });
  } catch {
    return new Response(null, { status: 502 });
  }
}
