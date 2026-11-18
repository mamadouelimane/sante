import { Badge, Card, Input, LinkButton, Notice, PageHeader, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { IDSR_EDIT, IDSR_TRANSMIT, isoWeek, previousWeek, weekLabel, weekStart, type WeekRow } from "@/lib/idsr";
import { SurveillanceNav } from "../nav";
import { submitWeek } from "../actions";

export const metadata = { title: "Rapport hebdomadaire de surveillance" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "medecin", "infirmier", "qualite"]);
  const sp = await searchParams;
  const pw = previousWeek();
  const year = Number(sp.annee) || pw.year, week = Math.min(53, Math.max(1, Number(sp.semaine) || pw.week));
  const supabase = await createClient();
  const [{ data }, { data: saved }, { data: history }] = await Promise.all([
    supabase.rpc("idsr_week", { p_year: year, p_week: week }),
    supabase.from("idsr_weekly_reports").select("total_cases, data, comment, submitted_at, author:profiles(full_name)").eq("year", year).eq("week", week).maybeSingle(),
    supabase.from("idsr_weekly_reports").select("year, week, total_cases, submitted_at").order("year", { ascending: false }).order("week", { ascending: false }).limit(12),
  ]);
  // une semaine transmise s'affiche telle qu'elle a été envoyée
  const rows = ((saved?.data as WeekRow[] | undefined) ?? (data as WeekRow[] | null) ?? []);
  const total = rows.reduce((s, r) => s + Number(r.cas), 0);
  const ended = weekStart(year, week).getTime() + 7 * 86_400_000 <= Date.now();
  const current = isoWeek();
  const author = saved?.author as { full_name: string } | null | undefined;
  const nav = (dy: number) => { const d = weekStart(year, week); d.setUTCDate(d.getUTCDate() + dy * 7); const w = isoWeek(d); return `/surveillance/semaine?annee=${w.year}&semaine=${w.week}`; };

  return (
    <>
      <PageHeader title="Rapport hebdomadaire de surveillance" subtitle={weekLabel(year, week)}
        actions={<LinkButton prefetch={false} variant="secondary" href={`/surveillance/semaine/export?annee=${year}&semaine=${week}`}>Export CSV pour le district</LinkButton>} />
      <SurveillanceNav current="/surveillance/semaine" edit={can(staff, IDSR_EDIT)} />
      {sp.ok && <Notice tone="ok">Rapport de la semaine transmis et archivé.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
        <a className="text-primary" href={nav(-1)}>← Semaine précédente</a>
        {(year < current.year || (year === current.year && week < current.week)) && <a className="text-primary" href={nav(1)}>Semaine suivante →</a>}
        <form className="flex items-center gap-2"><Input type="number" name="annee" defaultValue={year} className="w-24" /><Input type="number" name="semaine" min={1} max={53} defaultValue={week} className="w-20" /><button className="rounded-lg border border-line bg-white px-3 py-2 font-semibold">Afficher</button></form>
        {saved ? <Badge tone="ok">Transmis le {dateTimeFr(saved.submitted_at)}{author ? ` par ${author.full_name}` : ""}</Badge> : <Badge tone="warn">Non transmis</Badge>}
      </div>

      <Table head={["Maladie", "0-11 mois", "1-4 ans", "5-14 ans", "15 ans et +", "Total cas", "Décès", "Confirmés", ""]}>
        {rows.map((r) => (
          <tr key={r.disease_code} data-week={r.disease_code} className={Number(r.cas) > 0 ? "font-semibold" : "text-muted"}>
            <Td>{r.name}{r.immediate && <span className="ml-2 text-xs text-danger">immédiate</span>}</Td>
            <Td className="tabular-nums">{r.cas_0_11m}</Td><Td className="tabular-nums">{r.cas_1_4}</Td><Td className="tabular-nums">{r.cas_5_14}</Td><Td className="tabular-nums">{r.cas_15_plus}</Td>
            <Td className="tabular-nums">{r.cas}</Td><Td className="tabular-nums">{r.deces}</Td><Td className="tabular-nums">{r.confirmes}</Td>
            <Td>{r.alerte && <Badge tone="danger">Alerte</Badge>}</Td>
          </tr>
        ))}
      </Table>
      <p className="mt-3 text-sm text-muted">{total === 0 ? "Aucun cas de maladie à déclaration obligatoire cette semaine : le rapport « zéro cas » doit quand même être transmis." : `${total} cas au total.`} Les cas écartés ne sont pas comptés.</p>
      {saved?.comment && <p className="mt-2 text-sm">Commentaire : {saved.comment}</p>}

      {!saved && can(staff, IDSR_TRANSMIT) && (
        <Card title="Transmettre le rapport de la semaine" className="mt-6 max-w-2xl">
          {ended ? (
            <form action={submitWeek} className="flex flex-col gap-3">
              <input type="hidden" name="year" value={year} /><input type="hidden" name="week" value={week} />
              <Textarea name="comment" rows={2} placeholder="Commentaire pour le district (facultatif)" />
              <Submit>{total === 0 ? "Transmettre le rapport « zéro cas »" : "Transmettre et archiver"}</Submit>
            </form>
          ) : <p className="text-sm text-muted">La semaine n&apos;est pas terminée : le rapport se transmet à partir du lundi suivant.</p>}
        </Card>
      )}

      <h2 className="mb-3 mt-8 text-lg font-semibold">Rapports transmis</h2>
      <Table head={["Semaine", "Cas", "Transmis le"]} empty="Aucun rapport transmis.">
        {(history ?? []).map((h) => (
          <tr key={`${h.year}-${h.week}`}>
            <Td><a className="text-primary" href={`/surveillance/semaine?annee=${h.year}&semaine=${h.week}`}>S{String(h.week).padStart(2, "0")} {h.year}</a></Td>
            <Td className="tabular-nums">{h.total_cases}</Td><Td>{dateTimeFr(h.submitted_at)}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
