import Link from "next/link";
import { Button, Card, Notice, PageHeader } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ACCOUNTING, ACCOUNTING_VIEW } from "@/lib/types";
import { loadJournals } from "@/lib/accounting";
import { AccountingNav } from "../nav";
import { importEntries } from "../import-actions";

export const metadata = { title: "Import et export des écritures" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(ACCOUNTING_VIEW);
  const sp = await searchParams;
  const supabase = await createClient();
  const journals = await loadJournals(supabase, true);
  const y = new Date().getFullYear();
  return (
    <>
      <PageHeader title="Import et export des écritures" subtitle="Échanges avec un tableur, un expert-comptable ou un autre logiciel de comptabilité, dans un format simple et documenté" />
      <AccountingNav current="/comptabilite/import-export" />
      {sp.importees && <Notice tone="ok">{sp.importees} écriture(s) importée(s) au brouillard ({sp.lignes} ligne(s)). Vérifiez-les puis validez-les dans la <Link className="underline" href="/comptabilite/saisie">saisie par journal</Link>.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Exporter les écritures">
          <form action="/comptabilite/import-export/export" className="grid gap-3 sm:grid-cols-3" data-form-export>
            <label className="flex flex-col gap-1 text-sm font-medium">Du<input type="date" name="du" defaultValue={`${y}-01-01`} className="rounded-lg border border-line px-3 py-2" /></label>
            <label className="flex flex-col gap-1 text-sm font-medium">Au<input type="date" name="au" defaultValue={new Date().toISOString().slice(0, 10)} className="rounded-lg border border-line px-3 py-2" /></label>
            <label className="flex flex-col gap-1 text-sm font-medium">Journal<select name="journal" defaultValue="" className="rounded-lg border border-line px-3 py-2"><option value="">Tous</option>{journals.map((j) => <option key={j.code} value={j.code}>{j.code}</option>)}</select></label>
            <div className="sm:col-span-3"><Button variant="secondary">Télécharger (Excel)</Button></div>
          </form>
          <p className="mt-3 text-xs text-muted">Écritures validées, une ligne par mouvement : Journal ; Date ; Pièce ; Libellé ; Compte ; Tiers ; Débit ; Crédit ; N° d&apos;écriture ; Service. Ce fichier se réimporte tel quel dans un autre établissement.</p>
        </Card>
        {can(staff, ACCOUNTING) && (
          <Card title="Importer des écritures">
            <form action={importEntries} data-form-import>
              <input type="file" name="fichier" accept=".csv,text/csv" required className="block w-full text-sm" />
              <Button className="mt-3">Importer au brouillard</Button>
            </form>
            <div className="mt-3 text-xs text-muted">
              <p>Fichier CSV (séparateur ; ou ,) avec une ligne d&apos;en-tête : <b>Journal ; Date ; Pièce ; Libellé ; Compte ; Tiers ; Débit ; Crédit</b>. Dates au format 31/12/2026 ou 2026-12-31, montants en francs entiers. Les lignes d&apos;un même journal, d&apos;une même date et d&apos;une même pièce forment une écriture, qui doit être équilibrée.</p>
              <p className="mt-1">L&apos;import est « tout ou rien » : à la moindre anomalie (journal ou compte inconnu, tiers absent, période close, pièce déséquilibrée), rien n&apos;est enregistré et les lignes en cause sont signalées.</p>
            </div>
          </Card>)}
      </div>
    </>
  );
}
