import { randomBytes } from "node:crypto";
import Link from "next/link";
import { Card, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { Submit } from "@/components/submit";
import { dateTimeFr } from "@/lib/format";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { recoverPaperEntry } from "./actions";

export const metadata = { title: "Fiche de secours du plan blanc" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ ok?: string; erreur?: string }> }) {
  const staff = await requireRole(["admin", "direction", "medecin", "infirmier"]);
  const { ok, erreur } = await searchParams;
  const { data: events, error } = await (await createClient()).from("mci_events")
    .select("id, code, title, declared_at").eq("clinic_id", staff.clinic_id).order("declared_at", { ascending: false }).limit(30);
  const sheet = randomBytes(6).toString("hex").toUpperCase();

  return <>
    <div className="no-print">
      <PageHeader title="Continuité du plan blanc" actions={<><PrintButton />
        <Link href="/urgences/plan-blanc" className="text-primary underline">Plan blanc</Link></>} />
    </div>
    <article className="print-area rounded-lg border border-line bg-white p-4 text-black">
      <h2 className="font-bold">{staff.clinic.name} · Main courante de secours</h2>
      <p className="mb-2 text-sm">Fiche {sheet} · Émise le {dateTimeFr(new Date())} · Code du plan blanc __________________</p>
      <p className="mb-3 text-sm">Inscrire l’heure locale de Dakar et les faits. Utiliser les références opérationnelles de la crise pour les victimes.</p>
      <table className="w-full border-collapse text-left text-xs">
        <thead><tr><th>Référence</th><th>Date et heure</th><th>Type</th><th className="w-1/2">Faits, zone ou mesure prise</th></tr></thead>
        <tbody>{Array.from({ length: 12 }, (_, i) => (
          <tr className="h-10 border-b border-black/30" key={i}><td>{sheet}-{String(i + 1).padStart(2, "0")}</td>
            <td></td><td></td><td></td></tr>
        ))}</tbody>
      </table>
    </article>
    <section id="reprise" className="no-print mt-4">
      <Card title="Reprendre une ligne après la coupure">
        {error && <Notice tone="danger">Liste des plans blancs indisponible.</Notice>}
        {erreur && <Notice tone="danger">{erreur}</Notice>}
        {ok && <Notice tone="ok">{ok === "doublon" ? "Ligne déjà reprise. Aucun doublon ajouté." : "Ligne ajoutée à la main courante."}</Notice>}
        {!!events?.length && <form action={recoverPaperEntry} className="grid gap-3 sm:grid-cols-2">
          <Field label="Plan blanc"><Select name="event" required defaultValue="">
            <option value="" disabled>Choisir</option>{events.map((event) =>
              <option key={event.id} value={event.id}>{event.code} · {event.title}</option>)}
          </Select></Field>
          <Field label="Référence imprimée"><Input name="reference" required maxLength={15} pattern="[a-fA-F0-9]{12}-[0-9]{2}" /></Field>
          <Field label="Date et heure de l’événement (Dakar)"><Input name="at" type="datetime-local" required /></Field>
          <Field label="Type"><Select name="kind">
            <option value="info">Information</option><option value="decision">Décision</option><option value="action">Action</option>
            <option value="alerte">Alerte</option><option value="communication">Communication</option>
          </Select></Field>
          <Field label="Faits consignés" className="sm:col-span-2"><Textarea name="entry" required minLength={3} maxLength={1000} /></Field>
          <div><Submit>Reprendre la ligne</Submit></div>
        </form>}
      </Card>
    </section>
  </>;
}
