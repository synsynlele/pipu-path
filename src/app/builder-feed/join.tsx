"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { joinBuilderFeed } from "@/modules/builder-feed/actions";
import { feedBetaTermsVersion } from "@/modules/builder-feed/contract";

export function JoinBuilderFeed() {
  const router = useRouter();
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function join() {
    if (!accepted || busy) return;
    setBusy(true);
    setError("");
    try {
      if (!(await joinBuilderFeed(feedBetaTermsVersion))) throw Error();
      router.refresh();
    } catch {
      setError("Couldn’t confirm Feed access. Refresh and try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="my-4 max-w-xl space-y-3 rounded-2xl border border-white/20 bg-[#101d3d] p-4 text-slate-100"
      onSubmit={(event) => {
        event.preventDefault();
        void join();
      }}
    >
      <p>
        Join with your own PipuPath account. When you post, choose Signed-in
        only for other Feed members, or Make public for anyone to watch on the
        welcome screen. Your private Quests and projects stay private.
      </p>
      <p>
        Share only work you have permission to share. Keep faces, contact
        details and other identifying details out of clips unless you have
        permission to show them. Report or block unsafe content or accounts.
      </p>
      <label>
        <input
          type="checkbox"
          checked={accepted}
          onChange={(event) => setAccepted(event.target.checked)}
          required
        />{" "}
        I agree to the <Link href="/terms">Terms of Use</Link> and understand
        who can see my Feed posts.
      </label>
      <p>
        <button
          type="submit"
          disabled={!accepted || busy}
          className="min-h-11 rounded-xl bg-[#ffd987] px-4 py-2 font-bold text-[#101d3d] disabled:opacity-50"
        >
          {busy ? "Opening Feed…" : "Join Builder Feed"}
        </button>
      </p>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
