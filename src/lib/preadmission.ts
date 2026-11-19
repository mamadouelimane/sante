import { createClient } from "./supabase/server";

// Pré-admission : ce qui doit être prêt avant la venue du patient pour une hospitalisation
// ou une intervention programmée. Les éléments vérifiables le sont automatiquement dans le dossier.

export const PRE_KIND: Record<string, string> = { chirurgie: "Intervention chirurgicale", medecine: "Hospitalisation en médecine", maternite: "Maternité (accouchement programmé, césarienne)", examen: "Examen ou acte sous surveillance", autre: "Autre" };
export const PRE_STATUS: Record<string, { label: string; tone: "info" | "ok" | "primary" | "neutral" }> = {
  prevue: { label: "Prévue", tone: "info" }, prete: { label: "Dossier prêt", tone: "ok" }, admise: { label: "Admise", tone: "primary" }, annulee: { label: "Annulée", tone: "neutral" },
};
export const MANUAL_ITEMS: [string, string][] = [
  ["consignes", "Consignes données au patient (jeûne, traitements à arrêter, documents à apporter, accompagnant)"],
  ["lit", "Lit ou chambre réservé(e) dans l'unité"],
];

export type CheckItem = { key: string; label: string; ok: boolean; required: boolean; detail: string; href?: string };

export async function readiness(pre: { id: string; patient_id: string; kind: string; checklist: Record<string, boolean> | null }) {
  const supabase = await createClient();
  const pid = pre.patient_id;
  const since = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
  const [{ data: p }, { data: chk }, { data: quote }, { data: consent }, { data: lab }, { data: surg }] = await Promise.all([
    supabase.from("patients").select("payer_id, rights_until, payer:payers(name)").eq("id", pid).maybeSingle(),
    supabase.from("coverage_checks").select("checked_at, mode").eq("patient_id", pid).eq("result", "ouverts").gte("checked_at", since(30)).order("checked_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("quotes").select("id, number, status").eq("patient_id", pid).in("status", ["accepte", "facture", "remis"]).gte("created_at", since(60)).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("patient_attachments").select("id, uploaded_at").eq("patient_id", pid).eq("category", "consentement").is("deleted_at", null).gte("uploaded_at", since(90)).limit(1).maybeSingle(),
    supabase.from("lab_orders").select("id, created_at").eq("patient_id", pid).eq("status", "validee").gte("created_at", since(30)).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    pre.kind === "chirurgie"
      ? supabase.from("surgeries").select("id, procedure, scheduled_at, consult:anesthesia_consults(fit_for_surgery, consent, consulted_at)").eq("patient_id", pid).neq("status", "annulee").gte("created_at", since(90)).order("created_at", { ascending: false }).limit(1).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const surgical = pre.kind === "chirurgie" || pre.kind === "maternite";
  const payer = (p?.payer as unknown as { name: string } | null)?.name;
  const consult = surg ? ((surg as unknown as { consult: { fit_for_surgery: boolean; consent: boolean; consulted_at: string } | { fit_for_surgery: boolean; consent: boolean; consulted_at: string }[] | null }).consult) : null;
  const ac = Array.isArray(consult) ? consult[0] : consult;
  const items: CheckItem[] = [
    {
      key: "droits", label: "Droits de prise en charge vérifiés (moins de 30 jours)", required: !!p?.payer_id,
      ok: !p?.payer_id || !!chk, href: `/patients/${pid}/droits`,
      detail: !p?.payer_id ? "Patient sans organisme : paiement direct" : chk ? `Vérifiés le ${new Date(chk.checked_at).toLocaleDateString("fr-FR")} (${payer})` : `À vérifier auprès de ${payer}`,
    },
    {
      key: "devis", label: "Devis remis au patient", required: false, ok: !!quote, href: quote ? `/devis/${quote.id}` : `/devis/nouveau?patient=${pid}`,
      detail: quote ? `Devis n° ${quote.number} (${quote.status === "remis" ? "remis, en attente d'acceptation" : quote.status === "accepte" ? "accepté" : "facturé"})` : "Aucun devis récent",
    },
    {
      key: "consentement", label: "Consentement éclairé signé et numérisé", required: surgical, ok: !!consent || !!ac?.consent, href: `/patients/${pid}/pieces`,
      detail: consent ? `Déposé le ${new Date(consent.uploaded_at).toLocaleDateString("fr-FR")}` : ac?.consent ? "Recueilli lors de la consultation d'anesthésie" : "Aucun consentement au dossier",
    },
    {
      key: "bilan", label: "Bilan biologique pré-opératoire validé (moins de 30 jours)", required: pre.kind === "chirurgie", ok: !!lab, href: lab ? `/labo/${lab.id}` : `/patients/${pid}`,
      detail: lab ? `Validé, demande du ${new Date(lab.created_at).toLocaleDateString("fr-FR")}` : "Aucun bilan validé récent",
    },
  ];
  if (pre.kind === "chirurgie") items.push({
    key: "anesthesie", label: "Consultation pré-anesthésique : apte", required: true, ok: !!ac?.fit_for_surgery,
    href: surg ? `/bloc/${surg.id}/anesthesie` : "/bloc",
    detail: !surg ? "Aucune intervention programmée au bloc pour ce patient" : !ac ? `Intervention « ${surg.procedure} » : consultation à faire` : ac.fit_for_surgery ? `Apte (consultation du ${new Date(ac.consulted_at).toLocaleDateString("fr-FR")})` : "Déclaré inapte : reporter l'intervention",
  });
  for (const [k, l] of MANUAL_ITEMS) items.push({ key: k, label: l, required: true, ok: !!pre.checklist?.[k], detail: pre.checklist?.[k] ? "Fait" : "À faire" });
  const missing = items.filter((i) => i.required && !i.ok);
  return { items, missing, ready: missing.length === 0 };
}
