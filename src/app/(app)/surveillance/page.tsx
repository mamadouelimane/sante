import Link from "next/link";
import { Badge, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, dateFr, dateTimeFr, fullName } from "@/lib/format";
import { CLASSIFICATION, IDSR_EDIT, IDSR_VIEW, OUTCOME, isLate, isoWeek, type WeekRow } from "@/lib/idsr";
import { SurveillanceNav } from "./nav";

export const metadata = { title: "Surveillance épidémiologique" };

type C = { id: string; number: number; onset_date: string; detected_at: string; classification: string; outcome: string; district_status: string; notified_at: string | null;
  disease: { code: string; name: string; immediate: boolean } | null; patient: { id: string; first_name: string; last_name: string; file_number: string; sex: string | null; birth_date: string | null; address: string | null } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(IDSR_VIEW);
  const sp = await searchParams;
  const supabase = await createClient();
  const w = isoWeek();
  let q = supabase.from("idsr_cases")
    .select("id, number, onset_date, detected_at, classification, outcome, district_status, notified_at, disease:idsr_diseases(code, name, immediate), patient:patients(id, first_name, last_name, file_number, sex, birth_date, address)")
    .order("detected_at", { ascending: false }).limit(300);
  if (sp.maladie) q = q.eq("disease_code", sp.maladie);
  if (sp.filtre === "a_transmettre") q = q.eq("district_status", "a_transmettre").neq("classification", "ecarte");
  const [{ data }, { data: week }, { data: diseases }, { count: pending }] = await Promise.all([
    q,
    supabase.rpc("idsr_week", { p_year: w.year, p_week: w.week }),
    supabase.from("idsr_diseases").select("code, name").order("sort"),
    supabase.from("idsr_cases").select("id", { count: "exact", head: true }).eq("district_status", "a_transmettre").neq("classification", "ecarte"),
  ]);
  const cases = (data ?? []) as unknown as C[];
  const rows = (week ?? []) as WeekRow[];
  const late = cases.filter((c) => isLate({ ...c, immediate: c.disease?.immediate }));
  const alerts = rows.filter((r) => r.alerte);
  const weekTotal = rows.reduce((s, r) => s + Number(r.cas), 0);

  return (
    <>
      <PageHeader title="Surveillance épidémiologique" subtitle="Maladies à déclaration obligatoire — surveillance intégrée de la maladie et riposte (SIMR)" />
      <SurveillanceNav current="/surveillance" edit={can(staff, IDSR_EDIT)} />
      {late.length > 0 && <Notice tone="danger"><b>{late.length} notification(s) immédiate(s) en retard</b> : cas détectés depuis plus de 24 heures et non transmis au district sanitaire.</Notice>}
      {alerts.map((a) => (
        <Notice key={a.disease_code} tone={a.immediate ? "danger" : "warn"}>
          <span data-alert={a.disease_code}><b>{a.name}</b> : {a.cas} cas cette semaine{a.deces > 0 ? `, dont ${a.deces} décès` : ""}. {a.immediate ? "Maladie à notification immédiate : chaque cas déclenche l'investigation." : "Seuil d'alerte atteint : prévenir le district et préparer la riposte."}</span>
        </Notice>
      ))}
      <div className="my-6 grid gap-4 sm:grid-cols-4">
        <Stat label={`Cas de la semaine ${w.week}`} value={weekTotal} />
        <Stat label="À transmettre au district" value={pending ?? 0} />
        <Stat label="Notifications en retard" value={late.length} hint="immédiates, plus de 24 h" />
        <Stat label="Alertes de la semaine" value={alerts.length} />
      </div>
      <form className="mb-4 flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm">Maladie
          <Select name="maladie" defaultValue={sp.maladie ?? ""}><option value="">Toutes</option>{(diseases ?? []).map((d) => <option key={d.code} value={d.code}>{d.name}</option>)}</Select>
        </label>
        <label className="flex flex-col gap-1 text-sm">Affichage
          <Select name="filtre" defaultValue={sp.filtre ?? ""}><option value="">Tous les cas</option><option value="a_transmettre">À transmettre</option></Select>
        </label>
        <button className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold">Filtrer</button>
      </form>
      <Table head={["N°", "Détecté", "Maladie", "Patient", "Sexe · âge", "Adresse", "Classification", "Issue", "District"]} empty="Aucun cas.">
        {cases.map((c) => {
          const lt = isLate({ ...c, immediate: c.disease?.immediate });
          return (
            <tr key={c.id} data-case={c.number} className={lt ? "bg-danger-soft" : ""}>
              <Td><Link prefetch={false} className="font-semibold text-primary" href={`/surveillance/${c.id}`}>{c.number}</Link></Td>
              <Td>{dateTimeFr(c.detected_at)}<div className="text-xs text-muted">début : {dateFr(c.onset_date)}</div></Td>
              <Td>{c.disease?.name}{c.disease?.immediate && <div><Badge tone="danger">Immédiate</Badge></div>}</Td>
              <Td>{c.patient && <Link prefetch={false} className="text-primary" href={`/patients/${c.patient.id}`}>{fullName(c.patient)}</Link>}<div className="text-xs text-muted">{c.patient?.file_number}</div></Td>
              <Td>{c.patient?.sex ?? "—"} · {c.patient?.birth_date ? `${age(c.patient.birth_date)} ans` : "—"}</Td>
              <Td>{c.patient?.address ?? "—"}</Td>
              <Td><Badge tone={CLASSIFICATION[c.classification]?.tone}>{CLASSIFICATION[c.classification]?.label}</Badge></Td>
              <Td>{OUTCOME[c.outcome]}</Td>
              <Td>{c.district_status === "transmis" ? <span className="text-ok">Transmis le {dateFr(c.notified_at)}</span> : c.classification === "ecarte" ? "—" : <span className={lt ? "font-semibold text-danger" : "text-warn"}>{lt ? "En retard" : "À transmettre"}</span>}</Td>
            </tr>
          );
        })}
      </Table>
    </>
  );
}
