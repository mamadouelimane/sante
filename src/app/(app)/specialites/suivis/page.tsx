import Link from "next/link";
import { Badge, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { LEVEL, SPECIALTIES, formByKey } from "@/lib/specialty-forms";

export const metadata = { title: "Suivis des examens spécialisés" };
export const dynamic = "force-dynamic";

type Due = { patient_id: string; file_number: string; first_name: string; last_name: string; specialty: string; form: string; exam_id: string; last_at: string; last_level: string; due_on: string; days_late: number; note: string | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const sp = await searchParams;
  const horizon = [0, 7, 30].includes(Number(sp.horizon)) ? Number(sp.horizon) : 7;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("specialty_due", { p_horizon: horizon });
  const rows = ((data ?? []) as Due[]).filter((r) => !sp.specialite || r.specialty === sp.specialite);
  const late = rows.filter((r) => r.days_late > 0);
  const write = can(staff, ["admin", "medecin", "infirmier"]);
  return (
    <>
      <PageHeader title="Suivis des examens spécialisés" subtitle="Patients dont le prochain examen de suivi est dû ou dépassé. Intervalle raccourci de moitié après un résultat « attention », au quart après un résultat « urgent »."
        actions={<Link className="text-sm font-semibold text-primary" href="/specialites">← Spécialités</Link>} />
      {error && <p className="text-danger">{error.message}</p>}
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Suivis en retard" value={late.length} />
        <Stat label={horizon ? `Dus dans les ${horizon} jours` : "Dus aujourd'hui"} value={rows.length - late.length} />
        <Stat label="Patients concernés" value={new Set(rows.map((r) => r.patient_id)).size} />
      </div>
      <form className="mb-4 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm font-medium">Spécialité
          <Select name="specialite" defaultValue={sp.specialite ?? ""}><option value="">Toutes</option>{Object.entries(SPECIALTIES).map(([c, s]) => <option key={c} value={c}>{s.label}</option>)}</Select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">Horizon
          <Select name="horizon" defaultValue={String(horizon)}><option value="0">En retard ou dus aujourd&apos;hui</option><option value="7">7 jours</option><option value="30">30 jours</option></Select>
        </label>
        <button className="rounded-[10px] bg-primary px-4 py-2 text-sm font-semibold text-white">Filtrer</button>
      </form>
      <Table head={["Échéance", "Patient", "Examen", "Dernier résultat", ""]} empty="Aucun suivi dû sur cette période.">
        {rows.map((r) => {
          const f = formByKey(r.form);
          return (
            <tr key={`${r.patient_id}-${r.form}`} data-suivi={r.form}>
              <Td>{r.days_late > 0 ? <Badge tone="danger">Retard de {r.days_late} j</Badge> : <Badge tone="warn">{dateFr(r.due_on)}</Badge>}</Td>
              <Td><Link className="text-primary" href={`/patients/${r.patient_id}`}>{r.last_name} {r.first_name}</Link><div className="text-xs text-muted">{r.file_number}</div></Td>
              <Td>{f?.def.label ?? r.form}<div className="text-xs text-muted">{f?.specialty.label}{r.note ? ` · ${r.note}` : ""}</div></Td>
              <Td><Link href={`/specialites/${r.specialty}/${r.exam_id}`}><Badge tone={LEVEL[r.last_level]?.tone}>{LEVEL[r.last_level]?.label}</Badge></Link> <span className="text-xs text-muted">{dateFr(r.last_at)}</span></Td>
              <Td>{write && f && <Link className="text-sm font-semibold text-primary" href={`/specialites/${f.code}?form=${r.form}&patient=${r.patient_id}`}>Faire l&apos;examen</Link>}</Td>
            </tr>
          );
        })}
      </Table>
    </>
  );
}
