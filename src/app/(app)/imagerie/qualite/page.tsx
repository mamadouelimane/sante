import Link from "next/link";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName, todayISO } from "@/lib/format";
import { REJECT_REASON, pct } from "@/lib/imaging-more";
import { saveImagingSettings } from "../more-actions";

export const metadata = { title: "Qualité des clichés" };
export const dynamic = "force-dynamic";
type Row = { name: string; images: number; rejected: number };
type Stats = { exams: number; images: number; rejected: number; by_device: Row[]; by_tech: Row[]; by_reason: { reason: string; exams: number }[] };

/** Radiographie : taux de rejet des clichés (analyse des rejets), par appareil, par manipulateur et par motif. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "imagerie", "direction", "qualite"]);
  const sp = await searchParams;
  const to = sp.au ?? todayISO();
  const from = sp.du ?? new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
  const supabase = await createClient();
  const [{ data }, { data: settings }, { data: recent }] = await Promise.all([
    supabase.rpc("xray_reject_stats", { p_from: from, p_to: to }),
    supabase.from("imaging_settings").select("reject_target_pct").maybeSingle(),
    supabase.from("xray_acquisitions").select("order_id, images_count, rejected_count, reject_reasons, recorded_at, order:imaging_orders(number, exam_name, patient:patients(first_name, last_name))").gt("rejected_count", 0).gte("recorded_at", from).order("recorded_at", { ascending: false }).limit(30),
  ]);
  const s = (data ?? { exams: 0, images: 0, rejected: 0, by_device: [], by_tech: [], by_reason: [] }) as Stats;
  const target = settings?.reject_target_pct != null ? Number(settings.reject_target_pct) : null;
  const rate = pct(s.rejected, s.images);
  const tone = (r: number | null) => (r == null || target == null ? "neutral" : r > target ? "danger" : "ok");
  const line = (r: Row) => { const v = pct(r.rejected, r.images); return <tr key={r.name} data-ligne={r.name}><Td>{r.name}</Td><Td>{r.images}</Td><Td>{r.rejected}</Td><Td><Badge tone={tone(v)}>{v == null ? "—" : `${String(v).replace(".", ",")} %`}</Badge></Td></tr>; };
  return (
    <>
      <PageHeader title="Qualité des clichés de radiographie" subtitle="Analyse des rejets : chaque cliché refait irradie le patient une seconde fois"
        actions={<><LinkButton variant="secondary" href="/imagerie/doses">Doses</LinkButton><LinkButton variant="secondary" href="/imagerie">Examens</LinkButton></>} />
      {sp.ok && <Notice tone="ok">Objectif enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <form className="mb-4 flex flex-wrap items-end gap-2 text-sm">
        <Field label="Du"><Input type="date" name="du" defaultValue={from} /></Field>
        <Field label="Au"><Input type="date" name="au" defaultValue={to} /></Field>
        <button className="rounded-lg border border-line bg-surface px-3 py-2 font-semibold">Afficher</button>
      </form>
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-rejets={rate ?? ""}>
        <Stat label="Examens renseignés" value={s.exams} />
        <Stat label="Clichés réalisés" value={s.images} />
        <Stat label="Clichés rejetés" value={s.rejected} />
        <Stat label="Taux de rejet" value={rate == null ? "—" : `${String(rate).replace(".", ",")} %`} hint={target == null ? "Aucun objectif fixé par l'établissement" : `Objectif de l'établissement : ${String(target).replace(".", ",")} % au plus`} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Par appareil"><Table head={["Appareil", "Clichés", "Rejetés", "Taux"]} empty="Aucun relevé sur la période.">{s.by_device.map(line)}</Table></Card>
        <Card title="Par manipulateur"><Table head={["Manipulateur", "Clichés", "Rejetés", "Taux"]} empty="Aucun relevé sur la période.">{s.by_tech.map(line)}</Table></Card>
        <Card title="Motifs de rejet">
          <Table head={["Motif", "Examens concernés"]} empty="Aucun rejet sur la période.">
            {s.by_reason.map((r) => <tr key={r.reason} data-motif={r.reason}><Td>{REJECT_REASON[r.reason] ?? r.reason}</Td><Td>{r.exams}</Td></tr>)}
          </Table>
          <p className="mt-2 text-xs text-muted">Le motif le plus fréquent oriente la formation (positionnement, consignes au patient) ou la maintenance (appareil).</p>
        </Card>
        <Card title="Derniers rejets">
          <ul className="flex flex-col gap-2 text-sm">
            {(recent ?? []).length === 0 && <li className="text-muted">Aucun rejet sur la période.</li>}
            {(recent ?? []).map((r) => { const o = r.order as unknown as { number: string; exam_name: string; patient: { first_name: string; last_name: string } } | null; return (
              <li key={r.order_id} className="border-b border-line pb-2 last:border-0"><Link className="font-semibold text-primary" href={`/imagerie/${r.order_id}`}>{o?.number}</Link> · {o?.exam_name} · {fullName(o?.patient)}
                <span className="block text-xs text-muted">{r.rejected_count}/{r.images_count} rejeté(s) · {(r.reject_reasons as string[]).map((x) => REJECT_REASON[x]).join(", ")} · {dateTimeFr(r.recorded_at)}</span></li>
            ); })}
          </ul>
        </Card>
      </div>
      {can(staff, ["admin"]) && (
        <Card title="Objectif de l'établissement" className="mt-6">
          <form action={saveImagingSettings.bind(null, "/imagerie/qualite")} className="flex flex-wrap items-end gap-2">
            <Field label="Taux de rejet à ne pas dépasser (%)" hint="Laissez vide pour ne fixer aucun objectif."><Input name="reject_target_pct" inputMode="decimal" className="w-28" defaultValue={target ?? ""} /></Field>
            <Submit variant="secondary">Enregistrer</Submit>
          </form>
        </Card>
      )}
    </>
  );
}
