import Link from "next/link";
import { Badge, Card, Input, LinkButton, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { ARCHIVISTS, ARCHIVE_VIEW, MEDIUM, UNIT_STATUS } from "@/lib/archives";
import { ArchivesNav } from "./nav";

export const metadata = { title: "Archives" };
type U = { id: string; number: string; title: string; status: string; medium: string; box: string | null; retention_until: string | null; final_action: string | null; legal_hold: boolean; date_from: string | null; date_to: string | null;
  series: { code: string; title: string } | null; location: { code: string } | null; department: { name: string } | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const archivist = can(staff, ARCHIVISTS);
  const sp = await searchParams;
  const supabase = await createClient();
  let q = supabase.from("archive_units").select("id, number, title, status, medium, box, retention_until, final_action, legal_hold, date_from, date_to, series:archive_series(code, title), location:archive_locations(code), department:departments(name)")
    .order("created_at", { ascending: false }).limit(200);
  const term = (sp.q ?? "").replace(/[%,()]/g, "").trim();
  if (term) q = q.or(`title.ilike.%${term}%,number.ilike.%${term}%,box.ilike.%${term}%`);
  if (sp.serie) q = q.eq("series_id", sp.serie);
  if (sp.statut && UNIT_STATUS[sp.statut]) q = q.eq("status", sp.statut); else q = q.neq("status", "elimine");
  const today = new Date().toISOString().slice(0, 10);
  const [{ data }, { data: series }, stats] = await Promise.all([
    q,
    supabase.from("archive_series").select("id, code, title").eq("active", true).order("code"),
    can(staff, ARCHIVE_VIEW) ? Promise.all([
      supabase.from("archive_units").select("id", { count: "exact", head: true }).eq("status", "archive"),
      supabase.from("archive_units").select("id", { count: "exact", head: true }).eq("status", "en_pret"),
      supabase.from("archive_units").select("id", { count: "exact", head: true }).in("status", ["archive", "en_service"]).lt("retention_until", today).eq("legal_hold", false).neq("final_action", "conservation"),
      supabase.from("archive_transfers").select("id", { count: "exact", head: true }).eq("status", "propose"),
      supabase.from("archive_loans").select("id", { count: "exact", head: true }).eq("status", "demande"),
      archivist ? supabase.rpc("archive_pending_documents") : Promise.resolve({ data: [] }),
    ]) : Promise.resolve(null),
  ]);
  const rows = (data ?? []) as unknown as U[];
  return (
    <>
      <PageHeader title="Archives" subtitle="Dossiers et documents conservés : où ils sont, jusqu'à quand, qui les a consultés" actions={<LinkButton href="/archives/unites/nouvelle">+ Enregistrer une unité</LinkButton>} />
      <ArchivesNav current="/archives" archivist={archivist} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {stats && (
        <div className="mb-6 grid gap-3 sm:grid-cols-3 xl:grid-cols-6" data-archive-stats>
          {([["Unités conservées", stats[0].count, "/archives?statut=archive"], ["En prêt", stats[1].count, "/archives/prets"], ["Durée échue", stats[2].count, "/archives/eliminations"],
            ["Versements à traiter", stats[3].count, "/archives/versements"], ["Demandes de dossiers", stats[4].count, "/archives/prets"], ["Documents signés à archiver", ((stats[5] as { data: unknown[] | null }).data ?? []).length, "/archives/electronique"]] as [string, number | null, string][]).map(([l, v, h]) => (
            <Link key={l} href={h} className="rounded-[var(--radius-card)] border border-line bg-surface p-4 hover:border-primary/40"><div className="font-[family-name:var(--font-display)] text-2xl font-bold tabular-nums">{v ?? 0}</div><div className="text-sm text-muted">{l}</div></Link>))}
        </div>)}
      <form className="mb-4 flex flex-wrap gap-2">
        <Input name="q" defaultValue={sp.q ?? ""} placeholder="Intitulé, cote (ARC-…), boîte, n° de dossier" className="w-80" />
        <Select name="serie" defaultValue={sp.serie ?? ""} className="w-auto" aria-label="Série"><option value="">Toutes les séries</option>{(series ?? []).map((s) => <option key={s.id} value={s.id}>{s.code} · {s.title}</option>)}</Select>
        <Select name="statut" defaultValue={sp.statut ?? ""} className="w-auto" aria-label="Statut"><option value="">Tous (hors éliminées)</option>{Object.entries(UNIT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select>
        <button className="h-10 rounded-[10px] border border-line-strong bg-surface px-3 text-sm font-semibold">Rechercher</button>
      </form>
      <Card>
        <Table head={["Cote", "Intitulé", "Série", "Dates", "Localisation", "Conservation", "État"]} empty="Aucune unité.">
          {rows.map((u) => (
            <tr key={u.id} data-unit={u.number}>
              <Td><Link className="font-semibold text-primary" href={`/archives/unites/${u.id}`}>{u.number}</Link></Td>
              <Td className="text-sm">{u.title}<div className="text-xs text-muted">{MEDIUM[u.medium]}{u.department ? ` · ${u.department.name}` : ""}</div></Td>
              <Td className="text-sm">{u.series?.code}</Td>
              <Td className="whitespace-nowrap text-sm">{u.date_from ? new Date(u.date_from).getFullYear() : "—"}{u.date_to ? `–${new Date(u.date_to).getFullYear()}` : ""}</Td>
              <Td className="text-sm">{u.location?.code ?? "—"}{u.box ? ` · ${u.box}` : ""}</Td>
              <Td className="text-sm">{u.legal_hold ? <Badge tone="danger">Gelée</Badge> : u.final_action === "conservation" ? "Définitive" : u.retention_until ? <span className={u.retention_until < today ? "font-semibold text-warn" : ""}>{dateFr(u.retention_until)}</span> : "—"}</Td>
              <Td><Badge tone={UNIT_STATUS[u.status].tone}>{UNIT_STATUS[u.status].label}</Badge></Td>
            </tr>))}
        </Table>
      </Card>
    </>
  );
}
