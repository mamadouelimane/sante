import { Button, Notice, PageHeader } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { ACCOUNTING, ACCOUNTING_VIEW } from "@/lib/types";
import { AccountingNav } from "../nav";
import { yearParam } from "../etats/data";
import { saveAnnexText } from "../annexe-actions";

export const metadata = { title: "Notes annexes" };
type B = { account: string; label: string | null; an_debit: number; an_credit: number; mvt_debit: number; mvt_credit: number; solde_debit: number; solde_credit: number };
/** Tableaux chiffrés : racines de comptes, sens naturel (débiteur ou créditeur). */
const NOTES: { key: string; title: string; prefixes: string[]; side: "D" | "C"; flow: [string, string] }[] = [
  { key: "immo", title: "Immobilisations brutes", prefixes: ["21", "22", "23", "24", "25", "26", "27"], side: "D", flow: ["Acquisitions", "Sorties"] },
  { key: "amort", title: "Amortissements et dépréciations des immobilisations", prefixes: ["28", "29"], side: "C", flow: ["Reprises", "Dotations"] },
  { key: "stocks", title: "Stocks et dépréciations", prefixes: ["3"], side: "D", flow: ["Entrées", "Sorties"] },
  { key: "creances", title: "Créances (patients, organismes, État, autres)", prefixes: ["41", "46", "47", "49"], side: "D", flow: ["Augmentations", "Encaissements"] },
  { key: "fournisseurs", title: "Dettes fournisseurs", prefixes: ["40"], side: "C", flow: ["Règlements", "Factures"] },
  { key: "sociales", title: "Dettes sociales et fiscales", prefixes: ["42", "43", "44"], side: "C", flow: ["Paiements", "Charges constatées"] },
  { key: "tresorerie", title: "Trésorerie", prefixes: ["5"], side: "D", flow: ["Entrées", "Sorties"] },
  { key: "capitaux", title: "Capitaux propres et ressources assimilées", prefixes: ["10", "11", "12", "13", "14", "15"], side: "C", flow: ["Diminutions", "Augmentations"] },
  { key: "emprunts", title: "Emprunts et dettes financières", prefixes: ["16", "17", "18"], side: "C", flow: ["Remboursements", "Nouveaux emprunts"] },
  { key: "produits", title: "Produits de l'exercice par nature", prefixes: ["70", "71", "72", "73", "75", "77", "78", "79", "82", "84", "86", "88"], side: "C", flow: ["Débits", "Crédits"] },
  { key: "personnel", title: "Charges de personnel", prefixes: ["66"], side: "D", flow: ["Charges", "Régularisations"] },
];
const TEXTS: [string, string, string][] = [
  ["methodes", "Règles et méthodes comptables", "Référentiel appliqué (SYSCOHADA révisé), méthodes d'évaluation des stocks, durées d'amortissement, règles de dépréciation des créances…"],
  ["engagements", "Engagements hors bilan", "Cautions données ou reçues, crédits-bails, engagements de financement…"],
  ["evenements", "Événements postérieurs à la clôture", "Faits importants survenus entre la clôture et l'arrêté des comptes…"],
  ["autres", "Autres informations", "Effectifs, subventions reçues, litiges en cours…"],
];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(ACCOUNTING_VIEW);
  const sp = await searchParams;
  const year = yearParam(sp.annee);
  const today = new Date().toISOString().slice(0, 10);
  const au = `${year}-12-31` < today ? `${year}-12-31` : today;
  const supabase = await createClient();
  const [{ data }, { data: texts }, { data: clinic }] = await Promise.all([
    supabase.rpc("balance_six", { p_du: `${year}-01-01`, p_au: au }),
    supabase.from("annex_texts").select("key, body, updated_at").eq("year", year),
    supabase.from("clinics").select("name").eq("id", staff.clinic_id).maybeSingle(),
  ]);
  const bal = (data ?? []) as B[];
  const text = new Map(((texts ?? []) as { key: string; body: string; updated_at: string }[]).map((t) => [t.key, t]));
  const edit = can(staff, ACCOUNTING);
  return (
    <>
      <PageHeader title="Notes annexes" subtitle={`${clinic?.name ?? ""} — exercice ${year}, situation au ${dateFr(au)}`} actions={<PrintButton />} />
      <AccountingNav current="/comptabilite/annexes" />
      <form className="mb-4 flex items-end gap-3 print:hidden"><label className="flex flex-col gap-1 text-sm font-medium">Exercice<input type="number" name="annee" defaultValue={year} className="w-28 rounded-lg border border-line px-3 py-2" /></label><button className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white">Afficher</button></form>
      {sp.ok && <Notice tone="ok">Texte enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <p className="mb-4 text-sm text-muted">Les tableaux sont calculés à partir des écritures validées (ouverture, mouvements de l&apos;exercice, clôture). Ils servent de base aux notes annexes de la liasse ; leur présentation officielle reste à reporter dans le modèle en vigueur.</p>
      {NOTES.map((n, idx) => {
        const rows = bal.filter((b) => n.prefixes.some((p) => b.account.startsWith(p)));
        const sgn = n.side === "D" ? 1 : -1;
        const r = rows.map((b) => ({ account: b.account, label: b.label, open: sgn * (Number(b.an_debit) - Number(b.an_credit)), d: Number(b.mvt_debit), c: Number(b.mvt_credit), close: sgn * (Number(b.solde_debit) - Number(b.solde_credit)) }));
        const t = r.reduce((s, x) => ({ open: s.open + x.open, d: s.d + x.d, c: s.c + x.c, close: s.close + x.close }), { open: 0, d: 0, c: 0, close: 0 });
        const [inc, dec] = n.side === "D" ? [n.flow[0], n.flow[1]] : [n.flow[1], n.flow[0]];
        return (
          <section key={n.key} className="mb-6 break-inside-avoid" data-note={n.key}>
            <h2 className="mb-2 text-base font-bold">Note {idx + 1} — {n.title}</h2>
            {r.length === 0 ? <p className="text-sm text-muted">Néant.</p> : (
              <div className="overflow-x-auto rounded-[var(--radius-card)] border border-line bg-surface">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-line text-left text-xs text-muted"><th className="px-3 py-2">Compte</th><th className="px-3 py-2">Intitulé</th><th className="px-3 py-2 text-right">Ouverture</th><th className="px-3 py-2 text-right">{inc}</th><th className="px-3 py-2 text-right">{dec}</th><th className="px-3 py-2 text-right">Clôture</th></tr></thead>
                  <tbody>
                    {r.map((x) => <tr key={x.account} className="border-t border-line"><td className="px-3 py-1">{x.account}</td><td className="px-3 py-1">{x.label}</td><td className="px-3 py-1 text-right tabular-nums">{fcfa(x.open)}</td><td className="px-3 py-1 text-right tabular-nums">{fcfa(n.side === "D" ? x.d : x.c)}</td><td className="px-3 py-1 text-right tabular-nums">{fcfa(n.side === "D" ? x.c : x.d)}</td><td className="px-3 py-1 text-right tabular-nums">{fcfa(x.close)}</td></tr>)}
                    <tr className="border-t-2 border-ink font-bold" data-note-total><td className="px-3 py-1" colSpan={2}>Total</td><td className="px-3 py-1 text-right tabular-nums">{fcfa(t.open)}</td><td className="px-3 py-1 text-right tabular-nums">{fcfa(n.side === "D" ? t.d : t.c)}</td><td className="px-3 py-1 text-right tabular-nums">{fcfa(n.side === "D" ? t.c : t.d)}</td><td className="px-3 py-1 text-right tabular-nums">{fcfa(t.close)}</td></tr>
                  </tbody>
                </table>
              </div>)}
          </section>);
      })}
      {TEXTS.map(([key, title, hint], i) => {
        const tx = text.get(key);
        return (
          <section key={key} id={key} className="mb-6 break-inside-avoid" data-texte={key}>
            <h2 className="mb-2 text-base font-bold">Note {NOTES.length + i + 1} — {title}</h2>
            {edit ? (
              <form action={saveAnnexText.bind(null, year, key)} className="print:hidden">
                <textarea name="body" defaultValue={tx?.body ?? ""} placeholder={hint} rows={4} className="w-full rounded-lg border border-line p-3 text-sm" />
                <div className="mt-1 flex items-center gap-3"><Button variant="secondary">Enregistrer</Button>{tx && <span className="text-xs text-muted">Modifié le {dateFr(tx.updated_at)}</span>}</div>
              </form>) : null}
            <p className={`whitespace-pre-wrap text-sm ${edit ? "hidden print:block" : ""}`}>{tx?.body || "Néant."}</p>
          </section>);
      })}
    </>
  );
}
