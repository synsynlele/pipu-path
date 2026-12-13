import "server-only";

import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function adultIntakeApplies() {
  const client = await createServerSupabaseClient();
  const rpc = client.rpc.bind(client) as unknown as (
    name: "pipupath_adult_intake_applies",
  ) => PromiseLike<{ data: unknown; error: unknown }>;
  const { data, error } = await rpc("pipupath_adult_intake_applies");
  if (error || typeof data !== "boolean") {
    throw new Error("PipuPath intake settings are unavailable.");
  }
  return data;
}
