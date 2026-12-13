"use server";

import { z } from "zod";
import { createClient } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireSupabasePublicEnvironment } from "@/lib/config/env";
import { allowAuthAttempt } from "@/modules/identity/infrastructure/rate-limit";
import { galleryNotice } from "@/modules/builder-feed/student-gallery";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  feedEnabled,
  isStudentSharingAge,
} from "@/modules/builder-feed/contract";
import { getIdentityState } from "@/modules/identity/infrastructure/identity-dal";

const result = z.object({
  status: z.enum(["granted", "pending"]),
  requestId: z.uuid().optional(),
  code: z
    .string()
    .regex(/^[A-Z0-9]{16}$/)
    .nullable(),
});

async function eligibleStudent() {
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
    return null;
  return state.user;
}

async function getLink() {
  const client = await createServerSupabaseClient();
  // The legacy guardian RPC is not yet represented in the generated types.
  const rpc = client.rpc.bind(client) as unknown as (
    name: "ensure_guardian_authorization_request",
  ) => PromiseLike<{ data: unknown; error: unknown }>;
  const { data, error } = await rpc("ensure_guardian_authorization_request");
  const parsed = result.safeParse(data);
  return !error && parsed.success ? parsed.data : null;
}

export async function prepareStudentSharingLink() {
  if (!(await eligibleStudent()))
    return {
      code: "",
      message: "Project sharing setup isn’t available on this account.",
    };
  const link = await getLink();
  if (!link)
    return {
      code: "",
      message: "Couldn’t prepare a guardian code. Please try again.",
    };
  if (link.status === "granted")
    return {
      code: "",
      message:
        "Your guardian is already linked. Ask them to request Builder Feed project permission.",
    };
  return { code: link.code ?? "", message: "" };
}

const guardianConsent = z.object({
  email: z.email().max(254),
  password: z.string().min(10).max(128),
  relationship: z.enum(["parent", "legal_guardian"]),
  consent: z.literal("on"),
});

type ConsentState = { submitted: boolean; message: string };
const failed = (message: string): ConsentState => ({
  submitted: false,
  message,
});

export async function submitSamePhoneConsent(
  _previous: ConsentState,
  form: FormData,
): Promise<ConsentState> {
  const student = await eligibleStudent();
  if (!student)
    return failed("Project sharing setup isn’t available on this account.");
  const input = guardianConsent.safeParse({
    email: form.get("email"),
    password: form.get("password"),
    relationship: form.get("relationship"),
    consent: form.get("consent"),
  });
  if (!input.success)
    return failed(
      "Enter your own sign-in details, select your relationship and confirm consent.",
    );
  const { email, password, relationship } = input.data;
  const h = await headers();
  const ip =
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    h.get("x-real-ip") ||
    "local";
  if (!(await allowAuthAttempt("signin", ip)))
    return failed("Too many attempts. Please wait and try again.");
  const { url, anonKey } = requireSupabasePublicEnvironment();
  // This independent adult sign-in never writes cookies or changes the student's session.
  const adult = createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  try {
    const signed = await adult.auth.signInWithPassword({ email, password });
    if (
      signed.error ||
      !signed.data.session ||
      !signed.data.user?.email_confirmed_at ||
      signed.data.user.id === student.id
    )
      return failed(
        "Couldn’t verify that guardian sign-in. Check the details, or use the other sign-in option below.",
      );
    const assurance = await adult.auth.mfa.getAuthenticatorAssuranceLevel();
    if (
      assurance.error ||
      (assurance.data.nextLevel === "aal2" &&
        assurance.data.currentLevel !== "aal2")
    )
      return failed(
        "Use the other sign-in option below to complete your account’s extra sign-in check.",
      );
    const id = signed.data.user.id;
    const { data: profile } = await adult
      .from("profiles")
      .select("is_minor,age_band,account_status,safeguarding_review_required")
      .eq("id", id)
      .maybeSingle();
    if (
      !profile ||
      profile.is_minor ||
      !["18_24", "25_plus"].includes(profile.age_band ?? "") ||
      profile.account_status !== "active" ||
      profile.safeguarding_review_required
    )
      return failed(
        "A parent or legal guardian must sign in with their own active adult account.",
      );
    // Never accept a student ID or an invitation code from this form. The existing
    // guardian RPC checks the adult and the existing review still gates all sharing.
    const link = await getLink();
    if (!link?.requestId)
      return failed(
        "Couldn’t open this student’s consent request. Please try again.",
      );
    const rpc = adult.rpc.bind(adult) as unknown as (
      name: string,
      args: Record<string, unknown>,
    ) => PromiseLike<{ data: unknown; error: unknown }>;
    if (link.status === "pending") {
      if (!link.code)
        return failed("This student’s request has expired. Please try again.");
      const linked = await rpc("grant_guardian_authorization", {
        request_code_input: link.code,
        policy_version_input: "2026-10-10-guardian-v1",
        relationship_input: relationship,
      });
      if (linked.error || linked.data !== link.requestId)
        return failed(
          "Couldn’t link this account. Check that the guardian’s profile setup is complete.",
        );
    }
    const requested = await rpc(
      "builder_feed_student_gallery_guardian_request",
      {
        p_link: link.requestId,
        p_action: "request",
        p_notice: galleryNotice,
      },
    );
    if (requested.error || requested.data !== true)
      return failed(
        "Couldn’t submit sharing consent. If a guardian is already linked, that guardian needs to sign in.",
      );
    revalidatePath("/builder-feed");
    return {
      submitted: true,
      message:
        "Consent sent for a one-time check. You can hand the phone back now.",
    };
  } catch {
    return failed("Couldn’t submit consent right now. Please try again.");
  } finally {
    // End just this temporary adult sign-in, not the student's or the adult’s other sessions.
    await adult.auth.signOut({ scope: "local" }).catch(() => undefined);
  }
}
