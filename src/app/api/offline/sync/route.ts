import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { news2 } from "@/lib/news2";
import type { QueuedVitals } from "@/lib/offline";

// Réception des constantes saisies hors ligne. Chaque saisie porte un identifiant unique :
// renvoyer deux fois la même file ne crée pas de doublon.
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "non connecté" }, { status: 401 });
  const { data: me } = await supabase.from("profiles").select("id, clinic_id, role").eq("id", user.id).maybeSingle();
  if (!me || !["admin", "medecin", "infirmier"].includes(me.role)) return NextResponse.json({ error: "accès refusé" }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { vitals?: QueuedVitals[] };
  const accepted: string[] = [];
  for (const v of (body.vitals ?? []).slice(0, 200)) {
    const marker = `[hors ligne ${v.uid}]`;
    const { data: dup } = await supabase.from("vitals").select("id").eq("admission_id", v.admissionId).like("notes", `%${v.uid}%`).maybeSingle();
    if (dup) { accepted.push(v.uid); continue; }
    const row = { sys: v.sys ?? null, dia: v.dia ?? null, hr: v.hr ?? null, rr: v.rr ?? null, spo2: v.spo2 ?? null, temp: v.temp ?? null, consciousness: v.consciousness ?? "A" };
    const { error } = await supabase.from("vitals").insert({
      ...row, news2: news2(row).score, clinic_id: me.clinic_id, patient_id: v.patientId, admission_id: v.admissionId,
      taken_at: v.takenAt, taken_by: me.id, notes: `${v.notes ? v.notes + " " : ""}${marker}`,
    });
    if (!error) accepted.push(v.uid);
  }
  return NextResponse.json({ accepted });
}
