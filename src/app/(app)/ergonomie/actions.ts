"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getStaff, getWorkspaceContext, requireRole } from "@/lib/session";

const enc = encodeURIComponent;

/** Questionnaire SUS : dix réponses de 1 à 5 ; une réponse par agent et par mois (la plus récente remplace). */
export async function submitSus(f: FormData) {
  const staff = await getStaff();
  const answers = Array.from({ length: 10 }, (_, i) => Number(f.get(`q${i + 1}`)));
  if (answers.some((x) => !Number.isInteger(x) || x < 1 || x > 5)) redirect(`/ergonomie/avis?erreur=${enc("Répondez aux dix questions.")}`);
  const { active, style } = await getWorkspaceContext(staff);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("submit_sus", { p_answers: answers, p_comment: String(f.get("comment") ?? "").slice(0, 1000), p_workspace: active?.key ?? null, p_style: style });
  if (error) redirect(`/ergonomie/avis?erreur=${enc(error.message)}`);
  revalidatePath("/", "layout");
  redirect(`/ergonomie/avis?ok=${data}`);
}

export async function setUxMeasure(on: boolean) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_ux_measure", { p_on: on });
  revalidatePath("/", "layout");
  redirect(`/ergonomie?${error ? `erreur=${enc(error.message)}` : "ok=1"}`);
}
