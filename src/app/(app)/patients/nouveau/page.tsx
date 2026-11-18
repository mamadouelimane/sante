import { Card, Field, Input, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { FRONT } from "@/lib/types";
import { createPatient } from "../actions";
import { PatientFields } from "../patient-form";
import { DuplicateCheck } from "../duplicate-check";
import { getPayers, getTariffCategories } from "@/lib/refs";

export const metadata = { title: "Nouveau patient" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(FRONT);
  const sp = await searchParams;
  const [payers, categories] = await Promise.all([getPayers(), getTariffCategories()]);
  return (
    <>
      <PageHeader title="Nouveau patient" subtitle="Le numéro de dossier est attribué automatiquement." />
      {sp.erreur && <Notice tone="danger">{sp.erreur === "nom" ? "Le prénom et le nom sont obligatoires." : sp.erreur}</Notice>}
      <Card>
        <form action={createPatient} className="flex flex-col gap-6">
          <PatientFields payers={payers} categories={categories} />
          <DuplicateCheck />
          <div className="rounded-lg border border-line bg-bg/60 p-4">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" name="next" value="file" className="h-4 w-4 accent-[var(--color-primary)]" />
              Mettre directement en salle d&apos;attente (consultation sans RDV)
            </label>
            <Field label="Motif de la visite" className="mt-3"><Input name="reason" placeholder="Fièvre, contrôle…" /></Field>
          </div>
          <div><Submit>Enregistrer le patient</Submit></div>
        </form>
      </Card>
    </>
  );
}
