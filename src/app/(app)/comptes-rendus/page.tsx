import Link from "next/link";
import { Badge, Field, LinkButton, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { REPORT_KIND } from "@/lib/clinical-reports";

export const metadata = { title: "Comptes rendus" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "imagerie"]);
  const sp = await searchParams;
  const supabase = await createClient();
  let q = supabase.from("clinical_reports").select("id, number, title, kind, status, created_at, signed_at, signer_name, author:profiles!clinical_reports_author_id_fkey(full_name), patient:patients(id, first_name, last_name, file_number)")
    .order("created_at", { ascending: false }).limit(100);
  if (sp.statut === "brouillon" || sp.statut === "signe") q = q.eq("status", sp.statut);
  if (sp.type && REPORT_KIND[sp.type]) q = q.eq("kind", sp.type);
  if (sp.moi === "1") q = q.eq("author_id", staff.id);
  if (sp.patient) q = q.eq("patient_id", sp.patient);
  const { data } = await q;
  type R = { id: string; number: number; title: string; kind: string; status: string; created_at: string; signed_at: string | null; signer_name: string | null; author: { full_name: string } | null; patient: { id: string; first_name: string; last_name: string; file_number: string } | null };
  return (
    <>
      <PageHeader title="Comptes rendus" subtitle="Rédaction à partir de modèles par spécialité, signature électronique"
        actions={sp.patient && can(staff, ["admin", "medecin", "imagerie"]) ? <LinkButton href={`/comptes-rendus/nouveau?patient=${sp.patient}`}>+ Nouveau compte rendu</LinkButton> : undefined} />
      <form className="mb-4 flex flex-wrap items-end gap-2">
        <Field label="Statut"><Select name="statut" defaultValue={sp.statut ?? ""}><option value="">Tous</option><option value="brouillon">Brouillons</option><option value="signe">Signés</option></Select></Field>
        <Field label="Type"><Select name="type" defaultValue={sp.type ?? ""}><option value="">Tous</option>{Object.entries(REPORT_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
        {sp.patient && <input type="hidden" name="patient" value={sp.patient} />}
        <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="moi" value="1" defaultChecked={sp.moi === "1"} /> Mes comptes rendus</label>
        <Submit variant="secondary">Filtrer</Submit>
      </form>
      <Table head={["N°", "Patient", "Compte rendu", "Auteur", "Statut"]} empty="Aucun compte rendu. Rédigez-en un depuis le dossier d'un patient, une consultation ou un séjour.">
        {((data ?? []) as unknown as R[]).map((r) => (
          <tr key={r.id} data-cr={r.number}>
            <Td><Link className="font-semibold text-primary" href={`/comptes-rendus/${r.id}`}>{r.number}</Link></Td>
            <Td>{fullName(r.patient)}<div className="text-xs text-muted">{r.patient?.file_number}</div></Td>
            <Td>{r.title}<div className="text-xs text-muted">{REPORT_KIND[r.kind]} · {dateTimeFr(r.created_at)}</div></Td>
            <Td className="text-sm">{r.author?.full_name ?? "—"}</Td>
            <Td>{r.status === "signe" ? <Badge tone="ok">Signé{r.signed_at ? ` le ${dateTimeFr(r.signed_at)}` : ""}</Badge> : <Badge tone="warn">Brouillon</Badge>}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
