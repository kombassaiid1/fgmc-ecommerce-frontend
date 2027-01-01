import { proxyPayPal } from './proxy';

export function GET(request: Request) { return proxyPayPal(request); }
export function PATCH(request: Request) { return proxyPayPal(request, '', 'PATCH'); }
