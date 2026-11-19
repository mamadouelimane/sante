import Link from "next/link";
import { Card, Field, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fullName } from "@/lib/format";
import { WARD_ROLES } from "@/lib/types";
import { createBedRequest } from "../../admissions/actions";

export const metadata = { title: "Demande de lit" };
const ORIGIN: Record<string, string> = { urgences: "Urgences", consultation: "Consultation", bloc: "Bloc opératoire", transfert: "Transfert interne", reference: "Référence entrante", autre: "Autre" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(WARD_ROLES);
  const sp = await searchParams;
  const supabase = await createClient();
  if (!sp.patient) return <Notice tone="warn">Ouvrez la demande depuis les urgences, une consultation ou le dossier du patient.</Notice>;
  const [{ data: p }, { data: wards }] = await Promise.all([
    supabase.from("patients").select("id, first_name, last_name, file_number").eq("id", sp.patient).maybeSingle(),
    supabase.from("wards").select("id, name, kind").eq("active", true).order("name"),
  ]);
  if (!p) return <Notice tone="danger">Patient introuvable.</Notice>;
  return (
    <>
      <PageHeader title="Demande de lit" subtitle={`${fullName(p)} · ${p.file_number}`} actions={<Link className="text-sm text-primary" href="/lits">Tableau des lits</Link>} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Card className="max-w-2xl">
        <form action={createBedRequest} className="grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="patient_id" value={p.id} />
          <Field label="Unité souhaitée"><Select name="ward_id" defaultValue=""><option value="">Indifférente</option>{(wards ?? []).filter((w) => w.kind !== "urgences").map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select></Field>
          <Field label="Provenance"><Select name="origin" defaultValue={sp.origine && ORIGIN[sp.origine] ? sp.origine : "urgences"}>{Object.entries(ORIGIN).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
          <Field label="Priorité"><Select name="priority" defaultValue="normale"><option value="normale">Normale</option><option value="urgente">Urgente</option></Select></Field>
          <Field label="Motif d'hospitalisation" className="sm:col-span-2"><Textarea name="reason" required minLength={3} defaultValue={sp.motif ?? ""} className="min-h-16" /></Field>
          <div><Submit>Envoyer la demande</Submit></div>
        </form>
      </Card>
    </>
  );
}
