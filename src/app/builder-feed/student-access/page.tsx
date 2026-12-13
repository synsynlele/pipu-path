import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  feedEnabled,
  isStudentSharingAge,
} from "@/modules/builder-feed/contract";
import { getIdentityState } from "@/modules/identity/infrastructure/identity-dal";
import { StudentAccessForm } from "./form";

export default async function StudentAccessPage() {
  if (!feedEnabled()) notFound();
  const state = await getIdentityState();
  if (!state.user) redirect("/login?next=/builder-feed/student-access");
  if (!state.profile || state.checkpoint?.status !== "completed")
    redirect("/onboarding/identity");
  if (!state.profile.is_minor || !isStudentSharingAge(state.profile.age_band))
    notFound();

  return (
    <main className="mx-auto max-w-xl space-y-4 px-5 py-8">
      <Link
        href="/builder-feed"
        className="inline-flex min-h-11 items-center underline"
      >
        Back to Feed
      </Link>
      <h1 className="text-2xl font-bold">
        Hand your phone to your parent or guardian
      </h1>
      <p>
        They can confirm once right here. You’ll stay signed in, and you can
        keep watching builds while the request is checked.
      </p>
      <StudentAccessForm />
    </main>
  );
}
