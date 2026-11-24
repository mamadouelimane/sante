import Link from "next/link";
import { redirect } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import { portalSession } from "@/lib/portal";
import { dateTimeFr } from "@/lib/format";
import { PREP_FIELDS, type PrepAnswers } from "@/lib/visit-prep";
import { savePrep } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Préparer ma consultation — portail patient", robots: { index: false } };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const s = await portalSession();
  if (!s) redirect("/portail?erreur=session");
  const { id } = await params; const sp = await searchParams;
  const db = createServiceClient();
  const { data: a } = await db.from("appointments").select("id, patient_id, start_at, status, doctor:profiles!appointments_doctor_id_fkey(full_name)").eq("id", id).maybeSingle();
  if (!a || a.patient_id !== s.patient_id) redirect("/portail/espace?vue=rendez-vous");
  const { data: prep } = await db.from("visit_preparations").select("answers").eq("appointment_id", id).maybeSingle();
  const ans = (prep?.answers ?? {}) as PrepAnswers;
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-6 pb-24" data-preparer>
      <Link href="/portail/espace?vue=rendez-vous" className="text-sm text-primary">← Mes rendez-vous</Link>
      <h1 className="text-xl font-bold">Préparer ma consultation</h1>
      <p className="text-sm text-muted">Rendez-vous du {dateTimeFr(a.start_at)}{(a.doctor as unknown as { full_name: string } | null) ? ` avec ${(a.doctor as unknown as { full_name: string }).full_name}` : ""}.
        Vos réponses sont transmises au médecin avant la consultation pour qu’il n’oublie aucune de vos questions. Vous pouvez écrire en français ou en wolof.
        En cas d’urgence, n’attendez pas le rendez-vous : venez aux urgences ou appelez le 1515.</p>
      {sp.erreur && <p className="rounded-lg bg-danger-soft p-3 text-sm text-danger">Indiquez au moins pourquoi vous venez consulter.</p>}
      <form action={savePrep.bind(null, id)} className="flex flex-col gap-3">
        {PREP_FIELDS.map(([k, label, ph]) => (
          <label key={k} className="flex flex-col gap-1 text-sm font-semibold">{label}
            <textarea name={k} rows={k === "motif" || k === "depuis" ? 2 : 3} maxLength={1500} defaultValue={ans[k] ?? ""} placeholder={ph} className="rounded-lg border border-line p-2 font-normal" required={k === "motif"} /></label>))}
        <button className="self-start rounded-lg bg-primary px-4 py-2 font-semibold text-white" data-save-prep>Envoyer au médecin</button>
      </form>
    </main>
  );
}
