"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";

export function InviteBuilder() {
  const [copied, setCopied] = useState(false);
  const link = "https://www.pipupath.name.ng/builder-feed/participant";
  return (
    <section className="my-4 space-y-2 rounded-lg border p-3">
      <h2 className="font-semibold">Invite a builder</h2>
      <p className="text-sm">
        Share this link with an adult builder you know. They sign in with their
        own account and request access. Nothing opens until you approve them.
      </p>
      <label className="block text-sm">
        Invitation link
        <input
          readOnly
          value={link}
          onFocus={(e) => e.currentTarget.select()}
          className="mt-1 block w-full rounded border bg-transparent p-2"
        />
      </label>
      <Button
        type="button"
        variant="secondary"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(link);
            setCopied(true);
          } catch {
            setCopied(false);
          }
        }}
      >
        {copied ? "Copied" : "Copy invitation link"}
      </Button>
    </section>
  );
}
