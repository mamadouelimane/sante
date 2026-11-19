import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { addReconciliationItem, decideItem, removeItem, startReconciliation, validateReconciliation } from "./actions";

export const metadata = { title: "Conciliation médicamenteuse" };
const SOURCE: Record<string, string> = { patient: "Patient", famille: "Famille", ordonnance: "Ordonnance", dossier: "Dossier", medecin_traitant: "Médecin traitant", hospitalisation: "Hospitalisation" };
const DECISION: Record<string, { label: string; tone: "ok" | "warn" | "danger" | "info" | "neutral" }> = {
  poursuivre: { label: "Poursuivre", tone: "ok" }, modifier: { label: "Modifier", tone: "warn" }, suspendre: { label: "Suspendre", tone: "info" },
  arreter: { label: "Arrêter", tone: "danger" }, nouveau: { label: "Nouveau", tone: "info" },
};
const OK: Record<string, string> = { ouverte: "Conciliation ouverte", ligne: "Médicament ajouté.", decision: "Décision enregistrée.", retire: "Ligne retirée.", validee: "Conciliation validée." };
type Item = { id: string; drug_id: string | null; label: string; dose: string | null; frequency: string | null; source: string; decision: string | null; new_dose: string | null; unintended: boolean; comment: string | null };
type Rec = { id: string; kind: string; status: string; created_at: string; validated_at: string | null; validator: { full_name: string } | null; items: Item[] };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const staff = await getStaff();
  if (!can(staff, ["admin", "medecin", "infirmier", "pharmacie"])) notFound();
  const supabase = await createClient();
  const [{ data: a }, { data: recs }, { data: drugs }] = await Promise.all([
    supabase.from("admissions").select("id, status, admitted_at, patient:patients(id, first_name, last_name, file_number, allergies)").eq("id", id).maybeSingle(),
    supabase.from("med_reconciliations").select("id, kind, status, created_at, validated_at, validator:profiles!med_reconciliations_validated_by_fkey(full_name), items:med_reconciliation_items(id, drug_id, label, dose, frequency, source, decision, new_dose, unintended, comment)").eq("admission_id", id),
    supabase.from("drugs").select("id, dci, strength, form").eq("active", true).order("dci"),
  ]);
  if (!a) notFound();
  const p = a.patient as unknown as { id: string; first_name: string; last_name: string; file_number: string; allergies: string[] };
  const byKind = new Map(((recs ?? []) as unknown as Rec[]).map((r) => [r.kind, r]));
  const write = can(staff, ["admin", "medecin", "pharmacie"]);
  const doctor = can(staff, ["admin", "medecin"]);

  const Section = ({ kind }: { kind: "entree" | "sortie" }) => {
    const r = byKind.get(kind);
    const title = kind === "entree" ? "À l'entrée : bilan des traitements habituels" : "À la sortie : traitement à poursuivre";
    if (!r) return (
      <Card title={title}>
        <p className="mb-3 text-sm text-muted">{kind === "entree"
          ? "Recensez tous les médicaments pris avant l'hospitalisation (patient, famille, ordonnances, médecin traitant) et décidez de chacun."
          : "Comparez le traitement d'entrée et celui du séjour, puis décidez de ce que le patient poursuit à domicile."}</p>
        {write && <form action={startReconciliation.bind(null, id, kind)}><Submit variant="secondary">Commencer la conciliation {kind === "entree" ? "d'entrée" : "de sortie"}</Submit></form>}
      </Card>
    );
    const open = r.status === "en_cours";
    const missing = r.items.filter((i) => !i.decision).length;
    return (
      <Card title={title} actions={<span data-statut={`${kind}-${r.status}`}>{open ? <Badge tone="warn">En cours</Badge> : <Badge tone="ok">Validée le {dateTimeFr(r.validated_at!)}{r.validator ? ` par ${r.validator.full_name}` : ""}</Badge>}</span>}>
        <Table head={["Médicament", "Posologie", "Source", "Décision", ""]} empty="Aucun médicament recensé. Indiquez-le explicitement si le patient ne prend aucun traitement.">
          {r.items.map((i) => (
            <tr key={i.id} data-ligne={i.label}>
              <Td><b>{i.label}</b>{!i.drug_id && <div className="text-xs text-muted">hors catalogue</div>}</Td>
              <Td className="text-sm">{[i.dose, i.frequency].filter(Boolean).join(", ") || "—"}{i.new_dose && <div className="font-semibold text-warn">→ {i.new_dose}</div>}</Td>
              <Td className="text-sm">{SOURCE[i.source]}</Td>
              <Td>
                {i.decision ? <Badge tone={DECISION[i.decision].tone}>{DECISION[i.decision].label}</Badge> : <Badge tone="danger">À décider</Badge>}
                {i.unintended && <div className="mt-1"><Badge tone="danger">Divergence non intentionnelle</Badge></div>}
                {i.comment && <div className="text-xs text-muted">{i.comment}</div>}
              </Td>
              <Td>{open && write && (
                <details className="text-right">
                  <summary className="cursor-pointer text-sm text-primary">Décider</summary>
                  <form action={decideItem.bind(null, id, i.id)} className="mt-2 flex w-64 flex-col gap-2 text-left">
                    <Select name="decision" defaultValue={i.decision ?? "poursuivre"}>{Object.entries(DECISION).filter(([k]) => kind === "sortie" || k !== "nouveau").map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}</Select>
                    <Input name="new_dose" defaultValue={i.new_dose ?? ""} placeholder="Nouvelle posologie (si modifiée)" />
                    <Input name="comment" defaultValue={i.comment ?? ""} placeholder="Justification" />
                    <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="unintended" value="1" defaultChecked={i.unintended} /> Divergence non intentionnelle (erreur évitée)</label>
                    <Submit variant="secondary" className="py-1">Enregistrer</Submit>
                  </form>
                  <form action={removeItem.bind(null, id, i.id)} className="mt-1"><Submit variant="ghost" className="px-2 py-0.5 text-xs">Retirer la ligne</Submit></form>
                </details>
              )}</Td>
            </tr>
          ))}
        </Table>
        {open && write && (
          <form action={addReconciliationItem.bind(null, id, r.id)} className="mt-4 grid gap-2 border-t border-line pt-4 sm:grid-cols-6" data-ajout={kind}>
            <Field label="Médicament du catalogue" className="sm:col-span-2"><Select name="drug_id" defaultValue=""><option value="">— Hors catalogue —</option>{(drugs ?? []).map((d) => <option key={d.id} value={d.id}>{d.dci} {d.strength ?? ""} ({d.form})</option>)}</Select></Field>
            <Field label="ou nom en clair"><Input name="label" placeholder="Nom commercial" /></Field>
            <Field label="Dose"><Input name="dose" placeholder="1 comprimé" /></Field>
            <Field label="Fréquence"><Input name="frequency" placeholder="le matin" /></Field>
            <Field label="Source"><Select name="source" defaultValue="patient">{Object.entries(SOURCE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <div className="sm:col-span-6"><Submit variant="secondary">Ajouter</Submit></div>
          </form>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {open && doctor && <form action={validateReconciliation.bind(null, id, r.id)}><Submit disabled={missing > 0}>Valider la conciliation</Submit></form>}
          {open && missing > 0 && <span className="text-sm text-warn">{missing} médicament(s) sans décision.</span>}
          {open && !doctor && <span className="text-sm text-muted">La validation revient au médecin.</span>}
          {!open && kind === "sortie" && doctor && <LinkButton href={`/prescriptions/nouvelle?patient=${p.id}&sejour=${id}&conciliation=${r.id}`}>Créer l&apos;ordonnance de sortie</LinkButton>}
        </div>
      </Card>
    );
  };

  return (
    <>
      <PageHeader title="Conciliation médicamenteuse" subtitle={`${fullName(p)} · ${p.file_number} · entré le ${dateTimeFr(a.admitted_at)}`}
        actions={<LinkButton variant="secondary" href={`/admissions/${id}`}>Retour au séjour</LinkButton>} />
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}{sp.ok === "ouverte" ? ` : ${sp.n ?? 0} traitement(s) déjà connus repris du dossier.` : ""}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {(p.allergies ?? []).length > 0 && <Notice tone="danger">Allergies : {p.allergies.join(", ")}</Notice>}
      <div className="flex flex-col gap-4">
        <Section kind="entree" />
        <Section kind="sortie" />
      </div>
    </>
  );
}
