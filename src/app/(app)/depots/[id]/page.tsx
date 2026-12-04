import Link from "next/link";
import { notFound } from "next/navigation";
import { Button, Field, Input, Notice } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fcfa, fullName } from "@/lib/format";
import { returnDeposit } from "../actions";

export const metadata = { title: "Reçu de dépôt" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "accueil", "infirmier", "medecin", "direction", "caisse"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: d } = await supabase.from("patient_valuables").select("*, patient:patients(first_name, last_name, file_number), by:profiles!patient_valuables_deposited_by_fkey(full_name), rby:profiles!patient_valuables_returned_by_fkey(full_name)").eq("id", id).maybeSingle();
  if (!d) notFound();
  const { data: c } = await supabase.from("clinics").select("name").eq("id", staff.clinic_id).single();
  const p = d.patient as { first_name: string; last_name: string; file_number: string };
  return (
    <div className="mx-auto max-w-2xl bg-surface p-8 text-sm print:p-0">
      <div className="mb-6 flex justify-between print:hidden"><Link className="text-primary" href="/depots">← Dépôts</Link><PrintButton /></div>
      {sp.ok && <Notice tone="ok">Restitution enregistrée.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="border-b border-ink pb-2 text-base font-bold">{c?.name}</div>
      <h1 className="mt-4 text-lg font-bold" data-recu={d.number}>Reçu de dépôt n° {d.number}</h1>
      <p className="mt-2">{d.kind === "objet_trouve" ? "Objet trouvé appartenant à" : "Valeurs confiées par"} <b>{fullName(p)}</b> (dossier {p.file_number}) le {dateTimeFr(d.deposited_at)}.</p>
      <p className="mt-2"><b>Inventaire :</b> {d.items}</p>
      {d.cash_amount > 0 && <p><b>Espèces :</b> {fcfa(d.cash_amount)}</p>}
      <p>Conservé : {d.location ?? "—"} · reçu par {(d.by as { full_name: string } | null)?.full_name}{d.witness ? ` · témoin : ${d.witness}` : ""}</p>
      <div className="mt-8 grid grid-cols-2 gap-6"><div className="h-20 border border-line p-2 text-xs">Signature du déposant</div><div className="h-20 border border-line p-2 text-xs">Signature de l&apos;agent</div></div>
      {d.returned_at ? (
        <p className="mt-6 font-semibold" data-restitue>Restitué le {dateTimeFr(d.returned_at)} à {d.returned_to} par {(d.rby as { full_name: string } | null)?.full_name}.</p>
      ) : (
        <form action={returnDeposit.bind(null, id)} className="mt-6 flex items-end gap-2 print:hidden" data-form-restitution>
          <Field label="Restitué à (nom et qualité)"><Input name="returned_to" className="w-80" /></Field><Button variant="secondary">Enregistrer la restitution</Button>
        </form>)}
    </div>
  );
}
