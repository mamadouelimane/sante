import Link from "next/link";
import { Card, Field, Input, PageHeader, Stat, Table, Td, Button } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ER_ORIENT, TRIAGE } from "@/lib/labels";

export const metadata = { title: "Statistiques des urgences" };

type S = { total: number; jours: number; attente_mediane: number | null; sejour_median: number | null; partis_sans_soins: number; hospitalises: number; deces: number; sous_tri: number;
  par_tri: { triage: number; n: number; attente_med: number | null; attente_p90: number | null; sejour_med: number | null; hospit: number }[];
  par_orientation: Record<string, number>; par_heure: number[]; par_jour: { jour: string; n: number }[]; motifs: { motif: string; n: number }[] };
const dur = (m: number | null) => (m === null ? "—" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`);
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");

function Bars({ values, labels, testid }: { values: number[]; labels: string[]; testid: string }) {
  const max = Math.max(1, ...values);
  return (
    <div className="flex h-40 items-end gap-0.5" data-bars={testid}>
      {values.map((v, i) => (
        <div key={i} className="flex h-full min-w-0 flex-1 flex-col items-center" title={`${labels[i]} : ${v}`}>
          <div className="flex w-full flex-1 items-end"><div className="w-full rounded-t bg-primary/80" style={{ height: `${(v / max) * 100}%`, minHeight: v ? 2 : 0 }} /></div>
          <span className="mt-1 h-3 text-[10px] leading-3 text-muted">{i % (values.length > 24 ? 3 : 2) === 0 ? labels[i] : ""}</span>
        </div>
      ))}
    </div>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "direction", "medecin", "infirmier"]);
  const sp = await searchParams;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Dakar" });
  const to = /^\d{4}-\d{2}-\d{2}$/.test(sp.au ?? "") ? sp.au : today;
  const from = /^\d{4}-\d{2}-\d{2}$/.test(sp.du ?? "") ? sp.du : new Date(new Date(to).getTime() - 29 * 86_400_000).toISOString().slice(0, 10);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("er_stats", { p_from: from, p_to: to });
  const s = data as S | null;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Statistiques des urgences" subtitle={`Du ${new Date(from).toLocaleDateString("fr-FR")} au ${new Date(to).toLocaleDateString("fr-FR")}`}
        actions={<Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/urgences">Retour aux urgences</Link>} />
      <form className="flex flex-wrap items-end gap-2">
        <Field label="Du"><Input type="date" name="du" defaultValue={from} /></Field>
        <Field label="Au"><Input type="date" name="au" defaultValue={to} /></Field>
        <Button variant="secondary">Afficher</Button>
      </form>
      {error && <p className="text-danger">{error.message}</p>}
      {s && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4" data-stats>
            <Stat label="Passages" value={<span data-total={s.total}>{s.total}</span>} hint={`${(s.total / s.jours).toFixed(1)} par jour`} />
            <Stat label="Attente médiane" value={dur(s.attente_mediane)} hint="Arrivée → prise en charge" />
            <Stat label="Séjour médian" value={dur(s.sejour_median)} hint="Arrivée → sortie" />
            <Stat label="Hospitalisés" value={pct(s.hospitalises, s.total)} hint={`${s.hospitalises} patients`} />
            <Stat label="Partis sans soins" value={pct(s.partis_sans_soins, s.total)} hint={`${s.partis_sans_soins} patients`} />
            <Stat label="Décès" value={s.deces} />
            <Stat label="Sous-tri détecté" value={<span data-soustri-total={s.sous_tri}>{s.sous_tri}</span>} hint="Constantes plus graves que le tri" />
          </div>
          <Card title="Délais par niveau de tri">
            <Table head={["Niveau", "Passages", "Objectif", "Attente médiane", "90 % vus en", "Séjour médian", "Hospitalisés"]}>
              {s.par_tri.map((t) => {
                const late = t.attente_p90 !== null && t.attente_p90 > TRIAGE[t.triage].delay;
                return (
                  <tr key={t.triage} data-tri={t.triage}>
                    <Td className="font-semibold">{TRIAGE[t.triage].label}</Td><Td>{t.n}</Td><Td>{TRIAGE[t.triage].delay ? `≤ ${TRIAGE[t.triage].delay} min` : "Immédiat"}</Td>
                    <Td>{dur(t.attente_med)}</Td><Td className={late ? "font-semibold text-danger" : "text-ok"}>{dur(t.attente_p90)}</Td><Td>{dur(t.sejour_med)}</Td><Td>{pct(t.hospit, t.n)}</Td>
                  </tr>
                );
              })}
            </Table>
          </Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Passages par jour"><Bars testid="jour" values={s.par_jour.map((d) => d.n)} labels={s.par_jour.map((d) => d.jour.slice(8, 10))} /></Card>
            <Card title="Arrivées selon l'heure"><Bars testid="heure" values={s.par_heure} labels={s.par_heure.map((_, h) => `${h}h`)} /></Card>
            <Card title="Orientation">
              <Table head={["Orientation", "Patients", "Part"]}>
                {Object.entries(s.par_orientation).sort((a, b) => b[1] - a[1]).map(([k, n]) => (
                  <tr key={k}><Td>{k === "en_cours" ? "Encore aux urgences" : ER_ORIENT[k] ?? k}</Td><Td>{n}</Td><Td>{pct(n, s.total)}</Td></tr>
                ))}
              </Table>
            </Card>
            <Card title="Motifs les plus fréquents">
              <Table head={["Motif", "Passages"]}>
                {s.motifs.map((m) => <tr key={m.motif}><Td>{m.motif}</Td><Td>{m.n}</Td></tr>)}
              </Table>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
