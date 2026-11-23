// Pré-lecture d'une radiographie thoracique par Gemini. L'image (≤ 4 Mo, réduite par le navigateur) n'est pas conservée.
// Le résultat est enregistré comme proposition ; le radiologue la reprend ou l'écarte, puis rédige et signe le compte rendu.
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { aiCall, parseJson, pseudonymize } from "@/lib/ai-gateway";

export const runtime = "nodejs";
export const maxDuration = 60;
const SYSTEM = `Tu assistes un radiologue d'un hôpital sénégalais (forte prévalence de la tuberculose, du VIH et des pneumopathies).
Tu fais une PRÉ-LECTURE d'une radiographie thoracique, qui sera relue, corrigée et signée par le radiologue. Tu ne poses pas de diagnostic définitif.
Réponds uniquement par un objet JSON, en français, de la forme :
{"qualite":"bonne|moyenne|insuffisante","anomalies":[{"zone":"…","description":"…","importance":"faible|moyenne|elevee"}],
 "suspicion_tb":"faible|moderee|forte|non_evaluable","urgence":true|false,
 "resultats":"description structurée (technique, médiastin, parenchyme, plèvre, cadre osseux)","conclusion":"conclusion prudente en une ou deux phrases",
 "limites":"ce que l'image ne permet pas d'affirmer"}
Si l'image n'est pas une radiographie thoracique ou est illisible, mets "qualite":"insuffisante", "suspicion_tb":"non_evaluable" et explique-le dans "limites".`;
type Out = { qualite?: string; anomalies?: { zone: string; description: string; importance: string }[]; suspicion_tb?: string; urgence?: boolean; resultats?: string; conclusion?: string; limites?: string };
const pick = <T extends string>(v: unknown, ok: readonly T[], d: T) => (ok.includes(v as T) ? (v as T) : d);

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Connexion requise" }, { status: 401 });
  const { data: me } = await supabase.from("profiles").select("role, active").eq("id", user.id).maybeSingle();
  if (!me?.active || !["admin", "medecin", "imagerie"].includes(me.role)) return NextResponse.json({ error: "Réservé au service d'imagerie" }, { status: 403 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("image");
  const orderId = String(form?.get("order") ?? "");
  if (!(file instanceof Blob) || file.size === 0) return NextResponse.json({ error: "Aucune image reçue" }, { status: 400 });
  if (file.size > 4 * 1024 * 1024) return NextResponse.json({ error: "Image trop lourde (4 Mo au plus)" }, { status: 413 });
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return NextResponse.json({ error: "Format d'image non pris en charge : JPEG, PNG ou WebP" }, { status: 415 });
  const { data: o } = await supabase.from("imaging_orders").select("id, status, modality, exam_name, clinical_info, question, patient:patients(first_name, last_name, sex, birth_date)").eq("id", orderId).maybeSingle();
  if (!o) return NextResponse.json({ error: "Examen introuvable" }, { status: 404 });
  if (o.status !== "realisee") return NextResponse.json({ error: "La pré-lecture n'est possible que sur un examen réalisé et non encore validé" }, { status: 409 });
  if (o.modality !== "radiographie") return NextResponse.json({ error: "La pré-lecture concerne les radiographies" }, { status: 409 });
  const p = o.patient as unknown as { first_name: string; last_name: string; sex: string | null; birth_date: string | null };
  const ageY = p.birth_date ? Math.floor((Date.now() - new Date(p.birth_date).getTime()) / 31557600000) : null;
  const ctx = pseudonymize(`Examen : ${o.exam_name}. Patient : ${p.sex === "F" ? "femme" : p.sex === "M" ? "homme" : "sexe non précisé"}${ageY !== null ? `, ${ageY} ans` : ""}. Renseignements cliniques : ${o.clinical_info ?? "—"}.${o.question ? ` Question posée : ${o.question}.` : ""}`, [p.first_name, p.last_name]);
  const r = await aiCall(supabase, "radio", { system: SYSTEM, prompt: ctx, media: { mime: file.type, data: Buffer.from(await file.arrayBuffer()) }, json: true });
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 422 });
  const out = parseJson<Out>(r.text);
  if (!out?.resultats || !out?.conclusion) return NextResponse.json({ error: "Réponse du service illisible : recommencez ou lisez l'examen sans aide" }, { status: 422 });
  const { data: id, error } = await supabase.rpc("save_ai_read", {
    p_order: o.id, p_provider: r.provider, p_model: r.model,
    p_quality: pick(out.qualite, ["bonne", "moyenne", "insuffisante"] as const, "moyenne"),
    p_tb: pick(out.suspicion_tb, ["faible", "moderee", "forte", "non_evaluable"] as const, "non_evaluable"),
    p_urgent: out.urgence === true, p_findings: out.resultats, p_conclusion: out.conclusion,
    p_anomalies: Array.isArray(out.anomalies) ? out.anomalies.slice(0, 12) : [], p_limits: out.limites ?? null,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 422 });
  return NextResponse.json({ id });
}
