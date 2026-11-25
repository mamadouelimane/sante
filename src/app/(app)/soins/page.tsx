import Link from "next/link";
import { Badge, LinkButton, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { days, fullName, minutesSince, timeFr } from "@/lib/format";
import { NEWS_LABEL, news2 } from "@/lib/news2";
import { SaveOfflinePatients } from "@/components/offline-status";

export const metadata = { title: "Soins infirmiers" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const sp = await searchParams;
  const supabase = await createClient();
  let q = supabase.from("admissions").select("id, admitted_at, ward_id, ward:wards(name), bed:beds(number), patient:patients(id, first_name, last_name, file_number, allergies)").eq("status", "en_cours");
  if (sp.unite) q = q.eq("ward_id", sp.unite);
  const [{ data: adms }, { data: wards }] = await Promise.all([q, supabase.from("wards").select("id, name").eq("active", true).order("name")]);
  type A = { id: string; admitted_at: string; ward: { name: string } | null; bed: { number: string } | null; patient: { id: string; first_name: string; last_name: string; file_number: string; allergies: string[] } | null };
  const list = ((adms ?? []) as unknown as A[]).filter((a) => a.patient);
  const ids = list.map((a) => a.id);
  const [{ data: vit }, { data: adm }] = await Promise.all([
    ids.length ? supabase.from("vitals").select("admission_id, taken_at, sys, hr, rr, spo2, o2, temp, consciousness").in("admission_id", ids).order("taken_at", { ascending: false }) : Promise.resolve({ data: [] }),
    ids.length ? supabase.from("med_admins").select("admission_id, at").in("admission_id", ids).gte("at", new Date(Date.now() - 86_400_000).toISOString()) : Promise.resolve({ data: [] }),
  ]);
  const lastV = new Map<string, NonNullable<typeof vit>[number]>();
  for (const v of vit ?? []) if (!lastV.has(v.admission_id!)) lastV.set(v.admission_id!, v);
  const rows = list.map((a) => {
    const v = lastV.get(a.id);
    const s = v ? news2(v) : null;
    return { a, v, s, adm24: (adm ?? []).filter((x) => x.admission_id === a.id).length };
  }).sort((x, y) => (y.s?.score ?? -1) - (x.s?.score ?? -1));
  const atRisk = rows.filter((r) => r.s && (r.s.risk === "moyen" || r.s.risk === "eleve")).length;
  const stale = rows.filter((r) => !r.v || minutesSince(r.v.taken_at) > 12 * 60).length;

  const offlineList = rows.map(({ a }) => ({ admissionId: a.id, patientId: a.patient!.id, name: fullName(a.patient), file: a.patient!.file_number, bed: a.bed?.number ?? "—", ward: a.ward?.name ?? "", allergies: a.patient!.allergies ?? [] }));
  return (
    <>
      <SaveOfflinePatients list={offlineList} />
      <PageHeader title="Soins infirmiers" subtitle="Patients hospitalisés, classés par score de détérioration (NEWS2)" actions={<><LinkButton href="/soins/alertes">Alertes</LinkButton><LinkButton variant="secondary" href="/soins/securite">Sécurité des soins</LinkButton><LinkButton variant="secondary" href="/soins/a-risque">Patients à risque</LinkButton><LinkButton variant="secondary" href="/chevet">Chevet (mobile)</LinkButton><LinkButton variant="secondary" href="/hors-ligne">Saisie hors ligne</LinkButton><LinkButton variant="secondary" href="/secours">Fiche de secours</LinkButton></>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Patients hospitalisés" value={rows.length} />
        <Stat label="À risque (NEWS2 ≥ 5 ou un paramètre à 3)" value={atRisk} />
        <Stat label="Constantes de plus de 12 h ou absentes" value={stale} />
      </div>
      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        <Link href="/soins" className={`rounded-full border px-3 py-1 ${!sp.unite ? "border-ink font-semibold" : "border-line"}`}>Toutes unités</Link>
        {(wards ?? []).map((w) => <Link key={w.id} href={`/soins?unite=${w.id}`} className={`rounded-full border px-3 py-1 ${sp.unite === w.id ? "border-ink font-semibold" : "border-line"}`}>{w.name}</Link>)}
      </div>
      <Table head={["Lit", "Patient", "NEWS2", "Dernières constantes", "Administrations 24 h", ""]} empty="Aucun patient hospitalisé.">
        {rows.map(({ a, v, s, adm24 }) => (
          <tr key={a.id} data-soin={a.patient!.file_number} className={s?.risk === "eleve" ? "bg-danger-soft/50" : ""}>
            <Td>{a.ward?.name}<div className="font-semibold">{a.bed?.number ?? "—"}</div></Td>
            <Td><b>{fullName(a.patient)}</b> <span className="text-xs text-muted">J{days(a.admitted_at)}</span>{(a.patient!.allergies ?? []).length > 0 && <div className="text-xs font-semibold text-danger">Allergie : {a.patient!.allergies.join(", ")}</div>}</Td>
            <Td>{s ? <Badge tone={NEWS_LABEL[s.risk].tone}>{s.score} · {NEWS_LABEL[s.risk].label}</Badge> : <Badge>Pas de constantes</Badge>}</Td>
            <Td className="text-xs">{v ? `${timeFr(v.taken_at)} · TA ${v.sys ?? "—"} · FC ${v.hr ?? "—"} · SpO₂ ${v.spo2 ?? "—"} · T° ${v.temp ?? "—"}` : "—"}</Td>
            <Td className="tabular-nums">{adm24}</Td>
            <Td><Link className="font-semibold text-primary" href={`/admissions/${a.id}/soins`}>Ouvrir</Link></Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
