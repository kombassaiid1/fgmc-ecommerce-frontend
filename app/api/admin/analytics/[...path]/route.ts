import { adminCatchAll } from "@/lib/admin-proxy";

export const GET = adminCatchAll("/admin/analytics").GET;
