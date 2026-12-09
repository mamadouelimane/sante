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
  const { data: tubes } = await supabase.from("lab_specimens").select("id").eq("order_id", id).eq("status", "a_prelever");
  for (const t of tubes ?? []) await supabase.rpc("lab_specimen_step", { p_specimen: t.id, p_step: "preleve" });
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
  const mode = String(f.get("validate") ?? "0");
  const validate = mode === "1";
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
  // résultats structurés : valeurs de référence selon l'âge et le sexe, delta check, réflexes, validation automatique
  const { data: st, error: stErr } = await supabase.rpc("lab_structure", { p_order: id, p_mode: validate ? "bio" : mode === "tech" ? "tech" : "save" });
  if (stErr) redirect(`/labo/${id}?erreur=${encodeURIComponent(stErr.message)}`);
  const s = (st ?? {}) as { auto?: boolean; reflexes?: string[] };
  const extra = s.reflexes?.length ? `&reflexe=${encodeURIComponent(s.reflexes.join(", "))}` : "";
  if (s.auto) { revalidatePath(`/labo/${id}`); redirect(`/labo/${id}?ok=auto${extra}`); }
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
  redirect(`/labo/${id}?ok=${validate ? "valide" : mode === "tech" ? "technique" : "enregistre"}${extra}`);
}

export async function cancelOrder(id: string) {
  await requireRole(LAB_ROLES);
  const supabase = await createClient();
  await supabase.from("lab_orders").update({ status: "annulee" }).eq("id", id).neq("status", "validee");
  redirect("/labo");
}

// ---------------------------------------------------------------- lot 106 : tubes, valeurs critiques, examens ajoutés, qualité
const enc = encodeURIComponent;
const back = (path: string, error: { message: string } | null, ok: string): never => {
  revalidatePath(path.split("?")[0]);
  redirect(`${path}${path.includes("?") ? "&" : "?"}${error ? `erreur=${enc(error.message.includes("violates check") ? "Valeur hors limites : vérifiez la saisie." : error.message)}` : `ok=${ok}`}`);
};
export async function specimenStep(specimen: string, step: string, backTo: string, f: FormData) {
  await requireRole(LAB_ROLES);
  const { error } = await (await createClient()).rpc("lab_specimen_step", { p_specimen: specimen, p_step: step, p_reason: str(f.get("reason")), p_note: str(f.get("note")), p_location: str(f.get("location")) });
  back(backTo, error, `tube_${step}`);
}
export async function receiveByScan(f: FormData) {
  await requireRole(["admin", "labo"]);
  const raw = String(f.get("scan") ?? "").trim().toUpperCase();
  const code = raw.split("-").pop() ?? "";
  if (!code) redirect(`/labo/reception?erreur=${enc("Scannez le code-barres du tube.")}`);
  const supabase = await createClient();
  const { data: s } = await supabase.from("lab_specimens").select("id, order_id").eq("barcode", code).maybeSingle();
  if (!s) redirect(`/labo/reception?erreur=${enc(`Aucun tube ${code}.`)}`);
  const { error } = await supabase.rpc("lab_specimen_step", { p_specimen: s!.id, p_step: "recu" });
  back("/labo/reception", error, `recu&tube=${code}`);
}
export async function criticalCall(order: string, call: string, status: string, f: FormData) {
  await requireRole(["admin", "labo"]);
  const { error } = await (await createClient()).rpc("lab_critical_call", { p_call: call, p_status: status, p_recipient: str(f.get("recipient")) ?? "", p_role: str(f.get("role")) ?? "",
    p_read_back: f.get("read_back") === "1", p_note: str(f.get("note")) ?? "" });
  back(`/labo/${order}`, error, "appel");
}
export async function addTest(order: string, f: FormData) {
  await requireRole(["admin", "labo", "medecin"]);
  const { data, error } = await (await createClient()).rpc("lab_add_test", { p_order: order, p_test: str(f.get("test_id")) });
  back(`/labo/${order}`, error, data === "meme_tube" ? "ajout_meme_tube" : "ajout_nouveau_tube");
}
export async function setUrgency(order: string, f: FormData) {
  await requireRole(LAB_ROLES);
  const { error } = await (await createClient()).from("lab_orders").update({ urgency: f.get("urgency") === "urgent" ? "urgent" : "routine", pregnant: f.get("pregnant") === "1" }).eq("id", order);
  back(`/labo/${order}`, error, "urgence");
}
export async function toggleAutoverify(test: string, on: boolean) {
  await requireRole(["admin", "labo"]);
  const { error } = await (await createClient()).rpc("lab_set_autoverify", { p_test: test, p_on: on });
  back("/labo/indicateurs", error, on ? "auto_on" : "auto_off");
}
export async function saveEqa(f: FormData) {
  const staff = await requireRole(["admin", "labo"]);
  const acceptable = f.get("acceptable") === "1";
  const ca = str(f.get("corrective_action"));
  if (!acceptable && !ca) redirect(`/labo/indicateurs?erreur=${enc("Résultat non acceptable : décrivez l'action corrective.")}`);
  const z = String(f.get("z_score") ?? "").trim();
  const { error } = await (await createClient()).from("lab_eqa").insert({ clinic_id: staff.clinic_id, scheme: str(f.get("scheme")), test_id: str(f.get("test_id")), sample: str(f.get("sample")),
    received_on: str(f.get("received_on")) ?? new Date().toISOString().slice(0, 10), result: str(f.get("result")), target: str(f.get("target")), z_score: z ? Number(z.replace(",", ".")) : null,
    acceptable, corrective_action: ca, recorded_by: staff.id });
  back("/labo/indicateurs", error, "eqa");
}
export async function saveCompetency(f: FormData) {
  const staff = await requireRole(["admin", "labo"]);
  const { error } = await (await createClient()).from("lab_competencies").insert({ clinic_id: staff.clinic_id, profile_id: str(f.get("profile_id")), area: str(f.get("area")),
    assessed_on: str(f.get("assessed_on")) ?? new Date().toISOString().slice(0, 10), valid_until: str(f.get("valid_until")), assessor: staff.id, note: str(f.get("note")) });
  back("/labo/indicateurs", error, "habilitation");
}
// anatomie pathologique
export async function createPathology(f: FormData) {
  const staff = await requireRole(["admin", "labo", "medecin"]);
  const supabase = await createClient();
  const file = (str(f.get("patient_file")) ?? "").toUpperCase();
  const { data: p } = await supabase.from("patients").select("id").eq("file_number", file).maybeSingle();
  if (!p) redirect(`/labo/anapath?erreur=${enc(`Aucun patient avec le dossier ${file}.`)}`);
  const { data, error } = await supabase.from("pathology_cases").insert({ clinic_id: staff.clinic_id, patient_id: p!.id, requested_by: staff.role === "medecin" ? staff.id : null,
    specimen_type: str(f.get("specimen_type")) ?? "biopsie", site: str(f.get("site")) ?? "", clinical_info: str(f.get("clinical_info")), created_by: staff.id }).select("id").single();
  if (error) redirect(`/labo/anapath?erreur=${enc(error.message)}`);
  redirect(`/labo/anapath/${data!.id}?ok=cree`);
}
export async function savePathology(id: string, f: FormData) {
  const staff = await requireRole(["admin", "labo"]);
  const n = (k: string) => { const s = String(f.get(k) ?? "").trim(); return s ? Number(s) : null; };
  const row = { macroscopy: str(f.get("macroscopy")), blocks: n("blocks"), slides: n("slides"), block_labels: str(f.get("block_labels")), microscopy: str(f.get("microscopy")),
    conclusion: str(f.get("conclusion")), malignant: f.get("malignant") === "1", tnm_t: str(f.get("tnm_t")), tnm_n: str(f.get("tnm_n")), tnm_m: str(f.get("tnm_m")),
    grade: str(f.get("grade")), margins: str(f.get("margins")), icdo: str(f.get("icdo")) };
  const status = row.microscopy ? "microscopie" : row.macroscopy ? "macroscopie" : "recu";
  const { error } = await (await createClient()).from("pathology_cases").update({ ...row, status, ...(row.microscopy ? { reader: staff.id } : {}) }).eq("id", id).neq("status", "valide");
  back(`/labo/anapath/${id}`, error, "enregistre");
}
export async function secondReading(id: string, agree: boolean, f: FormData) {
  const staff = await requireRole(["admin", "labo"]);
  const supabase = await createClient();
  const { data: c } = await supabase.from("pathology_cases").select("reader").eq("id", id).single();
  if (!c?.reader) redirect(`/labo/anapath/${id}?erreur=${enc("Enregistrez d'abord la lecture microscopique.")}`);
  if (c?.reader === staff.id) redirect(`/labo/anapath/${id}?erreur=${enc("La double lecture doit être faite par un autre biologiste ou pathologiste.")}`);
  const note = str(f.get("note"));
  if (!agree && !note) redirect(`/labo/anapath/${id}?erreur=${enc("Motivez le désaccord.")}`);
  const { error } = await supabase.from("pathology_cases").update({ second_reader: staff.id, second_agree: agree, second_note: note }).eq("id", id);
  back(`/labo/anapath/${id}`, error, "double_lecture");
}
export async function validatePathology(id: string) {
  await requireRole(["admin", "labo"]);
  const { error } = await (await createClient()).rpc("pathology_validate", { p_case: id });
  back(`/labo/anapath/${id}`, error, "valide");
}

export async function acknowledgeCriticalResult(order: string, call: string) {
  await requireRole(["medecin"]);
  const { error } = await (await createClient()).rpc("acknowledge_lab_critical_call", {
    p_order: order,
    p_call: call,
  });
  if (error) redirect(`/labo/${order}?erreur=${encodeURIComponent(error.message)}`);
  revalidatePath(`/labo/${order}`);
  redirect(`/labo/${order}?ok=accuse`);
}

export async function retryCriticalResult(order: string, call: string) {
  await requireRole(["admin", "labo"]);
  const { error } = await (await createClient()).rpc("retry_lab_critical_call", { p_order: order, p_call: call });
  if (error) redirect(`/labo/${order}?erreur=${encodeURIComponent(error.message)}`);
  revalidatePath(`/labo/${order}`);
  redirect(`/labo/${order}?ok=relance`);
}

export async function finishCriticalFollowup(call: string, form: FormData) {
  await requireRole(["admin", "medecin"]);
  const { error } = await (await createClient()).rpc("resolve_lab_critical_followup", {
    p_call: call, p_resolution: String(form.get("resolution") ?? "").trim(),
  });
  redirect(`/labo/alertes-critiques?${new URLSearchParams(error ? { vue: "acquittees", erreur: error.message } : { vue: "traitees" })}`);
}

export async function assignCriticalFollowup(call: string, form: FormData) {
  await requireRole(["admin", "medecin"]);
  const db = await createClient();
  const date = new Date(`${String(form.get("due") ?? "")}Z`);
  const { error } = Number.isFinite(date.getTime())
    ? await db.rpc("assign_lab_critical_followup", {
        p_call: call, p_delegate: String(form.get("delegate") ?? "") || null, p_due: date.toISOString(),
      })
    : { error: { message: "Échéance invalide." } };
  redirect(`/labo/alertes-critiques?${new URLSearchParams({ vue: "acquittees", ...(error ? { erreur: error.message } : {}) })}`);
}
