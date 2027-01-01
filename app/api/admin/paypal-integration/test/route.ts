import { proxyPayPal } from '../proxy';

export function POST(request: Request) { return proxyPayPal(request, 'test', 'POST'); }
