import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ApiError } from "@/lib/api/http-client";
import { getClientProfile } from "@/lib/api/clients";

const CLIENT_AUTH_TOKEN_COOKIE = "fgmc_client_token";

/**
 * The signed-in customer's info, resolved from the `fgmc_client_token` cookie
 * (no Authorization header needed from the browser).
 */
export async function GET() {
  const cookieStore = await cookies();
  const token = cookieStore.get(CLIENT_AUTH_TOKEN_COOKIE)?.value;
  const headers = { "Cache-Control": "private, no-store" };

  if (!token) {
    return NextResponse.json({ message: "Non connecte." }, { status: 401, headers });
  }

  try {
    const client = await getClientProfile(token);
    return NextResponse.json(client, { headers });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return NextResponse.json({ message: "Session expiree." }, { status: 401, headers });
    }
    return NextResponse.json(
      { message: "Impossible de recuperer le profil." },
      { status: 502, headers },
    );
  }
}
