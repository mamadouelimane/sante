import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { PROGRAM, STATUS } from "@/lib/programs";

export const metadata = { title: "Registre du programme" };
type D = { actifs: number; perdus: number; nouveaux_90j: number; ta_controlee: number; ta_mesuree: number; glycemie_controlee: number; glycemie_mesuree: number; cv_supprimee: number; cv_mesuree: number;
  cohortes: { trimestre: string; inscrits: number; gueris: number; termines: number; echecs: number; deces: number; perdus: number; transferes: number; en_cours: number; succes: number | null }[] };
const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)} %` : "—");

export default async function Page({ params }: { params: Promise<{ programme: string }> }) {
  const { programme } = await params;
  if (!PROGRAM[programme]) notFound();
  await requireRole(["admin", "medecin", "infirmier", "direction"]);
  const supabase = await createClient();
  const [{ data: dash }, { data: reg }] = await Promise.all([
    supabase.rpc("program_dashboard", { p_program: programme }),
    supabase.from("program_enrollments").select("id, registration_number, enrolled_at, category, status, patient:patients(id, first_name, last_name, file_number, phone), visits:program_visits(visit_date, next_visit)").eq("program", programme).order("enrolled_at", { ascending: false }).limit(300),
  ]);
  const d = dash as D;
  type R = { id: string; registration_number: string; enrolled_at: string; category: string | null; status: string; patient: { id: string; first_name: string; last_name: string; file_number: string; phone: string | null } | null; visits: { visit_date: string; next_visit: string | null }[] };
  const today = new Date().toISOString().slice(0, 10);
  const rows = ((reg ?? []) as unknown as R[]).map((r) => {
    const last = [...r.visits].sort((a, b) => b.visit_date.localeCompare(a.visit_date))[0];
    const ref = last?.visit_date ?? r.enrolled_at;
    const lost = r.status === "actif" && (ref < new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10) || (last?.next_visit && last.next_visit < new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10)));
    return { ...r, last, lost };
  });
  return (
    <>
      <PageHeader title={`Programme ${PROGRAM[programme].label}`} subtitle="Registre, indicateurs de contrôle et cohortes trimestrielles" actions={<Link className="text-sm text-primary" href="/programmes">Tous les programmes</Link>} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4" data-programme-tableau={programme}>
        <Stat label="File active" value={<span data-actifs={d.actifs}>{d.actifs}</span>} />
        <Stat label="Perdus de vue" value={<span data-perdus={d.perdus}>{d.perdus}</span>} hint="sans visite depuis 90 jours ou RDV dépassé de 30 jours" />
        {programme === "hta" && <Stat label="Tension contrôlée" value={<span data-controle={d.ta_controlee}>{pct(d.ta_controlee, d.ta_mesuree)}</span>} hint={`< 140/90 · ${d.ta_controlee} sur ${d.ta_mesuree}`} />}
        {programme === "diabete" && <Stat label="Glycémie contrôlée" value={<span data-controle={d.glycemie_controlee}>{pct(d.glycemie_controlee, d.glycemie_mesuree)}</span>} hint={`HbA1c < 7 % ou glycémie < 1,26 g/l · ${d.glycemie_controlee} sur ${d.glycemie_mesuree}`} />}
        {programme === "vih" && <Stat label="Charge virale supprimée" value={<span data-controle={d.cv_supprimee}>{pct(d.cv_supprimee, d.cv_mesuree)}</span>} hint={`< 1000 copies/ml · ${d.cv_supprimee} sur ${d.cv_mesuree}`} />}
        <Stat label="Nouveaux (90 jours)" value={d.nouveaux_90j} />
      </div>
      <Card title="Cohortes trimestrielles" className="mb-4">
        <Table head={["Trimestre", "Inscrits", ...(programme === "tb" ? ["Guéris", "Trait. terminé", "Échecs"] : []), "Décès", "Perdus de vue", "Transférés", "En cours", ...(programme === "tb" ? ["Succès thérapeutique"] : [])]} empty="Aucune inscription.">
          {d.cohortes.map((c) => (
            <tr key={c.trimestre} data-cohorte={c.trimestre}>
              <Td className="font-semibold">{c.trimestre}</Td><Td>{c.inscrits}</Td>
              {programme === "tb" && <><Td>{c.gueris}</Td><Td>{c.termines}</Td><Td>{c.echecs}</Td></>}
              <Td>{c.deces}</Td><Td>{c.perdus}</Td><Td>{c.transferes}</Td><Td>{c.en_cours}</Td>
              {programme === "tb" && <Td className={c.succes !== null && c.succes < 90 ? "font-semibold text-warn" : "font-semibold text-ok"} data-succes={c.succes ?? ""}>{c.succes !== null ? `${String(c.succes).replace(".", ",")} %` : "—"}</Td>}
            </tr>
          ))}
        </Table>
        {programme === "tb" && <p className="mt-2 text-xs text-muted">Succès thérapeutique = guéris + traitements terminés, sur les inscrits non transférés (cible OMS : 90 %).</p>}
      </Card>
      <Card title="Registre">
        <Table head={["N°", "Patient", "Inscription", "Dernière visite", "Statut"]} empty="Aucun patient inscrit.">
          {rows.map((r) => (
            <tr key={r.id} data-registre={r.registration_number}>
              <Td className="font-mono text-sm">{r.registration_number}</Td>
              <Td><Link className="font-semibold text-primary" href={`/patients/${r.patient?.id}/programmes`}>{fullName(r.patient)}</Link><div className="text-xs text-muted">{r.patient?.file_number}{r.patient?.phone ? ` · ${r.patient.phone}` : ""}</div></Td>
              <Td className="text-sm">{dateFr(r.enrolled_at)}<div className="text-xs text-muted">{r.category}</div></Td>
              <Td className="text-sm">{r.last ? dateFr(r.last.visit_date) : "—"}{r.last?.next_visit && <div className={`text-xs ${r.last.next_visit < today ? "text-danger" : "text-muted"}`}>RDV {dateFr(r.last.next_visit)}</div>}</Td>
              <Td><Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>{r.lost && <div className="mt-1"><Badge tone="danger">À relancer</Badge></div>}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
