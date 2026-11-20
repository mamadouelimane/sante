import Link from "next/link";
import { Badge, Notice } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, timeFr } from "@/lib/format";
import { SHIFTS, currentShift } from "@/lib/bedside";
import { handOver, receiveHandover } from "../actions";

export const metadata = { title: "Relève d'équipe" };
const inp = "w-full rounded-lg border border-line px-3 py-3 text-base";
type S = { admission_id: string; patient: string; file: string; bed: string | null; news2: number | null; vitals_at: string | null; meds_given: number; meds_not_given: number; care_done: number; care_not_done: number; notes: { target: string; data: string | null; actions: string | null; results: string | null }[] };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const me = await requireRole(["admin", "medecin", "infirmier"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: wards } = await supabase.from("wards").select("id, name").eq("active", true).order("name");
  const ward = sp.unite || wards?.[0]?.id || "";
  const { data: hs } = ward
    ? await supabase.from("shift_handovers").select("id, shift, summary, notes, handed_at, received_at, handed_by, by:profiles!shift_handovers_handed_by_fkey(full_name), to:profiles!shift_handovers_received_by_fkey(full_name)").eq("ward_id", ward).order("handed_at", { ascending: false }).limit(10)
    : { data: [] };
  type H = { id: string; shift: string; summary: S[]; notes: string | null; handed_at: string; received_at: string | null; handed_by: string; by: { full_name: string } | null; to: { full_name: string } | null };

  return (
    <div className="mx-auto max-w-xl" data-releve>
      <Link href={`/chevet?unite=${ward}`} className="text-sm text-primary">← Chevet</Link>
      <h1 className="mb-3 mt-2 text-xl font-bold">Relève d&apos;équipe</h1>
      {sp.ok === "transmise" && <Notice tone="ok">Relève transmise : l&apos;équipe suivante doit la prendre.</Notice>}
      {sp.ok === "prise" && <Notice tone="ok">Relève prise.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1 text-sm">
        {(wards ?? []).map((w) => <Link key={w.id} href={`/chevet/releve?unite=${w.id}`} className={`shrink-0 rounded-full border px-3 py-1 ${ward === w.id ? "border-ink font-semibold" : "border-line"}`}>{w.name}</Link>)}
      </div>
      {ward && (
        <form action={handOver} className="mb-6 flex flex-col gap-2 rounded-xl border border-line bg-surface p-3" data-transmettre>
          <input type="hidden" name="ward_id" value={ward} />
          <p className="text-sm font-semibold">Transmettre la relève de cette unité</p>
          <select name="shift" defaultValue={currentShift()} className={inp} aria-label="Poste">{Object.entries(SHIFTS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select>
          <textarea name="notes" rows={3} className={inp} placeholder="Points d'attention pour l'équipe suivante" aria-label="Points d'attention" />
          <Submit>Transmettre la relève</Submit>
          <p className="text-xs text-muted">La synthèse (NEWS2, médicaments et soins faits ou non, transmissions du poste) est figée au moment de l&apos;envoi.</p>
        </form>
      )}
      <ul className="flex flex-col gap-3">
        {((hs ?? []) as unknown as H[]).map((h) => (
          <li key={h.id} className="rounded-xl border border-line bg-surface p-3" data-releve-id={h.id}>
            <div className="flex items-center justify-between gap-2">
              <b>{SHIFTS[h.shift]?.label ?? h.shift}</b>
              {h.received_at ? <Badge tone="ok">Prise par {h.to?.full_name ?? "—"} à {timeFr(h.received_at)}</Badge> : <Badge tone="warn">En attente</Badge>}
            </div>
            <p className="text-xs text-muted">Transmise le {dateTimeFr(h.handed_at)} par {h.by?.full_name ?? "—"}</p>
            {h.notes && <p className="mt-2 whitespace-pre-line text-sm">{h.notes}</p>}
            <ul className="mt-2 divide-y divide-line text-sm">
              {h.summary.map((s) => (
                <li key={s.admission_id} className="py-2" data-releve-patient={s.file}>
                  <div className="flex justify-between gap-2"><span><b>{s.bed ?? "—"}</b> · {s.patient}</span>{s.news2 !== null && <Badge tone={s.news2 >= 7 ? "danger" : s.news2 >= 5 ? "warn" : "neutral"}>NEWS2 {s.news2}</Badge>}</div>
                  <div className="text-xs text-muted">Médicaments : {s.meds_given} donnés{s.meds_not_given ? `, ${s.meds_not_given} non donnés` : ""} · Soins : {s.care_done} faits{s.care_not_done ? `, ${s.care_not_done} non faits` : ""}</div>
                  {s.notes.map((n, i) => <div key={i} className="text-xs"><b>{n.target}</b> : {[n.data, n.actions, n.results].filter(Boolean).join(" / ")}</div>)}
                </li>
              ))}
            </ul>
            {!h.received_at && h.handed_by !== me.id && (
              <form action={receiveHandover.bind(null, h.id, ward)} className="mt-2"><Submit className="w-full">Prendre la relève</Submit></form>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
