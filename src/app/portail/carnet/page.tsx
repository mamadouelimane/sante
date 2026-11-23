import Link from "next/link";
import { redirect } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import { portalSession } from "@/lib/portal";
import { dateFr } from "@/lib/format";
import { VACCINES, vaccineStatus } from "@/lib/vaccines";
import { PortalNav } from "@/components/portal-nav";
import { PrintButton } from "@/components/print-button";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mon carnet de santé — portail patient", robots: { index: false } };

const card = "rounded-xl border border-line bg-surface p-4";

export default async function Page() {
  const s = await portalSession();
  if (!s) redirect("/portail?erreur=session");
  const db = createServiceClient();
  const pid = s.patient_id;
  const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
  const [{ data: p }, { data: clinic }, { data: dx }, { data: vac }, { data: rx }, { count: unread }] = await Promise.all([
    db.from("patients").select("first_name, last_name, file_number, birth_date, sex, blood_group, allergies, emergency_contact, phone").eq("id", pid).single(),
    db.from("clinics").select("name, phone").eq("id", s.clinic_id).single(),
    db.from("diagnoses").select("id, label, code, onset_date").eq("patient_id", pid).eq("chronic", true).eq("status", "actif").order("created_at"),
    db.from("vaccinations").select("vaccine, dose, given_on").eq("patient_id", pid).order("given_on"),
    db.from("prescriptions").select("id, created_at, items:prescription_items(id, dose, frequency, duration_days, drug:drugs(dci, strength))").eq("patient_id", pid).neq("status", "annulee").gte("created_at", since).order("created_at", { ascending: false }),
    db.from("message_threads").select("id", { count: "exact", head: true }).eq("patient_id", pid).eq("patient_unread", true),
  ]);
  type R = { id: string; created_at: string; items: { id: string; dose: string; frequency: string; duration_days: number; drug: { dci: string; strength: string | null } }[] };
  const meds = ((rx ?? []) as unknown as R[]).flatMap((r) => r.items.filter((i) => new Date(r.created_at).getTime() + (i.duration_days || 0) * 86_400_000 >= Date.now() - 86_400_000).map((i) => ({ ...i, from: r.created_at })));
  const ageYears = p?.birth_date ? Math.floor((Date.now() - new Date(p.birth_date).getTime()) / (365.25 * 86_400_000)) : null;
  const pev = ageYears !== null && ageYears < 15 ? vaccineStatus(p!.birth_date, p!.sex, vac ?? []).filter((d) => d.status !== "non_concerne") : [];
  const lateVac = pev.filter((d) => d.status === "en_retard" || d.status === "a_faire");

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-6" data-carnet>
      <div className="no-print flex items-center justify-between gap-3">
        <Link href="/portail/espace" className="text-sm text-primary">← Mon dossier</Link>
        <PrintButton label="Imprimer ma carte d'urgence" />
      </div>
      <h1 className="text-xl font-bold">Mon carnet de santé</h1>

      <section className="rounded-2xl border-2 border-danger bg-surface p-4" data-carte-urgence aria-labelledby="carte">
        <div className="flex items-start justify-between gap-2">
          <h2 id="carte" className="font-bold text-danger">Carte d&apos;urgence</h2>
          <span className="text-xs text-muted">{clinic?.name}</span>
        </div>
        <p className="mt-1 text-lg font-bold">{p?.first_name} {p?.last_name}</p>
        <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          <div><dt className="text-muted">Dossier</dt><dd className="font-semibold">{p?.file_number}</dd></div>
          <div><dt className="text-muted">Né(e) le</dt><dd className="font-semibold">{p?.birth_date ? dateFr(p.birth_date) : "—"}</dd></div>
          <div><dt className="text-muted">Groupe sanguin</dt><dd className="font-semibold" data-groupe>{p?.blood_group ?? "Non connu"}</dd></div>
          <div><dt className="text-muted">Personne à prévenir</dt><dd className="font-semibold">{p?.emergency_contact ?? "Non renseignée"}</dd></div>
          <div className="col-span-2"><dt className="text-muted">Allergies</dt><dd className={`font-semibold ${(p?.allergies ?? []).length ? "text-danger" : ""}`} data-allergies>{(p?.allergies ?? []).length ? p!.allergies.join(", ") : "Aucune allergie connue"}</dd></div>
          <div className="col-span-2"><dt className="text-muted">Maladies au long cours</dt><dd className="font-semibold" data-maladies>{(dx ?? []).length ? dx!.map((d) => d.label).join(", ") : "Aucune enregistrée"}</dd></div>
        </dl>
        <p className="mt-3 text-xs text-muted">Montrez cette carte à tout soignant. Pour la modifier, adressez-vous à l&apos;accueil{clinic?.phone ? ` (${clinic.phone})` : ""}.</p>
      </section>

      <section className={card} aria-labelledby="traitements">
        <h2 id="traitements" className="mb-2 font-semibold">Mes traitements en cours</h2>
        {meds.length === 0 ? <p className="text-sm text-muted">Aucun traitement en cours prescrit dans l&apos;établissement.</p> : (
          <ul className="divide-y divide-line text-sm" data-traitements>
            {meds.map((m) => <li key={m.id} className="py-2"><b>{m.drug.dci} {m.drug.strength ?? ""}</b><div className="text-muted">{m.dose}, {m.frequency}{m.duration_days ? `, ${m.duration_days} jours` : ""} (prescrit le {dateFr(m.from)})</div></li>)}
          </ul>
        )}
      </section>

      <section className={card} aria-labelledby="vaccins">
        <h2 id="vaccins" className="mb-2 font-semibold">Mes vaccinations</h2>
        {lateVac.length > 0 && <p className="mb-2 rounded-lg bg-warn-soft p-2 text-sm" data-vaccins-dus>{lateVac.length} vaccin(s) à faire : {lateVac.map((d) => d.label).join(", ")}. Prenez rendez-vous au centre de vaccination.</p>}
        {(vac ?? []).length === 0 ? <p className="text-sm text-muted">Aucune vaccination enregistrée.</p> : (
          <ul className="grid gap-1 text-sm sm:grid-cols-2" data-vaccins>
            {(vac ?? []).map((v, i) => <li key={i}>{VACCINES[v.vaccine] ?? v.vaccine}{v.dose ? ` (dose ${v.dose})` : ""} — {dateFr(v.given_on)}</li>)}
          </ul>
        )}
      </section>
      <PortalNav active="carnet" unread={unread ?? 0} />
    </main>
  );
}
