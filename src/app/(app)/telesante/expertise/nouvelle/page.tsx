import { notFound } from "next/navigation";
import { Card, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { SPECIALTIES } from "@/lib/telehealth";
import { requestExpertise } from "../../actions";

export const metadata = { title: "Demander un avis" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: p }, { data: fac }] = await Promise.all([
    supabase.from("patients").select("id, first_name, last_name, file_number, share_consent").eq("id", sp.patient ?? "").maybeSingle(),
    supabase.from("partner_facilities").select("id, name, level, linked_clinic_id").eq("active", true).order("name"),
  ]);
  if (!p) notFound();
  const linked = (fac ?? []).filter((f) => f.linked_clinic_id);
  return (
    <>
      <PageHeader title="Demander un avis à distance" subtitle={`${p.first_name} ${p.last_name} — ${p.file_number}`} />
      {sp.erreur && <div className="mb-4"><Notice tone="danger">{sp.erreur}</Notice></div>}
      {linked.length === 0 ? (
        <Notice tone="info">Aucun établissement partenaire n&apos;utilise la plateforme. Déclarez-le dans Paramètres › Établissements partenaires (en le rattachant à la plateforme), ou utilisez une référence.</Notice>
      ) : (
        <Card>
          <form action={requestExpertise.bind(null, p.id)} className="grid gap-4 sm:grid-cols-2">
            <Field label="Établissement sollicité"><Select name="facility_id" required><option value="">—</option>{linked.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</Select></Field>
            <Field label="Spécialité"><Input name="specialty" required list="specialites" placeholder="Cardiologie…" /></Field>
            <datalist id="specialites">{SPECIALTIES.map((s) => <option key={s} value={s} />)}</datalist>
            <Field label="Question posée" className="sm:col-span-2"><textarea name="question" required minLength={5} maxLength={1000} rows={3} className="rounded-lg border border-line px-3 py-2 text-sm" placeholder="Faut-il introduire un anticoagulant ? Conduite à tenir devant cette lésion ?" /></Field>
            <Field label="Résumé clinique" hint="Antécédents, examen, constantes, résultats, traitement en cours" className="sm:col-span-2">
              <textarea name="summary" maxLength={3000} rows={6} className="rounded-lg border border-line px-3 py-2 text-sm" />
            </Field>
            <Field label="Urgence"><Select name="urgency" defaultValue="normale"><option value="normale">Normale</option><option value="urgente">Urgente</option></Select></Field>
            <label className="flex items-start gap-2 self-end text-sm">
              <input type="checkbox" name="share_identity" disabled={p.share_consent === "refuse"} className="mt-1 h-4 w-4" />
              <span>Transmettre l&apos;identité du patient (il y a consenti). Sinon, le cas est transmis <b>anonymisé</b> : initiales, âge, sexe, allergies.{p.share_consent === "refuse" && " Le patient a refusé le partage de son dossier."}</span>
            </label>
            <div className="sm:col-span-2"><Submit>Envoyer la demande</Submit></div>
          </form>
        </Card>
      )}
    </>
  );
}
