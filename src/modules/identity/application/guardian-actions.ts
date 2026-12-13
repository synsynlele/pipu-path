"use server";

import { builderLandingPath } from "@/modules/builder-feed/contract";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { setupPath, setupReturnPath } from "./redirects";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  getIdentityState,
  getGuardianAuthorizationState,
} from "../infrastructure/identity-dal";

const policyVersion = "2026-10-10-guardian-v1";

type RpcResult = { data: unknown; error: { message?: string } | null };
type UntypedRpc = (
  functionName: string,
  args?: Record<string, unknown>,
) => PromiseLike<RpcResult>;

async function invoke(functionName: string, args?: Record<string, unknown>) {
  const client = await createServerSupabaseClient();
  const rpc = client.rpc.bind(client) as unknown as UntypedRpc;
  return rpc(functionName, args);
}

export async function ensureGuardianAuthorizationAction() {
  const state = await getIdentityState();
  if (!state.user) redirect("/login?next=/onboarding/guardian");
  if (!state.profile || state.checkpoint?.status !== "completed") {
    redirect("/onboarding/identity");
  }
  if (!state.profile.is_minor) redirect(builderLandingPath());

  const { error } = await invoke("ensure_guardian_authorization_request");
  if (error) redirect("/onboarding/guardian?error=request_failed");
  revalidatePath("/onboarding/guardian");
  redirect("/onboarding/guardian");
}

const grantSchema = z.object({
  code: z
    .string()
    .trim()
    .transform((value) => value.replace(/[^a-z0-9]/gi, "").toUpperCase())
    .pipe(z.string().regex(/^[A-Z0-9]{16}$/)),
  relationship: z.enum(["parent", "legal_guardian"]),
  declaration: z.literal("on"),
});

export async function grantGuardianAuthorizationAction(formData: FormData) {
  const state = await getIdentityState();
  if (!state.user) redirect("/login?next=/guardian");
  if (!state.profile || state.checkpoint?.status !== "completed") {
    redirect("/onboarding/identity");
  }
  if (state.profile.is_minor) redirect("/onboarding/guardian");

  const parsed = grantSchema.safeParse({
    code: formData.get("code"),
    relationship: formData.get("relationship"),
    declaration: formData.get("declaration"),
  });
  if (!parsed.success) redirect("/guardian?error=invalid");

  const { error } = await invoke("grant_guardian_authorization", {
    request_code_input: parsed.data.code,
    policy_version_input: policyVersion,
    relationship_input: parsed.data.relationship,
  });
  if (error) redirect("/guardian?error=not_found");

  revalidatePath("/guardian");
  redirect("/guardian?status=approved");
}

const schoolAccessSchema = z.object({
  requestId: z.uuid(),
  enabled: z.enum(["true", "false"]),
});

export async function setGuardianSchoolNetworkAction(formData: FormData) {
  const state = await getIdentityState();
  if (!state.user) redirect("/login?next=/guardian");
  if (!state.profile || state.checkpoint?.status !== "completed") {
    redirect("/onboarding/identity");
  }
  if (state.profile.is_minor) redirect("/onboarding/guardian");

  const parsed = schoolAccessSchema.safeParse({
    requestId: formData.get("requestId"),
    enabled: formData.get("enabled"),
  });
  if (!parsed.success) redirect("/guardian?error=invalid");

  const { error } = await invoke("set_guardian_school_network", {
    request_id_input: parsed.data.requestId,
    enabled_input: parsed.data.enabled === "true",
  });
  if (error) redirect("/guardian?error=social_denied");
  revalidatePath("/guardian");
  redirect("/guardian?status=social_updated");
}

const parentDeclarationSchema = z.object({
  parentName: z.string().trim().min(2).max(80),
  relationship: z.enum(["parent", "legal_guardian"]),
  declaration: z.literal("on"),
});

export async function recordParentLearningAttestationAction(
  _previous: { message: string },
  formData: FormData,
): Promise<{ message: string }> {
  const next = setupReturnPath(formData.get("next"));
  const state = await getIdentityState();
  if (!state.user) redirect("/login?next=/onboarding/guardian");
  if (!state.profile || state.checkpoint?.status !== "completed")
    redirect(setupPath("/onboarding/identity", next));
  if (!state.profile.is_minor) redirect(next ?? builderLandingPath());
  const parsed = parentDeclarationSchema.safeParse({
    parentName: formData.get("parent_name"),
    relationship: formData.get("relationship"),
    declaration: formData.get("declaration"),
  });
  if (!parsed.success)
    return {
      message:
        "Please ask your parent or legal guardian to fill in their name, choose their relationship and tick the approval box.",
    };
  const { error } = await invoke("record_parent_learning_attestation", {
    parent_name_input: parsed.data.parentName,
    relationship_input: parsed.data.relationship,
    declaration_input: true,
  });
  if (error)
    return {
      message:
        "We could not save the approval. Please try again. Your approval must be saved before you can continue.",
    };
  revalidatePath("/", "layout");
  redirect(next ?? builderLandingPath());
}

export async function withdrawParentLearningAttestationAction(
  _previous: { message: string },
  formData: FormData,
): Promise<{ message: string }> {
  const state = await getIdentityState();
  if (!state.user) redirect("/login?next=/account-privacy");
  if (formData.get("withdraw") !== "on")
    return { message: "Please confirm that private learning will pause." };
  const approval = await getGuardianAuthorizationState();
  if (approval?.status !== "parent_declared")
    return { message: "There is no on-device parent approval to withdraw." };
  const { error } = await invoke("withdraw_consent", {
    consent_type_input: "guardian_required",
    policy_version_input: "2026-10-16-parent-device-v1",
  });
  if (error)
    return { message: "We could not withdraw the approval. Please try again." };
  revalidatePath("/", "layout");
  redirect("/onboarding/guardian");
}
