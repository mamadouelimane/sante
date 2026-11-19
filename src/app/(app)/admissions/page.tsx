import Link from "next/link";
import { Badge, LinkButton, Notice, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, days, fullName } from "@/lib/format";
import { ADM_SOURCE, ADM_STATUS } from "@/lib/labels";
import { WARD_ROLES } from "@/lib/types";

export const metadata = { title: "Hospitalisations" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole([...WARD_ROLES, "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const vue = sp.vue === "sorties" ? "sorties" : "en_cours";
  let q = supabase.from("admissions")
    .select("id, number, admitted_at, discharged_at, status, source, diagnosis, reason, patient:patients(id, first_name, last_name, file_number, allergies), ward:wards(id, name), bed:beds(number), doctor:profiles!admissions_doctor_id_fkey(full_name)")
    .order("admitted_at", { ascending: false }).limit(200);
  q = vue === "en_cours" ? q.eq("status", "en_cours") : q.neq("status", "en_cours");
  if (sp.unite) q = q.eq("ward_id", sp.unite);
  const [{ data }, { data: wards }, { count: free }, { count: total }, { count: out7 }] = await Promise.all([
    q,
    supabase.from("wards").select("id, name").eq("active", true).order("name"),
    supabase.from("beds").select("id", { count: "exact", head: true }).eq("status", "libre"),
    supabase.from("beds").select("id", { count: "exact", head: true }),
    supabase.from("admissions").select("id", { count: "exact", head: true }).neq("status", "en_cours").gte("discharged_at", new Date(Date.now() - 7 * 86_400_000).toISOString()),
  ]);
  type A = { id: string; number: number; admitted_at: string; discharged_at: string | null; status: string; source: string; diagnosis: string | null; reason: string | null;
    patient: { id: string; first_name: string; last_name: string; file_number: string; allergies: string[] } | null; ward: { id: string; name: string } | null; bed: { number: string } | null; doctor: { full_name: string } | null };
  const rows = (data ?? []) as unknown as A[];
  const current = vue === "en_cours" ? rows.length : null;
  const dms = rows.length ? (rows.reduce((s, r) => s + days(r.admitted_at, r.discharged_at), 0) / rows.length).toFixed(1) : "—";

  return (
    <>
      <PageHeader title="Hospitalisations" subtitle="Séjours en cours, entrées et sorties"
        actions={<><LinkButton variant="secondary" href="/admissions/pre-admissions">Pré-admissions</LinkButton><LinkButton variant="secondary" href="/lits">Tableau des lits</LinkButton><LinkButton href="/admissions/nouvelle">+ Admission</LinkButton></>} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Patients hospitalisés" value={current ?? "—"} hint={vue === "en_cours" ? (sp.unite ? "dans cette unité" : "toutes unités") : "voir l'onglet En cours"} />
        <Stat label="Lits libres" value={`${free ?? 0} / ${total ?? 0}`} hint={total ? `Occupation ${Math.round(100 - ((free ?? 0) * 100) / total)} %` : undefined} />
        <Stat label="Sorties sur 7 jours" value={out7 ?? 0} />
        <Stat label="Durée moyenne (liste)" value={`${dms} j`} />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <Link href={`/admissions${sp.unite ? `?unite=${sp.unite}` : ""}`} className={`rounded-full border px-3 py-1 ${vue === "en_cours" ? "border-primary bg-primary-soft font-semibold text-primary" : "border-line"}`}>En cours</Link>
        <Link href={`/admissions?vue=sorties${sp.unite ? `&unite=${sp.unite}` : ""}`} className={`rounded-full border px-3 py-1 ${vue === "sorties" ? "border-primary bg-primary-soft font-semibold text-primary" : "border-line"}`}>Sorties</Link>
        <span className="mx-2 text-muted">·</span>
        <Link href={`/admissions${vue === "sorties" ? "?vue=sorties" : ""}`} className={`rounded-full border px-3 py-1 ${!sp.unite ? "border-ink font-semibold" : "border-line"}`}>Toutes unités</Link>
        {(wards ?? []).map((w) => (
          <Link key={w.id} href={`/admissions?unite=${w.id}${vue === "sorties" ? "&vue=sorties" : ""}`} className={`rounded-full border px-3 py-1 ${sp.unite === w.id ? "border-ink font-semibold" : "border-line"}`}>{w.name}</Link>
        ))}
      </div>
      <Table head={["N°", "Patient", "Unité / lit", "Entrée", vue === "en_cours" ? "Jours" : "Sortie", "Provenance", "Médecin", "Statut"]} empty={vue === "en_cours" ? "Aucun patient hospitalisé." : "Aucune sortie."}>
        {rows.map((r) => (
          <tr key={r.id}>
            <Td className="tabular-nums"><Link className="font-semibold text-primary" href={`/admissions/${r.id}`}>{r.number}</Link></Td>
            <Td>
              <Link className="font-semibold" href={`/admissions/${r.id}`}>{fullName(r.patient)}</Link>
              <div className="text-xs text-muted">{r.patient?.file_number}{r.diagnosis ? ` · ${r.diagnosis}` : r.reason ? ` · ${r.reason}` : ""}</div>
              {(r.patient?.allergies ?? []).length > 0 && <div className="text-xs font-semibold text-danger">Allergie : {r.patient!.allergies.join(", ")}</div>}
            </Td>
            <Td>{r.ward?.name}<div className="text-xs text-muted">{r.bed ? `Lit ${r.bed.number}` : "Sans lit"}</div></Td>
            <Td className="tabular-nums">{dateFr(r.admitted_at)}</Td>
            <Td className="tabular-nums">{vue === "en_cours" ? `J${days(r.admitted_at)}` : dateFr(r.discharged_at)}</Td>
            <Td>{ADM_SOURCE[r.source] ?? r.source}</Td>
            <Td>{r.doctor?.full_name ?? "—"}</Td>
            <Td><Badge tone={ADM_STATUS[r.status]?.tone}>{ADM_STATUS[r.status]?.label}</Badge></Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
