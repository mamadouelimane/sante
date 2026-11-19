import Link from "next/link";
import { Button, Input, LinkButton, PageHeader, Table, Td } from "@/components/ui";
import { nameKey } from "@/lib/name-key";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, dateFr, fullName } from "@/lib/format";
import { FRONT } from "@/lib/types";

export const metadata = { title: "Patients" };
const PER_PAGE = 25;

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const staff = await getStaff();
  const supabase = await createClient();
  const q = (sp.q ?? "").trim();
  const page = Math.max(1, parseInt(sp.page ?? "1", 10) || 1);

  let query = supabase.from("patients")
    .select("id, file_number, first_name, last_name, sex, birth_date, phone, created_at", { count: "exact" })
    .order("created_at", { ascending: false })
    .range((page - 1) * PER_PAGE, page * PER_PAGE - 1);
  if (q) {
    const safe = q.replace(/[%,()]/g, " ");
    const key = nameKey(safe);
    query = query.or(`last_name.ilike.%${safe}%,first_name.ilike.%${safe}%,phone.ilike.%${safe}%,file_number.ilike.%${safe}%,legacy_number.ilike.%${safe}%${key.length > 1 ? `,last_key.eq.${key},first_key.eq.${key}` : ""}`);
  }
  const [{ data, count }, { data: scope }] = await Promise.all([query, supabase.rpc("staff_scope_wards")]);
  const pages = Math.max(1, Math.ceil((count ?? 0) / PER_PAGE));

  return (
    <>
      {Array.isArray(scope) && <p className="mb-3 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn" data-scope-notice>Accès limité : vous voyez les patients de vos unités, des urgences et vos patients du jour. Pour un autre dossier, ouvrez-le et demandez un accès d&apos;urgence justifié.</p>}
      <PageHeader title="Patients" subtitle={`${count ?? 0} patient(s)`}
        actions={<>
          {can(staff, ["admin", "accueil", "direction"]) && <LinkButton variant="secondary" href="/patients/doublons">Doublons</LinkButton>}
          {can(staff, FRONT) && <LinkButton href="/patients/nouveau">+ Nouveau patient</LinkButton>}
        </>} />
      <form className="mb-4 flex gap-2">
        <Input name="q" defaultValue={q} placeholder="Nom (même mal orthographié), prénom, téléphone, n° de dossier ou ancien n°" autoFocus />
        <Button type="submit" variant="secondary">Rechercher</Button>
      </form>
      <Table head={["N° dossier", "Patient", "Âge", "Téléphone", "Créé le"]}
        empty={q ? <>Aucun patient pour « {q} ». {can(staff, FRONT) && <Link className="font-semibold text-primary" href="/patients/nouveau">L&apos;enregistrer</Link>}</> : "Aucun patient enregistré."}>
        {(data ?? []).map((p) => (
          <tr key={p.id} className="hover:bg-bg/60">
            <Td className="whitespace-nowrap font-mono text-xs">{p.file_number}</Td>
            <Td><Link href={`/patients/${p.id}`} className="font-semibold text-primary">{fullName(p)}</Link> <span className="text-muted">{p.sex ?? ""}</span></Td>
            <Td>{age(p.birth_date) ?? "—"}</Td>
            <Td>{p.phone ?? "—"}</Td>
            <Td className="text-muted">{dateFr(p.created_at)}</Td>
          </tr>
        ))}
      </Table>
      {pages > 1 && (
        <div className="mt-4 flex items-center justify-end gap-3 text-sm">
          {page > 1 && <Link className="text-primary" href={`?q=${encodeURIComponent(q)}&page=${page - 1}`}>← Précédent</Link>}
          <span className="text-muted">Page {page} / {pages}</span>
          {page < pages && <Link className="text-primary" href={`?q=${encodeURIComponent(q)}&page=${page + 1}`}>Suivant →</Link>}
        </div>
      )}
    </>
  );
}
