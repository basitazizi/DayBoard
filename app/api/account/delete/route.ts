import { NextResponse } from "next/server";
import { deleteAccount } from "@/lib/account-deletion";
import { adminClient } from "@/lib/canvas/server-sync";

/**
 * Permanently deletes the signed-in person's account and data.
 * POST with `Authorization: Bearer <access token>` and body { "confirm": "DELETE" }.
 *
 * Runs on the server because removing a sign-in account needs the Supabase service role key,
 * which must never be sent to the browser or the apps.
 */

export const runtime = "nodejs";

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store, max-age=0" } });
}

export async function POST(request: Request) {
  const authorization = request.headers.get("authorization");
  const token = authorization?.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (!token) return json({ error: "not_signed_in" }, 401);

  const body = (await request.json().catch(() => null)) as { confirm?: unknown } | null;
  if (body?.confirm !== "DELETE") return json({ error: "not_confirmed" }, 400);

  const admin = adminClient();
  if (!admin) return json({ error: "not_configured" }, 503);

  try {
    const result = await deleteAccount(admin, token);
    if (result.ok) return json({ deleted: true });
    // The reason stays in the server log; the person just sees "try again".
    if (result.detail) console.error("[account/delete]", result.error, result.detail);
    return json({ error: result.error }, result.status);
  } catch (error) {
    console.error("[account/delete] unexpected", error instanceof Error ? error.message : error);
    return json({ error: "account_not_deleted" }, 500);
  }
}
