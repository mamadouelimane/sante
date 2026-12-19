import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Stat } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fullName, timeFr } from "@/lib/format";
import { ANESTHESIA, SURGERY_STATUS } from "@/lib/checklist";
import { createTheatre, scheduleSurgery } from "./actions";

export const metadata = { title: "Bloc opératoire" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction"]);
  const sp = await searchParams;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.jour ?? "") ? sp.jour : new Date().toISOString().slice(0, 10);
  const next = new Date(`${day}T00:00:00Z`); next.setUTCDate(next.getUTCDate() + 1);
  const prev = new Date(`${day}T00:00:00Z`); prev.setUTCDate(prev.getUTCDate() - 1);
  const supabase = await createClient();
  const q = (sp.q ?? "").trim();
  const [{ data: theatres }, { data: list }, { data: surgeons }, chosen] = await Promise.all([
    supabase.from("theatres").select("id, name").eq("active", true).order("name"),
    supabase.from("surgeries").select("id, number, procedure, scheduled_at, duration_min, status, urgency, theatre_id, anesthesia, checklist, patient:patients(first_name, last_name, file_number, allergies), surgeon:profiles!surgeries_surgeon_id_fkey(full_name)")
      .gte("scheduled_at", `${day}T00:00:00Z`).lt("scheduled_at", next.toISOString()).order("scheduled_at"),
    supabase.from("profiles").select("id, full_name").eq("role", "medecin").eq("active", true).order("full_name"),
    sp.patient ? supabase.from("patients").select("id, first_name, last_name, file_number, allergies").eq("id", sp.patient).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  type S = { id: string; number: number; procedure: string; scheduled_at: string; duration_min: number; status: string; urgency: string; theatre_id: string; anesthesia: string | null;
    checklist: Record<string, { done?: boolean }>; patient: { first_name: string; last_name: string; file_number: string; allergies: string[] } | null; surgeon: { full_name: string } | null };
  const rows = (list ?? []) as unknown as S[];
  let matches: { id: string; first_name: string; last_name: string; file_number: string }[] = [];
  if (q && !chosen.data) {
    const safe = q.replace(/[%,()]/g, " ");
    matches = (await supabase.from("patients").select("id, first_name, last_name, file_number").or(`last_name.ilike.%${safe}%,first_name.ilike.%${safe}%,file_number.ilike.%${safe}%,phone.ilike.%${safe}%`).limit(8)).data ?? [];
  }
  const patient = chosen.data;
  const active = rows.filter((r) => r.status !== "annulee");
  const occupied = active.reduce((s, r) => s + r.duration_min, 0);
  const capacity = (theatres ?? []).length * 10 * 60;
  const steps = (r: S) => ["sign_in", "time_out", "sign_out"].filter((k) => r.checklist?.[k]?.done).length;

  return (
    <>
      <PageHeader title="Bloc opératoire" subtitle={`Programme du ${new Date(`${day}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}`}
        actions={<div className="flex gap-2 text-sm"><Link className="font-semibold text-primary" href="/bloc/temps-reel">Temps réel</Link><Link className="text-primary" href={`/bloc?jour=${prev.toISOString().slice(0, 10)}`}>← Veille</Link><Link className="text-primary" href="/bloc">Aujourd&apos;hui</Link><Link className="text-primary" href={`/bloc?jour=${next.toISOString().slice(0, 10)}`}>Lendemain →</Link><Link className="font-semibold text-primary" href="/bloc/attente">Liste d’attente</Link></div>} />
      <div className="mb-4 flex flex-wrap gap-2 text-sm" data-bloc-links>{([["/bloc/vacations", "Vacations"], ["/bloc/preferences", "Fiches de préférences"], ["/bloc/preparation", "Préparation de demain"], ["/bloc/implants", "Implants"], ["/bloc/infections", "Infections du site opératoire"], ["/bloc/rmm", "Morbidité-mortalité"], ["/bloc/indicateurs", "Indicateurs"]] as const).map(([h, l]) => <Link key={h} href={h} className="rounded-full border border-line px-3 py-1 hover:border-primary">{l}</Link>)}</div>
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {sp.ok === "salle" && <Notice tone="ok">Salle opératoire ajoutée.</Notice>}
      {staff.role === "admin" && (
        <details className="mb-5 rounded-lg border border-line bg-surface p-3" open={!theatres?.length || undefined}>
          <summary className="cursor-pointer font-semibold">Ajouter une salle opératoire</summary>
          <form action={createTheatre} className="mt-3 flex flex-wrap items-end gap-3">
            <Field label="Nom de la salle"><Input name="name" required maxLength={120} /></Field>
            <Submit variant="secondary">Ajouter la salle</Submit>
          </form>
        </details>
      )}
      {!theatres?.length && <Notice tone="warn">Aucune salle opératoire active. Un administrateur doit ajouter une salle pour programmer.</Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Interventions" value={active.length} hint={`dont ${active.filter((r) => r.urgency === "urgente").length} urgente(s)`} />
        <Stat label="Occupation des salles" value={capacity ? `${Math.round((occupied * 100) / capacity)} %` : "—"} hint="sur 10 h par salle" />
        <Stat label="Terminées" value={rows.filter((r) => r.status === "terminee").length} />
        <Stat label="Check-list OMS complète" value={`${rows.filter((r) => r.status === "terminee" && steps(r) === 3).length} / ${rows.filter((r) => r.status === "terminee").length}`} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="grid gap-4 lg:col-span-2 sm:grid-cols-2 xl:grid-cols-3">
          {(theatres ?? []).map((t) => (
            <section key={t.id} data-theatre={t.name} className="rounded-[var(--radius-card)] border border-line bg-surface p-4">
              <h2 className="mb-3 font-semibold">{t.name}</h2>
              <div className="flex flex-col gap-2">
                {rows.filter((r) => r.theatre_id === t.id).length === 0 && <p className="text-sm text-muted">Libre</p>}
                {rows.filter((r) => r.theatre_id === t.id).map((r) => (
                  <Link key={r.id} href={`/bloc/${r.id}`} className={`rounded-lg border p-2 text-sm ${r.urgency === "urgente" ? "border-danger/50 bg-danger-soft/40" : "border-line"} ${r.status === "annulee" ? "opacity-50 line-through" : ""}`}>
                    <div className="flex justify-between"><b className="tabular-nums">{timeFr(r.scheduled_at)}</b><Badge tone={SURGERY_STATUS[r.status].tone}>{SURGERY_STATUS[r.status].label}</Badge></div>
                    <div className="font-medium">{r.procedure}</div>
                    <div className="text-xs text-muted">{fullName(r.patient)} · {r.duration_min} min · {r.surgeon?.full_name ?? "—"}</div>
                    <div className="text-xs">Check-list : {steps(r)}/3{(r.patient?.allergies ?? []).length > 0 && <span className="ml-2 font-semibold text-danger">allergie</span>}</div>
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
        <Card title="Programmer une intervention" className="h-fit">
          {!patient ? (
            <>
              <form className="flex gap-2"><input type="hidden" name="jour" value={day} /><Input name="q" defaultValue={q} placeholder="Nom, dossier, téléphone" /><Button variant="secondary" type="submit">Chercher</Button></form>
              {q && <ul className="mt-3 divide-y divide-line rounded-lg border border-line text-sm">
                {matches.length === 0 && <li className="px-3 py-2 text-muted">Aucun patient.</li>}
                {matches.map((m) => <li key={m.id} className="flex justify-between px-3 py-2"><span>{fullName(m)} <span className="text-muted">{m.file_number}</span></span><Link className="font-semibold text-primary" href={`/bloc?jour=${day}&patient=${m.id}`}>Choisir</Link></li>)}
              </ul>}
            </>
          ) : (
            <form action={scheduleSurgery} className="flex flex-col gap-3">
              <input type="hidden" name="patient_id" value={patient.id} />
              {sp.attente && <input type="hidden" name="waitlist_id" value={sp.attente} />}
              {sp.attente && <p className="rounded-lg bg-info-soft p-2 text-xs" data-from-waitlist>Programmation depuis la liste d’attente opératoire.</p>}
              <p className="text-sm"><b>{fullName(patient)}</b> <span className="text-muted">{patient.file_number}</span>{(patient.allergies ?? []).length > 0 && <span className="ml-2 font-semibold text-danger">Allergie : {patient.allergies.join(", ")}</span>}</p>
              <Field label="Intervention"><Input name="procedure" required placeholder="Appendicectomie" defaultValue={sp.intervention ?? ""} /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Date"><Input name="date" type="date" defaultValue={day} required /></Field>
                <Field label="Heure"><Input name="time" type="time" defaultValue="08:00" required /></Field>
                <Field label="Durée (min)"><Input name="duration" type="number" min={10} defaultValue={60} /></Field>
                <Field label="Salle"><Select name="theatre_id">{(theatres ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></Field>
                <Field label="Chirurgien"><Select name="surgeon_id" defaultValue=""><option value="">—</option>{(surgeons ?? []).map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}</Select></Field>
                <Field label="Anesthésiste"><Input name="anesthetist" /></Field>
                <Field label="Anesthésie"><Select name="anesthesia" defaultValue=""><option value="">—</option>{Object.entries(ANESTHESIA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                <Field label="Score ASA"><Select name="asa" defaultValue=""><option value="">—</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>ASA {n}</option>)}</Select></Field>
              </div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="urgency" value="urgente" /> Urgence</label>
              <Submit>Programmer</Submit>
            </form>
          )}
        </Card>
      </div>
    </>
  );
}
