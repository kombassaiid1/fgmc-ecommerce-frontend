import { proxyAdminRequest } from "@/lib/admin-proxy";

export function POST(request: Request) {
  return proxyAdminRequest(request, "/admin/shop-carts/delete", "POST");
}
