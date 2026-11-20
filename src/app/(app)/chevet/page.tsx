import Link from "next/link";
import { Badge, LinkButton, Notice } from "@/components/ui";
import { WristbandScanner } from "@/components/wristband-scanner";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fullName, minutesSince } from "@/lib/format";
import { NEWS_LABEL, news2 } from "@/lib/news2";
import { dayStart, slotAt, slotHours, slotState } from "@/lib/bedside";
import { openByWristband } from "./actions";

export const metadata = { title: "Chevet" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const sp = await searchParams;
  const ward = sp.unite ?? "";
  const supabase = await createClient();
  const { data: wards } = await supabase.from("wards").select("id, name").eq("active", true).order("name");
  let q = supabase.from("admissions").select("id, ward_id, bed:beds(number), patient:patients(id, first_name, last_name, file_number, allergies)").eq("status", "en_cours");
  if (ward) q = q.eq("ward_id", ward);
  const { data: adms } = await q;
  type A = { id: string; bed: { number: string } | null; patient: { id: string; first_name: string; last_name: string; file_number: string; allergies: string[] } | null };
  const list = ((adms ?? []) as unknown as A[]).filter((a) => a.patient);
  const ids = list.map((a) => a.id);
  const since = dayStart().toISOString();
  const none = Promise.resolve({ data: [] as never[] });
  const [{ data: vit }, { data: items }, { data: admins }, { data: tasks }, { data: logs }] = await Promise.all([
    ids.length ? supabase.from("vitals").select("admission_id, taken_at, sys, hr, rr, spo2, o2, temp, consciousness").in("admission_id", ids).order("taken_at", { ascending: false }) : none,
    ids.length ? supabase.from("prescription_items").select("id, frequency, prescription:prescriptions!inner(admission_id, status)").in("prescription.admission_id", ids).neq("prescription.status", "annulee") : none,
    ids.length ? supabase.from("med_admins").select("prescription_item_id, slot_at, status").in("admission_id", ids).gte("slot_at", since) : none,
    ids.length ? supabase.from("care_tasks").select("id, admission_id, times").in("admission_id", ids).eq("active", true) : none,
    ids.length ? supabase.from("care_task_logs").select("task_id, slot_at, status").in("admission_id", ids).gte("slot_at", since) : none,
  ]);
  const now = new Date();
  const rows = list.map((a) => {
    const v = (vit ?? []).find((x) => x.admission_id === a.id);
    const s = v ? news2(v) : null;
    let due = 0, late = 0;
    for (const it of (items ?? []) as unknown as { id: string; frequency: string; prescription: { admission_id: string } }[]) {
      if (it.prescription.admission_id !== a.id) continue;
      for (const h of slotHours(it.frequency)) {
        const slot = slotAt(h);
        const done = (admins ?? []).find((m) => m.prescription_item_id === it.id && new Date(m.slot_at!).getTime() === slot.getTime());
        const st = slotState(slot, done, now);
        if (st === "a_faire") due++; else if (st === "en_retard") late++;
      }
    }
    for (const t of (tasks ?? []).filter((t) => t.admission_id === a.id)) {
      for (const hm of t.times as string[]) {
        const [h, m] = hm.split(":").map(Number);
        const slot = slotAt(h, m);
        const done = (logs ?? []).find((l) => l.task_id === t.id && new Date(l.slot_at).getTime() === slot.getTime());
        const st = slotState(slot, done, now);
        if (st === "a_faire") due++; else if (st === "en_retard") late++;
      }
    }
    return { a, v, s, due, late };
  }).sort((x, y) => (y.late - x.late) || ((y.s?.score ?? -1) - (x.s?.score ?? -1)));

  return (
    <div className="mx-auto max-w-xl" data-chevet>
      <div className="mb-4 flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold">Chevet</h1>
        <LinkButton variant="secondary" href={`/chevet/releve${ward ? `?unite=${ward}` : ""}`}>Relève</LinkButton>
      </div>
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <form action={openByWristband} className="mb-4 rounded-xl border border-line bg-surface p-3">
        <p className="mb-2 text-sm font-semibold">Scanner un bracelet pour ouvrir le patient</p>
        <WristbandScanner />
      </form>
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1 text-sm">
        <Link href="/chevet?unite=" className={`shrink-0 rounded-full border px-3 py-1 ${!ward ? "border-ink font-semibold" : "border-line"}`}>Toutes</Link>
        {(wards ?? []).map((w) => <Link key={w.id} href={`/chevet?unite=${w.id}`} className={`shrink-0 rounded-full border px-3 py-1 ${ward === w.id ? "border-ink font-semibold" : "border-line"}`}>{w.name}</Link>)}
      </div>
      {rows.length === 0 && <p className="text-sm text-muted">Aucun patient hospitalisé dans cette unité.</p>}
      <ul className="flex flex-col gap-2">
        {rows.map(({ a, v, s, due, late }) => (
          <li key={a.id}>
            <Link href={`/chevet/${a.id}`} data-patient={a.patient!.file_number} className={`flex items-center gap-3 rounded-xl border p-3 ${late ? "border-danger" : "border-line"} bg-surface`}>
              <span className="w-12 shrink-0 text-center text-lg font-bold">{a.bed?.number ?? "—"}</span>
              <span className="min-w-0 flex-1">
                <b className="block truncate">{fullName(a.patient)}</b>
                {(a.patient!.allergies ?? []).length > 0 && <span className="block text-xs font-semibold text-danger">Allergie : {a.patient!.allergies.join(", ")}</span>}
                <span className="text-xs text-muted">{v ? `Constantes il y a ${Math.round(minutesSince(v.taken_at) / 60)} h` : "Pas de constantes"}</span>
              </span>
              <span className="flex flex-col items-end gap-1">
                {s ? <Badge tone={NEWS_LABEL[s.risk].tone}>NEWS2 {s.score}</Badge> : <Badge>—</Badge>}
                {late > 0 && <span className="text-xs font-semibold text-danger" data-retard={late}>{late} en retard</span>}
                {due > 0 && <span className="text-xs font-semibold text-primary" data-a-faire={due}>{due} à faire</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
