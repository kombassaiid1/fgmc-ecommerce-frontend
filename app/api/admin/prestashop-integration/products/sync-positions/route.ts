import { proxyPrestashop } from '../../proxy';

export function POST(request: Request) {
  return proxyPrestashop(request, 'products/sync-positions', 'POST');
}
