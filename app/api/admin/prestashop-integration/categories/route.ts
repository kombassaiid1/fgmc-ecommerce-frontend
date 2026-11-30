import { proxyPrestashop } from '../proxy';

export function GET(request: Request) {
  return proxyPrestashop(request, 'categories', 'GET');
}

export function POST(request: Request) {
  return proxyPrestashop(request, 'categories/import', 'POST');
}
