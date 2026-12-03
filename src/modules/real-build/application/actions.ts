"use server";
import { revalidatePath } from "next/cache";
import { buildGoalKey } from "../infrastructure/goal-key";
import { generateBuildTemplate } from "../infrastructure/provider";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createLogger } from "@/lib/observability/logger";
import { requireAuthenticatedIdentity } from "@/modules/identity/infrastructure/identity-dal";
import {
  choiceSchema,
  draftSchema,
  canRecordAttempt,
  validateChallenge,
  withBuilderAge,
  OPEN_QUEST_TOPIC,
} from "../domain/build";
import { isFinanceStarter } from "../domain/finance-starter";
import { buildServiceClient } from "../infrastructure/client";
import { startBuildForUser } from "./start-build";
import { continueBuildForUser } from "./continue-build";
export type BuildFormState = { ok: boolean; message: string; version?: number };
const logger = createLogger();

export async function tailorReviewedBuild(
  _previous: BuildFormState,
  form: FormData,
): Promise<BuildFormState> {
  const { user, profile } = await requireAuthenticatedIdentity();
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success)
    return { ok: false, message: "Open your saved Quest and try again." };
  const service = buildServiceClient();
  const existing = await service
    .from("real_build_attempts")
    .select("*")
    .eq("id", id.data)
    .eq("user_id", user.id)
    .eq("status", "active")
    .maybeSingle();
  if (existing.error || !existing.data)
    return {
      ok: false,
      message: "This Quest is no longer active. Reload the page.",
    };
  const old = existing.data;
  if (isFinanceStarter(old.challenge?.title, old.source))
    return {
      ok: false,
      message: "This challenge uses a fixed no-spend activity, not AI.",
    };
  if (old.source !== "reviewed")
    return { ok: false, message: "This Quest is already AI-generated." };
  if (
    old.draft.evidence.trim() ||
    old.draft.reflection.trim() ||
    old.draft.nextChange.trim() ||
    old.draft.link.trim() ||
    old.image_path
  )
    return {
      ok: false,
      message:
        "You already have evidence here. Save or set aside this Quest first so your work is not replaced.",
    };
  const choice = choiceSchema.safeParse({
    topic: old.topic,
    minutes: old.minutes,
    focus: old.focus,
  });
  if (!choice.success)
    return {
      ok: false,
      message:
        "This goal needs a fresh Quest. Set aside the starter and try again.",
    };
  const scopedChoice = withBuilderAge(choice.data, profile?.age_band);
  const focusKey = buildGoalKey(scopedChoice);
  const pool = await service
    .from("real_build_templates")
    .select("*")
    .eq("topic", choice.data.topic)
    .eq("minutes", choice.data.minutes)
    .eq("difficulty", old.difficulty)
    .eq("focus_key", focusKey)
    .eq("source", "openai")
    .order("created_at", { ascending: false })
    .limit(10);
  if (pool.error)
    return {
      ok: false,
      message: "Could not check your tailored Quest. Please try again.",
    };
  let template = (pool.data ?? []).find((row) => {
    try {
      validateChallenge(row.challenge);
      return true;
    } catch {
      return false;
    }
  });
  if (!template) {
    const allowed = await service.rpc("begin_real_build_request", {
      user_input: user.id,
    });
    if (allowed.error)
      return {
        ok: false,
        message: "Could not check AI availability. Try again.",
      };
    if (!allowed.data)
      return {
        ok: false,
        message:
          "Your AI request limit has been reached. Your current Quest is safe; try later.",
      };
    let challenge;
    try {
      challenge = await generateBuildTemplate(scopedChoice, [], old.difficulty);
    } catch (error) {
      logger.warn("real_build_explicit_tailoring_failed", {
        code:
          error instanceof Error &&
          /^(BUILD_|OPENAI_)[A-Z_0-9]+$/.test(error.message)
            ? error.message
            : "BUILD_INVALID_AI_OUTPUT",
      });
      return {
        ok: false,
        message:
          "AI could not make a tailored Quest this time. Your current Quest and progress are unchanged. You can try again later.",
      };
    }
    const savedTemplate = await service
      .from("real_build_templates")
      .insert({
        topic: choice.data.topic,
        minutes: choice.data.minutes,
        difficulty: old.difficulty,
        focus_key: focusKey,
        challenge,
        source: "openai",
      })
      .select("*")
      .single();
    if (savedTemplate.error || !savedTemplate.data)
      return {
        ok: false,
        message:
          "The tailored Quest was created but could not be saved. Your current Quest is safe.",
      };
    template = savedTemplate.data;
  }
  const updated = await service
    .from("real_build_attempts")
    .update({
      challenge: template.challenge,
      template_id: template.id,
      source: "openai",
      version: old.version + 1,
    })
    .eq("id", old.id)
    .eq("user_id", user.id)
    .eq("source", "reviewed")
    .eq("status", "active")
    .eq("version", old.version)
    .select("id")
    .maybeSingle();
  if (updated.error || !updated.data)
    return {
      ok: false,
      message:
        "Your Quest changed in another tab. Your existing work is safe; reload to see it.",
    };
  revalidatePath("/real-quests");
  revalidatePath(`/real-quests/${old.id}`);
  redirect(`/real-quests/${old.id}`);
}

export async function startRealBuild(
  _previous: BuildFormState,
  form: FormData,
): Promise<BuildFormState> {
  const { user, profile } = await requireAuthenticatedIdentity();
  const choice = choiceSchema.safeParse({
    topic: form.get("topic") ?? OPEN_QUEST_TOPIC,
    minutes: form.get("minutes"),
    focus: form.get("focus"),
    ...(form.has("kind")
      ? {
          discovery: {
            kind: form.get("kind"),
            setting: form.get("setting"),
            obstacle: form.get("obstacle"),
            resources: form.get("resources"),
          },
        }
      : {}),
  });
  if (!choice.success)
    return {
      ok: false,
      message: "Explain the problem you want to solve and pick a time.",
    };
  let id: string;
  try {
    id = await startBuildForUser(
      user.id,
      withBuilderAge(choice.data, profile?.age_band),
    );
  } catch (error) {
    const code = error instanceof Error ? error.message : "BUILD_UNKNOWN";
    logger.warn("real_build_start_failed", {
      code: /^(?:BUILD_[A-Z_]+|OPENAI_[A-Z_0-9]+)$/.test(code)
        ? code
        : "BUILD_UNKNOWN",
    });
    return {
      ok: false,
      message:
        code === "BUILD_BUSY"
          ? "A challenge for this topic is being prepared. Try again in a moment."
          : code === "BUILD_AI_LIMIT"
            ? "New AI requests are paused briefly after several attempts. Your work is safe. Retry later or choose another topic with a saved challenge."
            : code === "OPENAI_TIMEOUT"
              ? "AI took too long. Your work is safe. Try again."
              : code === "BUILD_SAVE_FAILED"
                ? "Your Quest was prepared but could not be saved. Please try again. Your chosen goal is still here."
                : code === "BUILD_LOAD_FAILED"
                  ? "Your Quest could not connect to its saved progress. Please try again shortly."
                  : "We couldn’t prepare a Quest right now. Your goal is still here. Please try again.",
    };
  }
  revalidatePath("/real-quests");
  redirect(`/real-quests/${id}`);
}
const identity = z.object({
  id: z.uuid(),
  version: z.coerce.number().int().positive(),
  intent: z.enum(["save", "record", "archive"]),
});
export async function saveRealBuild(
  _previous: BuildFormState,
  form: FormData,
): Promise<BuildFormState> {
  const { user } = await requireAuthenticatedIdentity();
  const key = identity.safeParse({
    id: form.get("id"),
    version: form.get("version"),
    intent: form.get("intent"),
  });
  const draft = draftSchema.safeParse({
    evidence: form.get("evidence") ?? "",
    link: form.get("link") ?? "",
    reflection: form.get("reflection") ?? "",
    nextChange: form.get("nextChange") ?? "",
    outcome: form.get("outcome") ?? "",
  });
  if (!key.success || !draft.success)
    return {
      ok: false,
      message:
        "Check the fields. Use a full http or https link, or leave it empty.",
    };
  if (key.data.intent === "record" && !canRecordAttempt(draft.data))
    return {
      ok: false,
      message:
        "Describe what you actually did (at least 20 characters), what you learned and your next change (at least 10 each). Choose what happened.",
    };
  const service = buildServiceClient();
  const owned = await service
    .from("real_build_attempts")
    .select("id,status,image_path,version,source,challenge")
    .eq("id", key.data.id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (owned.error || !owned.data)
    return {
      ok: false,
      message:
        "This attempt could not be opened. Return to Real Quests and try again.",
    };
  if (owned.data.status !== "active" || owned.data.version !== key.data.version)
    return {
      ok: false,
      message:
        "This attempt changed in another tab. Your edits are still here. Copy any unsaved text, then reload to see the latest saved version.",
    };
  const image = form.get("photo");
  if (
    isFinanceStarter(owned.data.challenge?.title, owned.data.source) &&
    (draft.data.link || (image instanceof File && image.size > 0))
  ) {
    return {
      ok: false,
      message:
        "For this challenge, save a written note only. Do not attach a link or photo.",
    };
  }
  let newPath: string | null = null;
  if (image instanceof File && image.size > 0) {
    if (
      image.size > 3 * 1024 * 1024 ||
      !["image/jpeg", "image/png", "image/webp"].includes(image.type)
    )
      return {
        ok: false,
        message:
          "Choose one JPG, PNG or WebP image smaller than 3 MB, or use a written account.",
      };
    const bytes = new Uint8Array(await image.arrayBuffer());
    const valid =
      image.type === "image/jpeg"
        ? bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
        : image.type === "image/png"
          ? [137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v)
          : String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
            String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
    if (!valid)
      return {
        ok: false,
        message:
          "This file does not match its image type. Choose another image or save a written account.",
      };
    const extension =
      image.type === "image/jpeg"
        ? "jpg"
        : image.type === "image/png"
          ? "png"
          : "webp";
    newPath = `${user.id}/${key.data.id}/${crypto.randomUUID()}.${extension}`;
    const upload = await service.storage
      .from("real-build-evidence")
      .upload(newPath, bytes, { contentType: image.type, upsert: false });
    if (upload.error)
      return {
        ok: false,
        message:
          "Your photo could not be uploaded. Your text is still here. Try again or remove the photo.",
      };
  }
  const status =
    key.data.intent === "record"
      ? "recorded"
      : key.data.intent === "archive"
        ? "archived"
        : "active";
  const saved = await service
    .from("real_build_attempts")
    .update({
      draft: draft.data,
      status,
      version: key.data.version + 1,
      image_path: newPath ?? owned.data.image_path,
      recorded_at: status === "recorded" ? new Date().toISOString() : null,
    })
    .eq("id", key.data.id)
    .eq("user_id", user.id)
    .eq("version", key.data.version)
    .eq("status", "active")
    .select("id")
    .maybeSingle();
  if (saved.error || !saved.data) {
    if (newPath)
      await service.storage.from("real-build-evidence").remove([newPath]);
    return {
      ok: false,
      message:
        "Your attempt was not saved. Keep this page open and try again. If another tab changed it, copy your text before reloading.",
    };
  }
  // Previous images are retained as private evidence; account deletion removes owner-folder objects.
  revalidatePath("/real-quests");
  revalidatePath(`/real-quests/${key.data.id}`);
  revalidatePath("/you");
  if (status !== "active")
    redirect(
      status === "recorded" ? `/real-quests/${key.data.id}` : "/real-quests",
    );
  return {
    ok: true,
    message: "Saved. You can safely leave and return.",
    version: key.data.version + 1,
  };
}

export async function improveRealBuild(
  _previous: BuildFormState,
  form: FormData,
): Promise<BuildFormState> {
  const { user, profile } = await requireAuthenticatedIdentity();
  const id = z.uuid().safeParse(form.get("id"));
  if (!id.success)
    return { ok: false, message: "Open your saved attempt and try again." };
  if (form.get("useNotes") !== "yes")
    return {
      ok: false,
      message:
        "Choose whether AI may use your saved written notes to plan the next step.",
    };
  let nextId: string;
  try {
    nextId = profile?.age_band
      ? await continueBuildForUser(user.id, id.data, profile.age_band)
      : await continueBuildForUser(user.id, id.data);
  } catch (error) {
    const code =
      error instanceof Error &&
      /^(BUILD_|OPENAI_)[A-Z_0-9]+$/.test(error.message)
        ? error.message
        : "BUILD_UNKNOWN";
    logger.warn("real_build_continuation_failed", { code });
    return {
      ok: false,
      message:
        code === "BUILD_RETIRED"
          ? "This old planning-only Quest has been retired. Start a new practical Quest instead."
          : code === "BUILD_PREVIOUS_MISSING"
            ? "This recorded attempt could not be opened. Return to your saved Quests."
            : code === "BUILD_AI_LIMIT"
              ? "Your AI request limit has been reached. Your saved work is safe; try later."
              : code === "BUILD_BUSY"
                ? "Your next step is already being prepared. Try again in a moment."
                : "We could not prepare your continuation right now. Your previous Quest and notes are safe. Please try again.",
    };
  }
  revalidatePath("/real-quests");
  revalidatePath("/you");
  redirect(`/real-quests/${nextId}`);
}
