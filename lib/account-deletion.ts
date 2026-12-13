// Server only: used by /api/account/delete. Needs the Supabase service role key, which never reaches the browser.
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Every table that holds a person's data, children first so nothing is left pointing at a deleted row.
 * Keep in step with delete_my_account() in supabase/migrations (the iOS app still calls that function).
 */
export const USER_TABLES = [
  "canvas_connections",
  "task_sessions",
  "focus_sessions",
  "habit_logs",
  "habits",
  "notes",
  "events",
  "assignments",
  "exams",
  "tasks",
  "courses",
  "user_settings"
] as const;

export type DeleteAccountResult =
  | { ok: true; userId: string }
  | { ok: false; status: 401 | 500; error: "not_signed_in" | "data_not_deleted" | "account_not_deleted"; detail?: string };

/** A table that was never created in this project: nothing to delete there. */
function isMissingTable(error: { code?: string; message?: string }) {
  return error.code === "42P01" || error.code === "PGRST205" || /does not exist|could not find the table/i.test(error.message ?? "");
}

/**
 * Deletes the account that owns `accessToken`, and only that account:
 * 1. checks the token with Supabase Auth (so a forged or expired token deletes nothing),
 * 2. removes the person's rows from every DayBoard table,
 * 3. signs out every session they have (all devices),
 * 4. hard-deletes the sign-in account, which frees the email address for a new sign-up.
 */
export async function deleteAccount(admin: SupabaseClient, accessToken: string): Promise<DeleteAccountResult> {
  const { data, error: userError } = await admin.auth.getUser(accessToken);
  const user = data?.user;
  if (userError || !user) return { ok: false, status: 401, error: "not_signed_in" };

  for (const table of USER_TABLES) {
    const { error } = await admin.from(table).delete().eq("user_id", user.id);
    if (error && !isMissingTable(error)) {
      return { ok: false, status: 500, error: "data_not_deleted", detail: `${table}: ${error.message}` };
    }
  }

  // Ends the session on every device. Deleting the user below removes the sessions too; this makes it explicit,
  // and a failure here must not stop the deletion.
  await admin.auth.admin.signOut(accessToken, "global").catch(() => undefined);

  // Hard delete (not soft): a soft-deleted user keeps the email reserved, which is what stopped people signing up again.
  const { error: deleteError } = await admin.auth.admin.deleteUser(user.id, false);
  if (deleteError) return { ok: false, status: 500, error: "account_not_deleted", detail: deleteError.message };

  return { ok: true, userId: user.id };
}
