import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Notice } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, dateFr, dateTimeFr } from "@/lib/format";
import { ACTION, OUTCOME, RECHALLENGE, SERIOUSNESS } from "@/lib/vigilance";
import { transmitAdr } from "../../externe-actions";

export const metadata = { title: "Déclaration de pharmacovigilance" };

/** Fiche imprimable (contenu inspiré du formulaire CIOMS) à transmettre au centre national. */
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "pharmacie", "medecin", "infirmier", "qualite", "direction"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data: r } = await supabase.from("adverse_drug_reactions").select("*, patient:patients(first_name, last_name, sex, birth_date, file_number), reporter:profiles!adverse_drug_reactions_reported_by_fkey(full_name, role)").eq("id", id).maybeSingle();
  if (!r) notFound();
  const row = (k: string, v: React.ReactNode) => <tr className="border-b border-line/50"><th className="w-1/3 py-1.5 pr-3 text-left font-medium text-muted">{k}</th><td className="py-1.5">{v ?? "—"}</td></tr>;
  return (
    <div className="mx-auto max-w-3xl">
      {sp.ok === "declaree" && <div className="no-print mb-4"><Notice tone="ok">Déclaration enregistrée.{r.seriousness !== "non_grave" ? " Effet grave : la pharmacie est alertée." : ""}</Notice></div>}
      {sp.ok === "transmise" && <div className="no-print mb-4"><Notice tone="ok">Transmission enregistrée.</Notice></div>}
      {sp.erreur && <div className="no-print mb-4"><Notice tone="danger">{sp.erreur}</Notice></div>}
      <div className="no-print mb-4 flex gap-3 text-sm"><Link className="text-primary underline" href="/pharmacie/vigilance">Toutes les déclarations</Link></div>
      <article className="print-area rounded-xl border border-line bg-white p-6 text-sm" data-fiche-ei>
        <h1 className="text-lg font-bold">Déclaration d&apos;effet indésirable n° {r.number}</h1>
        <p className="mb-4 text-xs text-muted">{staff.clinic.name} — déclarée le {dateTimeFr(r.reported_at)} par {r.reporter?.full_name}</p>
        <div className="mb-3 flex gap-2"><Badge tone={r.seriousness === "non_grave" ? "neutral" : "danger"}>{SERIOUSNESS[r.seriousness]}</Badge>
          <Badge tone={r.status === "transmise" ? "ok" : "warn"}>{r.status === "transmise" ? `Transmise le ${dateFr(r.transmitted_at)}${r.national_ref ? ` (réf. ${r.national_ref})` : ""}` : "À transmettre"}</Badge></div>
        <table className="w-full"><tbody>
          {row("Patient", `${r.patient.first_name.charAt(0)}. ${r.patient.last_name.charAt(0)}. — ${r.patient.sex ?? ""}${r.patient.birth_date ? `, ${age(r.patient.birth_date)}` : ""} — dossier ${r.patient.file_number}`)}
          {row("Médicament suspecté", <b>{r.drug_name}</b>)}{row("N° de lot", r.lot_number)}{row("Indication", r.indication)}
          {row("Début du traitement", r.started_on ? dateFr(r.started_on) : null)}{row("Apparition de l'effet", dateFr(r.onset_date))}
          {row("Description", <span className="whitespace-pre-line">{r.reaction}</span>)}
          {row("Évolution", OUTCOME[r.outcome])}{row("Mesure prise", ACTION[r.action_taken])}{row("Réintroduction", RECHALLENGE[r.rechallenge])}
          {row("Autres médicaments", r.other_drugs)}{row("Ajouté aux allergies", r.added_to_allergies ? "Oui" : "Non")}
        </tbody></table>
        <p className="mt-4 text-xs text-muted">À adresser au Centre national de pharmacovigilance. Le patient n&apos;est identifié que par ses initiales.</p>
      </article>
      {r.status === "declaree" && can(staff, ["admin", "pharmacie"]) && (
        <form action={transmitAdr.bind(null, r.id)} className="no-print mt-4 flex flex-wrap gap-2">
          <input name="ref" placeholder="Référence attribuée par le centre national (facultatif)" className="flex-1 rounded-lg border border-line px-3 py-2 text-sm" />
          <Submit>Marquer comme transmise</Submit>
        </form>
      )}
    </div>
  );
}
