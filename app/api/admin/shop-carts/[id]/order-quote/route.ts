import { proxyAdminRequest } from "@/lib/admin-proxy";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return proxyAdminRequest(request, `/admin/shop-carts/${encodeURIComponent(id)}/order-quote`, "POST");
}
