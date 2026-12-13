import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { deleteAccount, USER_TABLES } from "@/lib/account-deletion";

type Calls = { deletes: Array<{ table: string; column: string; value: string }>; signOut: Array<[string, string]>; deleteUser: Array<[string, boolean | undefined]> };

function fakeAdmin(options: { user?: { id: string } | null; tableErrors?: Record<string, { code?: string; message: string }>; deleteUserError?: string } = {}) {
  const calls: Calls = { deletes: [], signOut: [], deleteUser: [] };
  const user = options.user === undefined ? { id: "user-1" } : options.user;
  const admin = {
    auth: {
      getUser: async (token: string) => (token === "good-token" && user ? { data: { user }, error: null } : { data: { user: null }, error: { message: "invalid JWT" } }),
      admin: {
        signOut: async (jwt: string, scope: string) => {
          calls.signOut.push([jwt, scope]);
          return { data: null, error: null };
        },
        deleteUser: async (id: string, soft?: boolean) => {
          calls.deleteUser.push([id, soft]);
          return { data: { user: null }, error: options.deleteUserError ? { message: options.deleteUserError } : null };
        }
      }
    },
    from: (table: string) => ({
      delete: () => ({
        eq: async (column: string, value: string) => {
          calls.deletes.push({ table, column, value });
          return { error: options.tableErrors?.[table] ?? null };
        }
      })
    })
  };
  return { admin: admin as unknown as SupabaseClient, calls };
}

describe("account deletion", () => {
  it("removes every table's rows, signs out everywhere, then hard-deletes the sign-in account", async () => {
    const { admin, calls } = fakeAdmin();
    await expect(deleteAccount(admin, "good-token")).resolves.toEqual({ ok: true, userId: "user-1" });
    expect(calls.deletes.map((call) => call.table)).toEqual([...USER_TABLES]);
    expect(calls.deletes.every((call) => call.column === "user_id" && call.value === "user-1")).toBe(true);
    expect(calls.signOut).toEqual([["good-token", "global"]]);
    expect(calls.deleteUser).toEqual([["user-1", false]]);
  });

  it("deletes nothing for a bad or expired token", async () => {
    const { admin, calls } = fakeAdmin();
    await expect(deleteAccount(admin, "forged")).resolves.toMatchObject({ ok: false, status: 401, error: "not_signed_in" });
    expect(calls.deletes).toEqual([]);
    expect(calls.deleteUser).toEqual([]);
  });

  it("skips tables that were never created", async () => {
    const { admin, calls } = fakeAdmin({ tableErrors: { habit_logs: { code: "PGRST205", message: "Could not find the table" }, notes: { code: "42P01", message: "relation does not exist" } } });
    await expect(deleteAccount(admin, "good-token")).resolves.toMatchObject({ ok: true });
    expect(calls.deleteUser).toHaveLength(1);
  });

  it("stops before removing the account if data couldn't be deleted", async () => {
    const { admin, calls } = fakeAdmin({ tableErrors: { tasks: { code: "42501", message: "permission denied" } } });
    await expect(deleteAccount(admin, "good-token")).resolves.toMatchObject({ ok: false, status: 500, error: "data_not_deleted" });
    expect(calls.deleteUser).toEqual([]);
  });

  it("reports when Supabase refuses to remove the account", async () => {
    const { admin } = fakeAdmin({ deleteUserError: "Database error deleting user" });
    await expect(deleteAccount(admin, "good-token")).resolves.toMatchObject({ ok: false, status: 500, error: "account_not_deleted" });
  });
});
