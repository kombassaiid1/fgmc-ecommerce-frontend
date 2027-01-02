import { proxyDolibarr } from '../../../../proxy';

export async function POST(request: Request, { params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  return proxyDolibarr(request, `sync/orders/${encodeURIComponent(orderId)}/update`, 'POST');
}
