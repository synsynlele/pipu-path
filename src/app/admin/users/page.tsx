import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { feedClient } from "@/modules/builder-feed/dal";
import { getCurrentPlatformAdminRole } from "@/modules/admin/infrastructure/admin-dal";
import { Surface } from "@/components/ui/surface";
import { AccountActions } from "./account-actions";

export const metadata = {
  title: "Platform users · Mission Control",
  robots: { index: false, follow: false },
};

const users = z.array(
  z.object({
    id: z.uuid(),
    username: z.string().nullable(),
    display_name: z.string().nullable(),
    account_status: z.enum(["active", "restricted", "suspended"]),
    mode: z.enum(["suspend", "remove"]).nullable(),
    manageable: z.boolean().nullable(),
  }),
);

export default async function PlatformUsers({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; result?: string }>;
}) {
  const role = await getCurrentPlatformAdminRole();
  if (role !== "owner" && role !== "operator") notFound();
  const query = await searchParams;
  const search = typeof query.q === "string" ? query.q.trim().slice(0, 64) : "";
  const page = /^\d{1,3}$/.test(query.page ?? "")
    ? Math.min(400, Number(query.page))
    : 0;
  const { rpc } = await feedClient();
  const response = await rpc("mission_control_users", {
    p_search: search,
    p_offset: 25 * page,
  });
  const parsed = users.safeParse(response.data);
  const pageLink = (target: number) =>
    "/admin/users?" + new URLSearchParams({ q: search, page: String(target) });
  return (
    <main
      id="main-content"
      className="mx-auto max-w-5xl space-y-5 px-4 py-6 text-white"
    >
      <h1 className="text-3xl font-semibold">Platform users</h1>
      <form className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1">
          Search by name or username
          <input
            name="q"
            type="search"
            defaultValue={search}
            maxLength={64}
            className="rounded-lg border border-white/30 bg-[#061027] px-3 py-2"
          />
        </label>
        <button className="min-h-11 rounded-lg border border-white/30 px-4">
          Search
        </button>
      </form>
      {query.result && (
        <p role="status">
          {query.result === "saved"
            ? "Account access updated."
            : "Could not update this account."}
        </p>
      )}
      <p>
        Account access changes retain user data. Permanent deletion is handled
        through{" "}
        <Link className="underline" href="/admin/privacy">
          Privacy requests
        </Link>
        .
      </p>
      {response.error || !parsed.success ? (
        <p role="status">The user list is temporarily unavailable.</p>
      ) : (
        <>
          {parsed.data.length === 0 && <p>No matching users.</p>}
          <ul className="space-y-3">
            {parsed.data.slice(0, 25).map((user) => (
              <li key={user.id}>
                <Surface className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0 break-words">
                    <p className="text-navy font-semibold">
                      {user.display_name || user.username || "Unnamed account"}
                    </p>
                    {user.username && (
                      <p className="text-muted">@{user.username}</p>
                    )}
                    <p className="text-muted capitalize">
                      {user.mode === "remove"
                        ? "Access removed"
                        : user.account_status}
                    </p>
                  </div>
                  {user.manageable && (
                    <AccountActions
                      id={user.id}
                      active={user.account_status === "active"}
                      removed={user.mode === "remove"}
                    />
                  )}
                </Surface>
              </li>
            ))}
          </ul>
          <nav aria-label="User list pages" className="flex gap-4">
            {page > 0 && (
              <Link className="underline" href={pageLink(page - 1)}>
                Previous
              </Link>
            )}
            {parsed.data.length > 25 && page < 400 && (
              <Link className="underline" href={pageLink(page + 1)}>
                Next
              </Link>
            )}
          </nav>
        </>
      )}
    </main>
  );
}
