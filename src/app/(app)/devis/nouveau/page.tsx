import Link from "next/link";
import { Card, Field, Input, Notice, PageHeader, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fullName } from "@/lib/format";
import { createQuote } from "../actions";

export const metadata = { title: "Nouveau devis" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "caisse", "accueil", "medecin"]);
  const sp = await searchParams;
  if (!sp.patient) return <Notice tone="warn">Ouvrez le devis depuis le dossier du patient.</Notice>;
  const supabase = await createClient();
  const { data: p } = await supabase.from("patients").select("id, first_name, last_name, file_number").eq("id", sp.patient).maybeSingle();
  if (!p) return <Notice tone="danger">Patient introuvable.</Notice>;
  return (
    <>
      <PageHeader title="Nouveau devis" subtitle={`${fullName(p)} · ${p.file_number}`} actions={<Link className="text-sm text-primary" href={`/patients/${p.id}`}>Dossier patient</Link>} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Card className="max-w-2xl">
        <form action={createQuote} className="grid gap-3 sm:grid-cols-3">
          <input type="hidden" name="patient_id" value={p.id} />
          <Field label="Objet" className="sm:col-span-2"><Input name="title" required placeholder="Cholécystectomie programmée" /></Field>
          <Field label="Valable jusqu'au"><Input type="date" name="valid_until" defaultValue={new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10)} /></Field>
          <Field label="Observations" className="sm:col-span-3"><Textarea name="notes" className="min-h-16" placeholder="Estimation hors complications ; séjour de 3 jours prévu." /></Field>
          <div><Submit>Créer le devis</Submit></div>
        </form>
      </Card>
    </>
  );
}
