// Note structurée et codage (CIM-10, actes du catalogue) à partir de la transcription, sans rien conserver.
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { aiCall, parseJson, pseudonymize } from "@/lib/ai-gateway";
import { CODING_SYSTEM, SCRIBE_SYSTEM_NOTE, type ActSugg, type CodeSugg, type ScribeNote } from "@/lib/scribe";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Connexion requise" }, { status: 401 });
  const { data: me } = await supabase.from("profiles").select("role, active").eq("id", user.id).maybeSingle();
  if (!me?.active || !["admin", "medecin"].includes(me.role)) return NextResponse.json({ error: "Réservé aux médecins" }, { status: 403 });
  const b = await req.json().catch(() => null) as { transcript?: string; patientId?: string } | null;
  const transcript = String(b?.transcript ?? "").slice(0, 60_000);
  if (transcript.trim().length < 40) return NextResponse.json({ error: "Transcription trop courte pour rédiger une note" }, { status: 400 });
  const { data: p } = b?.patientId ? await supabase.from("patients").select("first_name, last_name, sex, birth_date").eq("id", b.patientId).maybeSingle() : { data: null };
  const age = p?.birth_date ? Math.floor((Date.now() - new Date(p.birth_date).getTime()) / 31557600000) : null;
  const ctx = p ? `Patient : ${p.sex === "F" ? "femme" : p.sex === "M" ? "homme" : "personne"}${age !== null ? ` de ${age} ans` : ""}.` : "";
  const clean = pseudonymize(transcript, p ? [p.first_name, p.last_name] : []);
  const n = await aiCall(supabase, "scribe", { system: SCRIBE_SYSTEM_NOTE, prompt: `${ctx}\nTranscription :\n${clean}`, json: true });
  if (!n.ok) return NextResponse.json({ error: n.error }, { status: 422 });
  const note = parseJson<ScribeNote>(n.text);
  if (!note) return NextResponse.json({ error: "Réponse du service illisible" }, { status: 422 });
  note.points_a_verifier = Array.isArray(note.points_a_verifier) ? note.points_a_verifier.slice(0, 8).map(String) : [];
  // codage : les codes inconnus du référentiel et les actes hors catalogue sont écartés
  const { data: acts } = await supabase.from("billable_acts").select("id, code, label").eq("active", true).order("code").limit(80);
  const c = await aiCall(supabase, "codage", {
    system: CODING_SYSTEM, json: true,
    prompt: `Note :\n${JSON.stringify({ ...note, points_a_verifier: undefined })}\n\nCatalogue des actes (id | code | libellé) :\n${(acts ?? []).map((a) => `${a.id} | ${a.code} | ${a.label}`).join("\n")}`,
  });
  const codes: CodeSugg[] = [];
  let acted: ActSugg[] = [];
  if (c.ok) {
    const j = parseJson<{ diagnostics?: { code: string; justification?: string }[]; actes?: { id: string; justification?: string }[] }>(c.text);
    const wanted = (j?.diagnostics ?? []).map((d) => ({ code: String(d.code ?? "").toUpperCase().trim(), ev: String(d.justification ?? "") })).filter((d) => /^[A-Z]\d{2}(\.\d{1,2})?$/.test(d.code)).slice(0, 6);
    if (wanted.length) {
      const { data: icd } = await supabase.from("icd10").select("code, label").in("code", wanted.flatMap((w) => [w.code, w.code.split(".")[0]]));
      for (const w of wanted) {
        const hit = icd?.find((i) => i.code === w.code) ?? icd?.find((i) => i.code === w.code.split(".")[0]);
        if (hit && !codes.some((x) => x.code === hit.code)) codes.push({ code: hit.code, label: hit.label, evidence: `Scribe IA : ${w.ev}`.slice(0, 280) });
      }
    }
    acted = (j?.actes ?? []).map((x) => ({ a: acts?.find((k) => k.id === x.id), ev: String(x.justification ?? "") })).filter((x) => x.a).slice(0, 6)
      .map((x) => ({ id: x.a!.id, code: x.a!.code, label: x.a!.label, evidence: x.ev }));
  }
  return NextResponse.json({ note, codes, acts: acted, codingError: c.ok ? null : c.error });
}
