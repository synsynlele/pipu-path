"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAuthenticatedIdentity } from "@/modules/identity/infrastructure/identity-dal";
import { validateChallenge } from "../domain/build";
import { canTryFinanceStarter } from "../domain/finance-starter";
import {
  findCuratedStarter,
  type BuilderStarterId,
} from "../domain/builder-starters";
import { buildServiceClient } from "../infrastructure/client";
import { buildGoalKey } from "../infrastructure/goal-key";

export type FinanceStarterState = { message: string };
const unavailable =
  "Couldn’t start this challenge. Your saved work is safe. Please try again.";

export async function startBuilderStarter(
  starterId: BuilderStarterId,
  _previous: FinanceStarterState,
  _form: FormData,
): Promise<FinanceStarterState> {
  void _previous;
  void _form;
  const { user, profile } = await requireAuthenticatedIdentity();
  if (!canTryFinanceStarter(profile?.age_band)) {
    return { message: "This challenge isn’t available for this account yet." };
  }

  const starter = findCuratedStarter(starterId);
  if (!starter) return { message: "This challenge isn’t available." };
  const service = buildServiceClient();
  const active = () =>
    service
      .from("real_build_attempts")
      .select("id")
      .eq("user_id", user.id)
      .eq("status", "active")
      .maybeSingle();
  const current = await active();
  if (current.error) return { message: unavailable };
  if (current.data) redirect(`/real-quests/${current.data.id}`);

  const { topic, minutes, difficulty, focus } = starter;
  const challenge = validateChallenge(starter.challenge);
  const focus_key = buildGoalKey({ topic, minutes, focus });
  const lookup = () =>
    service
      .from("real_build_templates")
      .select("id")
      .eq("topic", topic)
      .eq("minutes", minutes)
      .eq("difficulty", difficulty)
      .eq("focus_key", focus_key)
      .eq("source", "reviewed")
      .filter("challenge->>title", "eq", challenge.title)
      .maybeSingle();
  const existing = await lookup();
  if (existing.error) return { message: unavailable };
  let templateId = existing.data?.id;
  if (!templateId) {
    const created = await service
      .from("real_build_templates")
      .insert({
        topic,
        minutes,
        difficulty,
        focus_key,
        challenge,
        source: "reviewed",
      })
      .select("id")
      .single();
    if (created.error?.code === "23505") {
      const winner = await lookup();
      if (winner.error) return { message: unavailable };
      templateId = winner.data?.id;
    } else {
      if (created.error) return { message: unavailable };
      templateId = created.data?.id;
    }
  }
  if (!templateId) return { message: unavailable };
  const saved = await service
    .from("real_build_attempts")
    .insert({
      user_id: user.id,
      template_id: templateId,
      topic,
      minutes,
      difficulty,
      focus,
      challenge,
      source: "reviewed",
    })
    .select("id")
    .single();
  if (saved.error?.code === "23505") {
    const winner = await active();
    if (!winner.error && winner.data)
      redirect(`/real-quests/${winner.data.id}`);
  }
  if (saved.error || !saved.data) return { message: unavailable };
  revalidatePath("/real-quests");
  redirect(`/real-quests/${saved.data.id}`);
}

export async function startFinanceStarter(
  previous: FinanceStarterState,
  form: FormData,
): Promise<FinanceStarterState> {
  return startBuilderStarter("finance", previous, form);
}
