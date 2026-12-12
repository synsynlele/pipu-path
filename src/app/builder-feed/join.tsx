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
      onSubmit={(event) => {
        event.preventDefault();
        void join();
      }}
    >
      <p>
        Join with this account. Other Feed members can find your handle, see
        what you choose to share, and interact with your posts. Your private
        projects stay private.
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
        <button type="submit" disabled={!accepted || busy}>
          {busy ? "Opening Feed…" : "Join Builder Feed"}
        </button>
      </p>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
