"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { LAB_ROLES } from "@/lib/types";
import { critical, paramsOf } from "@/lib/lab";

export async function markCollected(id: string) {
  await requireRole(LAB_ROLES);
  const supabase = await createClient();
  await supabase.from("lab_orders").update({ status: "prelevee" }).eq("id", id).eq("status", "demandee");
  revalidatePath(`/labo/${id}`);
  redirect(`/labo/${id}`);
}

export async function saveResults(id: string, f: FormData) {
  const staff = await requireRole(["admin", "labo"]);
  const supabase = await createClient();
  const results: Record<string, Record<string, string>> = {};
  for (const [k, v] of f.entries()) {
    const m = /^r__(.+?)__(.+)$/.exec(k);
    if (m && String(v).trim()) (results[m[1]] ??= {})[m[2]] = String(v).trim();
  }
  const validate = f.get("validate") === "1";
  const comment = str(f.get("comment"));
  let override = "";
  let refusal: string | null = null;
  if (validate) {
    // contrôle qualité du jour rejeté : validation refusée, sauf dérogation motivée
    const { data: items } = await supabase.from("lab_order_items").select("test_id, test_name").eq("order_id", id);
    const tids = [...new Set((items ?? []).map((i) => i.test_id).filter((x): x is string => !!x))];
    const { data: qc } = tids.length ? await supabase.rpc("lab_qc_today", { p_tests: tids }) : { data: [] };
    const rej = ((qc ?? []) as { test_id: string; status: string }[]).filter((q) => q.status === "rejete").map((q) => (items ?? []).find((i) => i.test_id === q.test_id)?.test_name);
    if (rej.length) {
      if (f.get("qc_override") !== "1") refusal = `Contrôle qualité du jour rejeté (${rej.join(", ")}) : les résultats sont enregistrés mais ne peuvent pas être validés. Réalisez l'action corrective et repassez le contrôle, ou cochez la dérogation en motivant votre décision.`;
      else if ((comment ?? "").length < 10) refusal = "Dérogation au contrôle qualité : indiquez le motif dans le commentaire du biologiste (les résultats sont enregistrés).";
      else override = `\n[Validé malgré le contrôle qualité rejeté (${rej.join(", ")}) par ${staff.full_name} le ${new Date().toLocaleString("fr-FR", { timeZone: "Africa/Dakar" })}]`;
    }
  }
  if (refusal) {
    // les valeurs saisies ne sont pas perdues : enregistrées sans validation
    const { error } = await supabase.from("lab_results").upsert({ order_id: id, clinic_id: staff.clinic_id, results, comment });
    if (!error) await supabase.from("lab_orders").update({ status: "resultats" }).eq("id", id);
    redirect(`/labo/${id}?erreur=${encodeURIComponent(error?.message ?? refusal)}`);
  }
  const { error } = await supabase.from("lab_results").upsert({
    order_id: id, clinic_id: staff.clinic_id, results, comment: ((comment ?? "") + override).trim() || null,
    ...(validate ? { validated_by: staff.id, validated_at: new Date().toISOString() } : {}),
  });
  if (error) redirect(`/labo/${id}?erreur=${encodeURIComponent(error.message)}`);
  await supabase.from("lab_orders").update({ status: validate ? "validee" : "resultats" }).eq("id", id);
  if (validate) {
    // valeurs critiques : alerte immédiate au prescripteur
    const { data: items } = await supabase.from("lab_order_items").select("id, test_name, parameters").eq("order_id", id);
    const crit: string[] = [];
    for (const it of items ?? []) for (const p of paramsOf(it.parameters)) {
      const v = results[it.id]?.[p.name];
      if (critical(v, p)) crit.push(`${it.test_name} — ${p.name} : ${v}${p.unit ? " " + p.unit : ""}`);
    }
    if (crit.length) await supabase.rpc("notify_critical", { p_order: id, p_text: crit.join(" ; ") });
  }
  revalidatePath(`/labo/${id}`);
  redirect(`/labo/${id}?ok=${validate ? "valide" : "enregistre"}`);
}

export async function cancelOrder(id: string) {
  await requireRole(LAB_ROLES);
  const supabase = await createClient();
  await supabase.from("lab_orders").update({ status: "annulee" }).eq("id", id).neq("status", "validee");
  redirect("/labo");
}
