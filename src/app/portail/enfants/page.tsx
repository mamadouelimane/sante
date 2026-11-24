import Link from "next/link";
import { redirect } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import { portalSession } from "@/lib/portal";
import { dateFr, dateTimeFr } from "@/lib/format";
import { VACCINES, vaccineStatus } from "@/lib/vaccines";
import { PortalNav } from "@/components/portal-nav";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mes enfants — portail patient", robots: { index: false } };
const card = "rounded-xl border border-line bg-surface p-4";

/** Enfants mineurs dont le patient connecté est responsable légal : vaccins, rendez-vous, allergies. */
export default async function Page() {
  const s = await portalSession();
  if (!s) redirect("/portail?erreur=session");
  const db = createServiceClient();
  const { data: links } = await db.from("patient_guardians").select("child_id").eq("guardian_patient_id", s.patient_id).eq("legal", true).eq("clinic_id", s.clinic_id);
  const ids = (links ?? []).map((l) => l.child_id);
  const minor = new Date(Date.now() - 18 * 365.25 * 864e5).toISOString().slice(0, 10);
  const [{ data: kids }, { data: vac }, { data: rdv }] = ids.length ? await Promise.all([
    db.from("patients").select("id, first_name, last_name, file_number, birth_date, sex, allergies, blood_group").in("id", ids).gt("birth_date", minor).is("deceased_at", null).order("birth_date"),
    db.from("vaccinations").select("patient_id, vaccine, dose, given_on").in("patient_id", ids).order("given_on"),
    db.from("appointments").select("patient_id, start_at, status, doctor:profiles(full_name)").in("patient_id", ids).gte("start_at", new Date().toISOString()).eq("status", "prevu").order("start_at"),
  ]) : [{ data: [] }, { data: [] }, { data: [] }];
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-6 pb-24" data-enfants>
      <Link href="/portail/espace" className="text-sm text-primary">← Mon dossier</Link>
      <h1 className="text-xl font-bold">Mes enfants</h1>
      {(kids ?? []).length === 0 && <p className={`${card} text-sm text-muted`} data-aucun>Aucun enfant mineur rattaché à votre dossier. À l&apos;accueil, demandez à être enregistré comme responsable légal de votre enfant.</p>}
      {(kids ?? []).map((k) => {
        const given = (vac ?? []).filter((v) => v.patient_id === k.id);
        const due = vaccineStatus(k.birth_date, k.sex, given).filter((d) => d.status === "en_retard" || d.status === "a_faire");
        const next = (rdv ?? []).filter((r) => r.patient_id === k.id);
        return (
          <section key={k.id} className={card} data-enfant={k.file_number}>
            <h2 className="text-lg font-bold">{k.first_name} {k.last_name}</h2>
            <p className="text-sm text-muted">Dossier {k.file_number} · né(e) le {k.birth_date ? dateFr(k.birth_date) : "—"}{k.blood_group ? ` · groupe ${k.blood_group}` : ""}</p>
            {(k.allergies ?? []).length > 0 && <p className="mt-2 text-sm font-semibold text-danger">Allergies : {k.allergies.join(", ")}</p>}
            <div className="mt-3">
              <h3 className="text-sm font-semibold">Vaccins</h3>
              {due.length > 0 ? <p className="mt-1 rounded-lg bg-warn-soft p-2 text-sm" data-vaccins-dus>{due.length} vaccin(s) à faire : {due.map((d) => d.label).join(", ")}. Venez au centre de vaccination avec son carnet.</p>
                : <p className="mt-1 text-sm text-ok" data-vaccins-ok>Vaccins à jour selon le calendrier national.</p>}
              {given.length > 0 && <ul className="mt-1 grid gap-1 text-xs text-muted sm:grid-cols-2">{given.map((v, i) => <li key={i}>{VACCINES[v.vaccine] ?? v.vaccine}{v.dose ? ` (dose ${v.dose})` : ""} — {dateFr(v.given_on)}</li>)}</ul>}
            </div>
            <div className="mt-3">
              <h3 className="text-sm font-semibold">Prochains rendez-vous</h3>
              {next.length === 0 ? <p className="text-sm text-muted">Aucun.</p> : <ul className="text-sm" data-rdv-enfant>{next.map((r, i) => <li key={i}>{dateTimeFr(r.start_at)}{(r.doctor as unknown as { full_name: string } | null)?.full_name ? ` · ${(r.doctor as unknown as { full_name: string }).full_name}` : ""}</li>)}</ul>}
            </div>
          </section>
        );
      })}
      <PortalNav active="accueil" />
    </main>
  );
}
