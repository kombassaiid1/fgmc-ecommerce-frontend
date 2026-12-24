import { adminCatchAll } from "@/lib/admin-proxy";

const handlers = adminCatchAll("/remote-assist");

export const GET = handlers.GET;
export const POST = handlers.POST;
