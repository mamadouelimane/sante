import Link from "next/link";
import { Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { ACT_CATEGORY, SOURCE, type Act } from "@/lib/acts";
import { billPending, saveAct, seedActs } from "../actions";

export const metadata = { title: "À facturer" };
export const dynamic = "force-dynamic";
type P = { patient_id: string; file_number: string; full_name: string; items: number; amount: number; oldest: string };
type U = { kind: string; ref_id: string; label: string; quantity: number; unit_price: number; done_at: string; source: string };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "accueil", "caisse", "comptable", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const catalogue = sp.vue === "catalogue";
  // période (7, 30 ou 120 jours) et pages de 100 patients : le calcul et la page restent rapides même avec un gros arriéré
  const days = [7, 30, 120].includes(Number(sp.jours)) ? Number(sp.jours) : 30;
  const PAGE = 100, page = Math.max(1, Number(sp.page) || 1);
  const [{ data: pats }, { data: acts }] = await Promise.all([
    catalogue ? Promise.resolve({ data: [] }) : supabase.rpc("unbilled_patients", { p_days: days }),
    supabase.from("billable_acts").select("*").order("category").order("label"),
  ]);
  // recherche par nom ou numéro de dossier (le patient qui se présente au guichet, quel que soit son rang dans la liste)
  const term = (sp.q ?? "").trim().toLowerCase();
  const all = (pats ?? []) as P[];
  const list = term ? all.filter((p) => p.full_name.toLowerCase().includes(term) || p.file_number.toLowerCase().includes(term)) : all;
  const open = sp.patient ? ((await supabase.rpc("unbilled_items", { p_patient: sp.patient, p_admission: null })).data ?? []) as U[] : [];
  const bill = can(staff, ["admin", "accueil", "caisse"]);
  const editCat = can(staff, ["admin", "caisse", "comptable", "direction"]);
  const total = list.reduce((s, p) => s + Number(p.amount), 0);
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const shown = list.slice((page - 1) * PAGE, page * PAGE);
  const q = (o: Record<string, string | number>) => `/factures/a-facturer?${new URLSearchParams(Object.entries({ jours: days, ...(term ? { q: sp.q ?? "" } : {}), ...o }).map(([k, v]) => [k, String(v)])).toString()}`;
  return (
    <>
      <PageHeader title="À facturer" subtitle="Analyses, imagerie, interventions et actes réalisés en soins externes qui ne figurent encore sur aucune facture. Les séjours se facturent depuis l'hospitalisation."
        actions={<Link className="text-sm text-primary" href="/factures">Factures</Link>} />
      <div className="mb-4 flex gap-2 text-sm">
        <Link href="/factures/a-facturer" className={`rounded-full px-3 py-1 font-semibold ${!catalogue ? "bg-primary text-white" : "border border-line"}`}>Reste à facturer</Link>
        <Link href="/factures/a-facturer?vue=catalogue" className={`rounded-full px-3 py-1 font-semibold ${catalogue ? "bg-primary text-white" : "border border-line"}`}>Catalogue des actes</Link>
      </div>
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {!catalogue ? (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm" data-total>{list.length} patient(s) · {fcfa(total)} non facturés sur les {days} derniers jours{term ? ` (recherche : « ${sp.q} »)` : ""}</p>
            <form className="flex items-center gap-1" role="search" data-recherche-a-facturer>
              <input type="hidden" name="jours" value={days} />
              <Input name="q" defaultValue={sp.q ?? ""} placeholder="Nom ou n° de dossier" aria-label="Rechercher un patient à facturer" className="w-56" />
              <Submit variant="secondary" pendingText="…">Rechercher</Submit>
            </form>
            <nav className="flex gap-1 text-sm" aria-label="Période" data-periode>
              {[7, 30, 120].map((d) => <Link key={d} href={q({ jours: d })} className={`rounded-full border px-3 py-1 ${d === days ? "border-primary bg-primary-soft font-semibold text-primary" : "border-line"}`}>{d} jours</Link>)}
            </nav>
          </div>
          <Table head={["Patient", "Éléments", "Montant", "Depuis le", ""]} empty="Tout est facturé.">
            {shown.map((p) => (
              <tr key={p.patient_id} data-a-facturer={p.file_number}>
                <Td><Link className="font-semibold text-primary" href={q({ page, patient: p.patient_id })}>{p.full_name}</Link> <span className="text-xs text-muted">{p.file_number}</span></Td>
                <Td>{p.items}</Td><Td>{fcfa(Number(p.amount))}</Td><Td>{dateFr(p.oldest)}</Td>
                <Td>{bill && <form action={billPending.bind(null, p.patient_id, "/factures/a-facturer")}><Submit variant="secondary" pendingText="…">Facturer</Submit></form>}</Td>
              </tr>
            ))}
          </Table>
          {pages > 1 && (
            <nav className="mt-3 flex flex-wrap items-center gap-2 text-sm" aria-label="Pages" data-pages>
              {page > 1 && <Link href={q({ page: page - 1 })} className="rounded-lg border border-line px-3 py-1">Précédents</Link>}
              <span className="text-muted">Patients {(page - 1) * PAGE + 1} à {Math.min(page * PAGE, list.length)} sur {list.length}</span>
              {page < pages && <Link href={q({ page: page + 1 })} className="rounded-lg border border-line px-3 py-1">Suivants</Link>}
            </nav>
          )}
          {sp.patient && (
            <Card title="Détail" className="mt-6">
              <Table head={["Date", "Origine", "Élément", "Qté", "Prix"]} empty="Rien à facturer.">
                {open.map((u) => <tr key={u.ref_id} data-element={u.source}><Td>{dateFr(u.done_at)}</Td><Td>{SOURCE[u.source]}</Td><Td>{u.label}</Td><Td>{u.quantity}</Td><Td>{fcfa(u.unit_price * u.quantity)}</Td></tr>)}
              </Table>
            </Card>
          )}
        </>
      ) : (
        <>
          {(acts ?? []).length === 0 && editCat && (
            <Card title="Catalogue des actes">
              <p className="mb-3 text-sm">Aucun acte. Créez le catalogue de base (soins, bloc, kinésithérapie, réanimation, nutrition) : les prix sont indicatifs, à ajuster.</p>
              <form action={seedActs}><Submit>Créer le catalogue de base</Submit></form>
            </Card>
          )}
          {(acts ?? []).length > 0 && (
            <Table head={["Code", "Acte", "Catégorie", "Prix", "État"]}>
              {((acts ?? []) as Act[]).map((a) => <tr key={a.id} data-acte={a.code}><Td className="font-mono">{a.code}</Td><Td>{a.label}</Td><Td>{ACT_CATEGORY[a.category]}</Td><Td>{fcfa(a.price)}</Td><Td>{a.active ? "Actif" : "Inactif"}</Td></tr>)}
            </Table>
          )}
          {editCat && (
            <Card title="Ajouter ou modifier un acte" className="mt-6">
              <form action={saveAct} className="grid gap-3 sm:grid-cols-6" data-form-acte>
                <Field label="Code"><Input name="code" required placeholder="PANS" /></Field>
                <Field label="Libellé" className="sm:col-span-2"><Input name="label" required /></Field>
                <Field label="Catégorie"><Select name="category" defaultValue="soins">{Object.entries(ACT_CATEGORY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
                <Field label="Prix (FCFA)"><Input name="price" inputMode="numeric" required /></Field>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" value="0" /> Désactiver</label>
                <div className="sm:col-span-6"><Submit variant="secondary">Enregistrer</Submit></div>
              </form>
              <p className="mt-2 text-xs text-muted">Un code existant est mis à jour. Le prix est figé sur chaque acte au moment où il est réalisé.</p>
            </Card>
          )}
        </>
      )}
    </>
  );
}
