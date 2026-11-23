"use server";
import { redirect } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import { portalSession } from "@/lib/portal";
import { aiCall, parseJson, pseudonymize } from "@/lib/ai-gateway";
import { DAILY_PER_PATIENT, looksUrgent, systemPrompt } from "@/lib/wolof-assistant";

const enc = encodeURIComponent;
const go = (q: string) => redirect(`/portail/assistant?${q}`);

export async function consentAssistant() {
  const s = await portalSession();
  if (!s) redirect("/portail?erreur=session");
  await createServiceClient().from("patient_portal_accounts").update({ ai_consent_at: new Date().toISOString() }).eq("patient_id", s.patient_id);
  go("ok=accord");
}

export async function askAssistant(f: FormData) {
  const s = await portalSession();
  if (!s) redirect("/portail?erreur=session");
  const q = String(f.get("q") ?? "").trim().slice(0, 500);
  if (q.length < 2) go(`erreur=${enc("Écrivez votre question.")}`);
  const db = createServiceClient();
  const [{ data: acc }, { count }, { data: p }, { data: clinic }, { data: depts }, { data: rdv }] = await Promise.all([
    db.from("patient_portal_accounts").select("ai_consent_at").eq("patient_id", s.patient_id).single(),
    db.from("portal_ai_turns").select("id", { count: "exact", head: true }).eq("patient_id", s.patient_id).gte("created_at", new Date(Date.now() - 864e5).toISOString()),
    db.from("patients").select("first_name, last_name").eq("id", s.patient_id).single(),
    db.from("clinics").select("name, phone").eq("id", s.clinic_id).single(),
    db.from("departments").select("name").eq("clinic_id", s.clinic_id).eq("active", true).order("name").limit(80),
    db.from("appointments").select("start_at, status, doctor:profiles(department:departments!profiles_department_id_fkey(name))").eq("patient_id", s.patient_id).gte("start_at", new Date().toISOString()).neq("status", "annule").order("start_at").limit(5),
  ]);
  if (!acc?.ai_consent_at) go(`erreur=${enc("Donnez d'abord votre accord pour utiliser l'assistant.")}`);
  if ((count ?? 0) >= DAILY_PER_PATIENT) go(`erreur=${enc(`Vous avez posé ${DAILY_PER_PATIENT} questions aujourd'hui. Revenez demain ou écrivez à l'équipe dans « Messages ».`)}`);
  const localUrgent = looksUrgent(q);
  const appointments = (rdv ?? []).map((r) => {
    const svc = (r.doctor as unknown as { department: { name: string } | null } | null)?.department?.name;
    return `${new Date(r.start_at).toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "short", timeZone: "Africa/Dakar" })}${svc ? `, ${svc}` : ""}`;
  });
  const r = await aiCall(db, "wolof", {
    clinicId: s.clinic_id, json: true,
    system: systemPrompt({ clinic: clinic?.name ?? "l'hôpital", phone: clinic?.phone ?? null, services: (depts ?? []).map((d) => d.name), appointments, today: new Date().toLocaleDateString("fr-FR", { timeZone: "Africa/Dakar" }) }),
    prompt: pseudonymize(q, [p?.first_name ?? "", p?.last_name ?? ""]),
  });
  if (!r.ok) go(`erreur=${enc(localUrgent ? "Le service ne répond pas. Si c'est urgent, appelez le SAMU au 1515 ou venez aux urgences." : "L'assistant n'est pas disponible pour le moment. Écrivez à l'équipe dans « Messages ».")}${localUrgent ? "&urgence=1" : ""}`);
  const out = parseJson<{ langue?: string; reponse?: string; urgence?: boolean; service?: string | null }>(r.ok ? r.text : "");
  const answer = (out?.reponse ?? "").trim();
  if (!answer) go(`erreur=${enc("Je n'ai pas compris la réponse du service. Reformulez ou écrivez à l'équipe dans « Messages ».")}`);
  const known = (depts ?? []).map((d) => d.name);
  const { data: turn } = await db.from("portal_ai_turns").insert({
    clinic_id: s.clinic_id, patient_id: s.patient_id, question: q, answer: answer.slice(0, 2000),
    language: ["wo", "fr"].includes(out?.langue ?? "") ? out!.langue : "autre", urgent: localUrgent || out?.urgence === true,
    service: out?.service && known.includes(out.service) ? out.service : null, provider: r.ok ? r.provider : "", model: r.ok ? r.model : "",
  }).select("id").single();
  go(`t=${turn?.id ?? ""}`);
}

export async function rateTurn(id: string, good: boolean) {
  const s = await portalSession();
  if (!s) redirect("/portail?erreur=session");
  await createServiceClient().from("portal_ai_turns").update({ feedback: good ? "utile" : "pas_compris" }).eq("id", id).eq("patient_id", s.patient_id).is("feedback", null);
  go(`t=${id}&ok=avis`);
}
