import { Card, Field, Notice, PageHeader, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { breakGlass } from "../actions";

export function BreakGlass({ id, fileNumber, error, outOfScope = false }: { id: string; fileNumber: string; error?: string; outOfScope?: boolean }) {
  return (
    <>
      {outOfScope
        ? <PageHeader title={`Dossier ${fileNumber} hors de vos unités`} subtitle="Votre accès est limité aux patients de vos unités, aux urgences et à vos patients du jour" />
        : <PageHeader title={`Dossier protégé ${fileNumber}`} subtitle="Accès limité à l'administration et au créateur du dossier" />}
      {error && <Notice tone="danger">{error}</Notice>}
      <Card title="Accès d'urgence (bris de glace)" className="max-w-xl">
        <p className="mb-3 text-sm text-muted">Si la prise en charge l&apos;exige, vous pouvez ouvrir ce dossier pour 4 heures. Votre nom, l&apos;heure et le motif sont enregistrés et revus par l&apos;administration.</p>
        <form action={breakGlass.bind(null, id)} className="flex flex-col gap-3">
          <Field label="Motif clinique (obligatoire)"><Textarea name="reason" required minLength={10} placeholder="Patient admis aux urgences inconscient, besoin des antécédents…" /></Field>
          <Submit variant="danger">Ouvrir le dossier en urgence</Submit>
        </form>
      </Card>
    </>
  );
}
