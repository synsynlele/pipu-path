"use server";

import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  feedEnabled,
  isStudentSharingAge,
} from "@/modules/builder-feed/contract";
import { getIdentityState } from "@/modules/identity/infrastructure/identity-dal";

const result = z.object({
  status: z.enum(["granted", "pending"]),
  code: z
    .string()
    .regex(/^[A-Z0-9]{16}$/)
    .nullable(),
});

export async function prepareStudentSharingLink() {
  const state = await getIdentityState();
  if (
    !feedEnabled() ||
    !state.user ||
    !state.profile?.is_minor ||
    state.profile.account_status !== "active" ||
    state.profile.safeguarding_review_required ||
    !isStudentSharingAge(state.profile.age_band) ||
    state.checkpoint?.status !== "completed"
  )
    return {
      code: "",
      message: "Project sharing setup isn’t available on this account.",
    };
  const client = await createServerSupabaseClient();
  // The legacy guardian RPC is not yet represented in the generated types.
  const rpc = client.rpc.bind(client) as unknown as (
    name: "ensure_guardian_authorization_request",
  ) => PromiseLike<{ data: unknown; error: unknown }>;
  const { data, error } = await rpc("ensure_guardian_authorization_request");
  const parsed = result.safeParse(data);
  if (error || !parsed.success)
    return {
      code: "",
      message: "Couldn’t prepare a guardian code. Please try again.",
    };
  if (parsed.data.status === "granted")
    return {
      code: "",
      message:
        "Your guardian is already linked. Ask them to request Builder Feed project permission.",
    };
  return { code: parsed.data.code ?? "", message: "" };
}
