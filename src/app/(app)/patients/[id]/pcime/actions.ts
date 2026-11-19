"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { classify, worst, type ImciInput } from "@/lib/imci";

const num = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim().replace(",", "."); if (!s) return null; const n = Number(s); return Number.isFinite(n) ? n : null; };
const yes = (f: FormData, k: string) => f.get(k) === "1";

export async function assessImci(patientId: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const supabase = await createClient();
  const { data: p } = await supabase.from("patients").select("birth_date").eq("id", patientId).single();
  const back = (m: string): never => redirect(`/patients/${patientId}/pcime?erreur=${encodeURIComponent(m)}`);
  if (!p?.birth_date) back("Date de naissance inconnue : la PCIME s'applique aux enfants de 2 mois à 5 ans.");
  const b = new Date(p!.birth_date!), n = new Date();
  const ageMonths = (n.getFullYear() - b.getFullYear()) * 12 + n.getMonth() - b.getMonth() - (n.getDate() < b.getDate() ? 1 : 0);
  if (ageMonths < 2 || ageMonths > 59) back("La PCIME s'applique aux enfants de 2 mois à 5 ans.");
  const input: ImciInput = {
    ageMonths, weightKg: num(f.get("weight")), temp: num(f.get("temp")),
    danger: { unableDrink: yes(f, "unable_drink"), vomitsAll: yes(f, "vomits_all"), convulsions: yes(f, "convulsions"), lethargic: yes(f, "lethargic"), convulsingNow: yes(f, "convulsing_now") },
    cough: { present: yes(f, "cough"), days: num(f.get("cough_days")), rr: num(f.get("rr")), indrawing: yes(f, "indrawing"), stridor: yes(f, "stridor"), spo2: num(f.get("spo2")) },
    diarrhea: { present: yes(f, "diarrhea"), days: num(f.get("diarrhea_days")), blood: yes(f, "blood"), restless: yes(f, "restless"), sunkenEyes: yes(f, "sunken_eyes"),
      drinking: (["normal", "avide", "difficile"].includes(String(f.get("drinking"))) ? f.get("drinking") : "normal") as "normal" | "avide" | "difficile",
      skinPinch: (["normal", "lent", "tres_lent"].includes(String(f.get("skin_pinch"))) ? f.get("skin_pinch") : "normal") as "normal" | "lent" | "tres_lent" },
    fever: { present: yes(f, "fever"), days: num(f.get("fever_days")), stiffNeck: yes(f, "stiff_neck"), tdr: (["positif", "negatif"].includes(String(f.get("tdr"))) ? f.get("tdr") : "non_fait") as "positif" | "negatif" | "non_fait" },
    nutrition: { oedema: yes(f, "oedema"), muacMm: num(f.get("muac")), appetite: (["reussi", "echoue"].includes(String(f.get("appetite"))) ? f.get("appetite") : "non_fait") as "reussi" | "echoue" | "non_fait" },
    anemia: { pallor: (["legere", "severe"].includes(String(f.get("pallor"))) ? f.get("pallor") : "aucune") as "aucune" | "legere" | "severe" },
  };
  const cls = classify(input);
  const sev = worst(cls);
  const followDays = cls.some((c) => c.color === "jaune") ? Math.min(...cls.filter((c) => c.color === "jaune").map((c) => Number(c.treatments.join(" ").match(/Revoir dans (\d+) jours/)?.[1] ?? 99))) : null;
  const { data, error } = await supabase.from("imci_assessments").insert({
    patient_id: patientId, visit_id: (f.get("visit_id") as string) || null, age_months: ageMonths, weight_kg: input.weightKg, temp: input.temp,
    findings: input, classifications: cls, severity: sev, referred: sev === "rouge",
    follow_up: followDays && followDays < 99 ? new Date(Date.now() + followDays * 86_400_000).toISOString().slice(0, 10) : null,
  }).select("id").single();
  if (error) back(error.message);
  redirect(`/patients/${patientId}/pcime?resultat=${data!.id}`);
}
