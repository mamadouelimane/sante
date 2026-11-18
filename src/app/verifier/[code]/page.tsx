import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { DOC_KIND } from "@/lib/documents";

export const dynamic = "force-dynamic";
export const metadata = { title: "Vérification d'un document" };

type R = { kind: string; title: string; number: number; issued_at: string; clinic: string; author: string | null; patient_initials: string; start_date: string | null; end_date: string | null; valid: boolean; cancelled_at: string | null };

/** Page publique : authentifie un document médical à partir du code imprimé (sans donnée médicale). */
export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const supabase = await createClient();
  const { data } = await supabase.rpc("verify_document", { p_code: code });
  const d = ((data ?? []) as R[])[0];
  return (
    <main className="mx-auto max-w-lg px-4 py-16">
      <div className="text-xs uppercase tracking-widest text-muted">Gravity Santé · vérification</div>
      {!d ? (
        <div className="mt-4 rounded-xl border-2 border-danger bg-white p-6" data-verify="inconnu">
          <h1 className="text-xl font-bold text-danger">Document inconnu</h1>
          <p className="mt-2 text-sm">Aucun document ne correspond au code {code.toUpperCase()}. Ce document n&apos;a pas été délivré par un établissement utilisant Gravity Santé, ou le code est mal recopié.</p>
        </div>
      ) : (
        <div className={`mt-4 rounded-xl border-2 bg-white p-6 ${d.valid ? "border-ok" : "border-danger"}`} data-verify={d.valid ? "valide" : "annule"}>
          <h1 className={`text-xl font-bold ${d.valid ? "text-ok" : "text-danger"}`}>{d.valid ? "Document authentique" : "Document annulé"}</h1>
          <dl className="mt-4 space-y-1 text-sm">
            <div><dt className="inline text-muted">Document : </dt><dd className="inline">{DOC_KIND[d.kind] ?? d.title} n° {d.number}</dd></div>
            <div><dt className="inline text-muted">Délivré le : </dt><dd className="inline">{dateFr(d.issued_at)}</dd></div>
            <div><dt className="inline text-muted">Par : </dt><dd className="inline">{d.author ?? "—"}, {d.clinic}</dd></div>
            <div><dt className="inline text-muted">Patient : </dt><dd className="inline">{d.patient_initials}</dd></div>
            {d.start_date && <div><dt className="inline text-muted">Période : </dt><dd className="inline">du {dateFr(d.start_date)} au {dateFr(d.end_date)}</dd></div>}
            {!d.valid && <div className="font-semibold text-danger">Annulé le {dateFr(d.cancelled_at)}</div>}
          </dl>
          <p className="mt-4 text-xs text-muted">Pour des raisons de confidentialité, seules les initiales du patient sont affichées. Comparez avec le document présenté.</p>
        </div>
      )}
    </main>
  );
}
