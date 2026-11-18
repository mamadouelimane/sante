import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { PrintButton } from "@/components/print-button";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { age, dateFr, fullName, todayISO } from "@/lib/format";
import { SCHEDULE, VACCINES, upToDate, vaccineStatus } from "@/lib/vaccines";
import { addVaccination, deleteVaccination } from "../../dossier-actions";

export const metadata = { title: "Carnet de vaccination" };
const ST: Record<string, { label: string; tone: "ok" | "danger" | "warn" | "neutral" | "info" }> = {
  fait: { label: "Fait", tone: "ok" }, en_retard: { label: "En retard", tone: "danger" }, a_faire: { label: "À faire", tone: "warn" },
  a_venir: { label: "À venir", tone: "neutral" }, non_concerne: { label: "Non concerné", tone: "neutral" },
};

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "medecin", "infirmier", "accueil"]);
  const { id } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: p }, { data: given }] = await Promise.all([
    supabase.from("patients").select("id, first_name, last_name, file_number, sex, birth_date").eq("id", id).maybeSingle(),
    supabase.from("vaccinations").select("id, vaccine, dose, given_on, lot_number, site, strategy, given_by_name, given_elsewhere").eq("patient_id", id).order("given_on"),
  ]);
  if (!p) notFound();
  const doses = vaccineStatus(p.birth_date, p.sex, given ?? []);
  const late = doses.filter((d) => d.status === "en_retard");
  const todo = doses.filter((d) => d.status === "a_faire" || d.status === "en_retard");
  const edit = can(staff, ["admin", "medecin", "infirmier"]);
  const extra = (given ?? []).filter((g) => !SCHEDULE.some((s) => s.vaccine === g.vaccine && s.dose === g.dose));

  return (
    <>
      <PageHeader title={`Carnet de vaccination — ${fullName(p)}`} subtitle={`${p.file_number} · ${p.birth_date ? `né(e) le ${dateFr(p.birth_date)} (${age(p.birth_date)} an(s))` : "date de naissance inconnue"}`}
        actions={<><Link className="text-sm text-primary" href={`/patients/${id}`}>← Dossier</Link><PrintButton label="Imprimer le carnet" /></>} />
      {sp.ok && <Notice tone="ok">{sp.ok === "supprime" ? "Dose supprimée." : "Vaccination enregistrée."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {!p.birth_date && <Notice tone="warn">Renseignez la date de naissance du patient pour calculer son calendrier vaccinal.</Notice>}
      {doses.length > 0 && (late.length > 0
        ? <Notice tone="danger"><span data-late={late.length}><b>{late.length} dose(s) en retard</b> : {late.map((d) => d.label).join(", ")}. À rattraper dès que possible.</span></Notice>
        : upToDate(doses) ? <Notice tone="ok"><span data-uptodate>Vaccination à jour pour l&apos;âge.</span></Notice> : null)}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Calendrier du PEV" className="lg:col-span-2">
          <Table head={["Contact", "Vaccin", "Date prévue", "Situation"]} empty="Calendrier indisponible sans date de naissance.">
            {doses.map((d) => (
              <tr key={`${d.vaccine}${d.dose}`} data-dose={`${d.vaccine}:${d.dose}`}>
                <Td className="text-muted">{d.contact}</Td>
                <Td className="font-medium">{d.label}</Td>
                <Td>{dateFr(d.due)}</Td>
                <Td><Badge tone={ST[d.status].tone}>{d.status === "fait" ? `Fait le ${dateFr(d.given_on)}` : ST[d.status].label}</Badge></Td>
              </tr>
            ))}
          </Table>
          <p className="mt-2 text-xs text-muted">Calendrier de routine de l&apos;enfant ; une dose est « en retard » quatre semaines après l&apos;âge prévu.</p>
        </Card>

        {edit && (
          <Card title="Enregistrer une vaccination" className="h-fit print:hidden">
            <form action={addVaccination.bind(null, id)} className="flex flex-col gap-3">
              <Field label="Vaccin et dose"><Select name="dose_key" required defaultValue={todo[0] ? `${todo[0].vaccine}:${todo[0].dose}` : ""}>
                <option value="" disabled>Choisir…</option>
                {todo.length > 0 && <optgroup label="Doses dues">{todo.map((d) => <option key={d.label} value={`${d.vaccine}:${d.dose}`}>{d.label}</option>)}</optgroup>}
                <optgroup label="Calendrier complet">{SCHEDULE.map((d) => <option key={`c${d.label}`} value={`${d.vaccine}:${d.dose}`}>{d.label}</option>)}</optgroup>
                <optgroup label="Autres">{[1, 2, 3, 4, 5].map((n) => <option key={`td${n}`} value={`TD:${n}`}>Td {n} (femme en âge de procréer)</option>)}<option value="HEPB:1">Hépatite B (adulte) 1</option><option value="AUTRE:1">Autre vaccin</option></optgroup>
              </Select></Field>
              <Field label="Date"><Input type="date" name="given_on" required max={todayISO()} defaultValue={todayISO()} /></Field>
              <Field label="N° de lot"><Input name="lot_number" placeholder="Lot du flacon" /></Field>
              <Field label="Site d'injection"><Select name="site" defaultValue=""><option value="">—</option>{["Cuisse gauche", "Cuisse droite", "Bras gauche", "Bras droit", "Avant-bras gauche", "Oral"].map((s) => <option key={s}>{s}</option>)}</Select></Field>
              <Field label="Stratégie"><Select name="strategy" defaultValue="fixe"><option value="fixe">Poste fixe</option><option value="avancee">Stratégie avancée</option><option value="mobile">Équipe mobile</option><option value="campagne">Campagne</option><option value="rattrapage">Rattrapage</option></Select></Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="elsewhere" value="1" /> Reprise du carnet papier (dose faite ailleurs)</label>
              <Field label="Fait par (si ailleurs)"><Input name="given_by_name" placeholder="Poste de santé de…" /></Field>
              <Submit>Enregistrer</Submit>
            </form>
          </Card>
        )}
      </div>

      <Card title="Doses enregistrées" className="mt-6">
        <Table head={["Date", "Vaccin", "Dose", "Lot", "Site", "Par", ""]} empty="Aucune vaccination enregistrée.">
          {(given ?? []).map((g) => (
            <tr key={g.id}>
              <Td>{dateFr(g.given_on)}</Td><Td>{VACCINES[g.vaccine] ?? g.vaccine}</Td><Td>{g.dose}</Td><Td>{g.lot_number ?? "—"}</Td><Td>{g.site ?? "—"}</Td>
              <Td>{g.given_by_name ?? "—"}{g.given_elsewhere && <div className="text-xs text-muted">reprise du carnet</div>}</Td>
              <Td className="print:hidden">{edit && <form action={deleteVaccination.bind(null, id, g.id)}><button className="text-xs text-danger">Supprimer</button></form>}</Td>
            </tr>
          ))}
        </Table>
        {extra.length > 0 && <p className="mt-2 text-xs text-muted">Dont {extra.length} vaccin(s) hors calendrier de l&apos;enfant.</p>}
      </Card>
    </>
  );
}
