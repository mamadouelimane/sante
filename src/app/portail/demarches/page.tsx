import Link from "next/link";
import { redirect } from "next/navigation";
import { dateTimeFr } from "@/lib/format";
import { portalSession } from "@/lib/portal";
import { createServiceClient } from "@/lib/supabase/server";
import { revokeDelegation, submitComplaint } from "./actions";
import { DelegationForm } from "./delegation-form";

export const metadata = { title: "Mes démarches — portail patient", robots: { index: false } };
const categories = { accueil: "Accueil", attente: "Attente", soins: "Soins", facturation: "Facturation", hygiene: "Hygiène", comportement: "Comportement", confidentialite: "Confidentialité", restauration: "Restauration", autre: "Autre" };
const states: Record<string,string> = { recue: "Reçue", en_cours: "En cours", repondue: "Traitée, contactez l’établissement pour la réponse", close: "Clôturée" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string,string>> }) {
  const s = await portalSession();
  if (!s) redirect("/portail?erreur=session");
  const sp = await searchParams;
  const db = createServiceClient();
  const now = new Date().toISOString();
  const scoped = <Columns extends string>(table: string, columns: Columns) => db.from(table).select(columns).eq("clinic_id", s.clinic_id).eq("patient_id", s.patient_id);
  const [complaints, departments, appointments, delegations] = await Promise.all([
    scoped("complaints", "id,number,status,received_at,due_at").eq("channel","portail").order("received_at",{ascending:false}).limit(50),
    db.from("departments").select("id,name").eq("clinic_id",s.clinic_id).eq("active",true).order("name"),
    scoped("appointments","id,start_at").eq("status","prevu").gt("start_at",now).order("start_at").limit(60),
    scoped("portal_appointment_delegations","id,label,appointment_id,expires_at,revoked_at,last_used_at,use_count").order("created_at",{ascending:false}).limit(60),
  ]);
  const activeAppointments = new Set(appointments.data?.map((a) => a.id));
  return <main className="mx-auto max-w-3xl space-y-6 p-4 pb-20">
    <Link className="text-primary underline" href="/portail/espace">← Mon espace</Link>
    <h1 className="text-2xl font-bold">Mes démarches</h1>
    <section id="reclamations" className="space-y-3 rounded-xl border border-line p-4">
      <h2 className="text-xl font-bold">Réclamations</h2>
      {/^\d+$/.test(sp.reference ?? "") && <p role="status">Réclamation transmise au service Qualité. Référence {sp.reference}.</p>}
      {sp.erreur === "reclamation" && <p role="alert">Dépôt impossible. Vérifiez les informations ou contactez le service Qualité.</p>}
      {(complaints.error || departments.error) && <p role="alert">Certaines informations sont temporairement indisponibles.</p>}
      <p className="text-sm">Suivez votre demande ici. En cas d’urgence, contactez les urgences.</p>
      <form action={submitComplaint} className="grid gap-3">
        <label>Catégorie<select name="category" required className="block w-full rounded border border-line p-2" defaultValue="">
          <option value="" disabled>Choisir une catégorie</option>{Object.entries(categories).map(([key,name]) => <option key={key} value={key}>{name}</option>)}
        </select></label>
        <label>Service concerné<select name="department" className="block w-full rounded border border-line p-2">
          <option value="">Je ne sais pas ou plusieurs services</option>{departments.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select></label>
        <label>Décrivez la situation<textarea name="description" required minLength={5} maxLength={4000} rows={4} className="block w-full rounded border border-line p-2" /></label>
        <button className="justify-self-start rounded bg-primary px-3 py-2 font-semibold text-white">Déposer la réclamation</button>
      </form>
      <ul className="space-y-2">{complaints.data?.map((c) => <li key={c.id} className="rounded border border-line p-3">
        <strong>Réclamation n° {c.number}</strong> · {states[c.status]}<br />
        <span className="text-sm">Reçue le {dateTimeFr(c.received_at)} · Échéance {dateTimeFr(c.due_at)}</span>
      </li>)}</ul>
    </section>
    <section id="accompagnants" className="space-y-3 rounded-xl border border-line p-4">
      <h2 className="text-xl font-bold">Mes accompagnants</h2>
      <p>Le code donne accès en lecture seule à la date, à l’heure et au service d’un rendez-vous. Il expire sous sept jours au plus tard ou au début du rendez-vous.</p>
      <Link href="/portail/accompagnant" className="text-primary underline">Page de consultation à communiquer avec le code</Link>
      {sp.revoque && <p role="status">Accès révoqué.</p>}
      {(sp.erreur === "delegation" || appointments.error || delegations.error) && <p role="alert">Impossible de terminer cette opération ou de charger les accès.</p>}
      {!!appointments.data?.length && <DelegationForm appointments={appointments.data.map((a) => ({ id:a.id,label:dateTimeFr(a.start_at) }))} />}
      {!appointments.error && !appointments.data?.length && <p>Aucun rendez-vous à venir à partager.</p>}
      <ul className="space-y-2">{delegations.data?.map((d) => {
        const active = !d.revoked_at && d.expires_at > now && activeAppointments.has(d.appointment_id);
        return <li key={d.id} className="space-y-2 rounded border border-line p-3">
          <p><strong>{d.label}</strong> · {active ? "Actif" : d.revoked_at ? "Révoqué" : "Inactif"}</p>
          <p className="text-sm">{d.last_used_at ? `Dernière consultation le ${dateTimeFr(d.last_used_at)}` : "Jamais consulté"}</p>
          {active && <form action={revokeDelegation.bind(null,d.id)}><button className="text-primary underline">Révoquer l’accès</button></form>}
        </li>;
      })}</ul>
    </section>
  </main>;
}
