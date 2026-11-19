import { notFound } from "next/navigation";
import { Card, Field, Input, Notice, PageHeader, Select } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { todayISO } from "@/lib/format";
import { scheduleTeleconsultation } from "../actions";

export const metadata = { title: "Planifier une téléconsultation" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "accueil"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: p }, { data: doctors }] = await Promise.all([
    supabase.from("patients").select("id, first_name, last_name, file_number, phone").eq("id", sp.patient ?? "").maybeSingle(),
    supabase.from("profiles").select("id, full_name").eq("role", "medecin").eq("active", true).order("full_name"),
  ]);
  if (!p) notFound();
  const now = new Date(Date.now() + 60 * 60000);
  return (
    <>
      <PageHeader title="Planifier une téléconsultation" subtitle={`${p.first_name} ${p.last_name} — ${p.file_number}`} />
      {sp.erreur && <div className="mb-4"><Notice tone="danger">{sp.erreur}</Notice></div>}
      <Card>
        <form action={scheduleTeleconsultation.bind(null, p.id)} className="grid gap-4 sm:grid-cols-2">
          <Field label="Médecin"><Select name="doctor_id" required defaultValue={staff.role === "medecin" ? staff.id : ""}>
            <option value="">—</option>{(doctors ?? []).map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
          </Select></Field>
          <Field label="Durée (minutes)"><Select name="duration" defaultValue="20">{[10, 15, 20, 30, 45].map((m) => <option key={m}>{m}</option>)}</Select></Field>
          <Field label="Date"><Input type="date" name="day" required min={todayISO()} defaultValue={now.toISOString().slice(0, 10)} /></Field>
          <Field label="Heure (heure de Dakar)"><Input type="time" name="time" required defaultValue={now.toISOString().slice(11, 16)} /></Field>
          <Field label="Motif" className="sm:col-span-2"><Input name="reason" required minLength={2} maxLength={300} placeholder="Suivi de l'hypertension, résultats d'examens…" /></Field>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="sms" defaultChecked={!!p.phone} className="h-4 w-4" />
            Envoyer au patient le lien de connexion par SMS {p.phone ? `(${p.phone})` : "(aucun numéro enregistré)"}
          </label>
          <p className="text-xs text-muted sm:col-span-2">Le patient se connecte depuis son téléphone, sans installer d&apos;application. Son consentement est recueilli par le médecin au début de la séance.</p>
          <div className="sm:col-span-2"><Submit>Planifier</Submit></div>
        </form>
      </Card>
    </>
  );
}
