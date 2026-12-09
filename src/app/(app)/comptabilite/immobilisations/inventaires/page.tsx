import Link from "next/link";
import { Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fcfa } from "@/lib/format";
import { AccountingNav } from "../../nav";
import { saveInventory } from "./actions";

export const metadata = { title: "Inventaires des immobilisations" };
const labels: Record<string, string> = { present: "Retrouvé", deplace: "Déplacé", absent: "Non retrouvé", non_applicable: "Contrôle documentaire" };
const decisions: Record<string, string> = {
  regulariser_affectation: "Régulariser l’affectation",
  recompter: "Demander un second comptage",
  examiner_sortie: "Instruire une sortie d’actif",
  maintenir: "Maintenir au registre avec justification",
};
const PAGE_SIZE = 50;

export default async function Page({ searchParams }: {
  searchParams: Promise<{ campagne?: string; page?: string; vue?: string; q?: string; erreur?: string; ok?: string }>;
}) {
  const staff = await requireRole(["admin", "comptable", "direction"]);
  const sp = await searchParams;
  const db = await createClient();
  const writable = can(staff, ["admin", "comptable"]);
  const id = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(sp.campagne ?? "") ? sp.campagne : undefined;
  const requestedPage = Number(sp.page ?? 1);
  const page = Number.isInteger(requestedPage) && requestedPage > 0 && requestedPage <= 10000 ? requestedPage : 1;
  const offset = (page - 1) * PAGE_SIZE;
  const q = (sp.q ?? "").trim().slice(0, 120);
  let linesQuery = db.from("asset_inventory_lines")
    .select("id, asset_id, asset_number, label, inventory_number, expected_location, gross_value, result, observed_location, note, decision, decision_note, decided_at, counted_by, recount_result, recount_location, recount_note, recounted_at", { count: "exact" });
  if (id) linesQuery = linesQuery.eq("campaign_id", id);
  if (sp.vue === "ecarts") linesQuery = linesQuery.in("result", ["deplace", "absent"]);
  if (sp.vue === "attente") linesQuery = linesQuery.is("result", null);
  if (q) linesQuery = linesQuery.eq("inventory_number", q);
  const [campaigns, campaign, departments, lines, pending, unresolved] = await Promise.all([
    db.from("asset_inventory_campaigns").select("id,label,opened_at,submitted_at,approved_at").order("opened_at", { ascending: false }).limit(50),
    id ? db.from("asset_inventory_campaigns").select("*").eq("id", id).maybeSingle() : { data: null, error: null },
    writable ? db.from("departments").select("id,name").order("name") : { data: [], error: null },
    id ? linesQuery.order("asset_number").order("id").range(offset, offset + PAGE_SIZE - 1) : { data: [], count: 0, error: null },
    id ? db.from("asset_inventory_lines").select("id", { head: true, count: "exact" }).eq("campaign_id", id).is("result", null) : { count: 0, error: null },
    id ? db.from("asset_inventory_lines").select("id", { head: true, count: "exact" }).eq("campaign_id", id)
      .in("result", ["deplace", "absent"]).or("decision.is.null,decision.eq.recompter") : { count: 0, error: null },
  ]);
  const selected = campaign.data;
  const url = (target: number) => `?${new URLSearchParams({ campagne: id ?? "", vue: sp.vue ?? "", q, page: String(target) })}`;
  return <>
    <PageHeader title="Inventaires des immobilisations" actions={<Link href="/comptabilite/immobilisations" className="text-primary">Registre des actifs</Link>} />
    <AccountingNav current="/comptabilite/immobilisations/inventaires" />
    {sp.ok && <Notice tone="ok">Inventaire mis à jour.</Notice>}
    {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
    {[campaigns,campaign,departments,lines,pending,unresolved].some((entry) => entry.error) && <Notice tone="danger">Certaines données d’inventaire sont indisponibles.</Notice>}
    {writable && <Card title="Ouvrir une campagne" className="mb-4">
      <form action={saveInventory} className="flex flex-wrap items-end gap-3">
        <Field label="Intitulé"><Input name="label" required minLength={3} maxLength={180} /></Field>
        <Field label="Service comptable"><Select name="department"><option value="">Tous les services</option>
          {(departments.data ?? []).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</Select></Field>
        <Submit>Ouvrir et figer la liste</Submit>
      </form>
    </Card>}
    <Card title="Campagnes récentes" className="mb-4">
      <Table head={["Campagne", "Ouverture", "État"]} empty="Aucune campagne.">
        {(campaigns.data ?? []).map((row) => <tr key={row.id}>
          <Td><Link className="text-primary underline" href={`?campagne=${row.id}`}>{row.label}</Link></Td>
          <Td>{dateTimeFr(row.opened_at)}</Td><Td>{row.approved_at ? "Visée" : row.submitted_at ? "Soumise" : "Ouverte"}</Td>
        </tr>)}
      </Table>
    </Card>
    {selected && <Card title={selected.label}>
      <p className="mb-3 text-sm">{pending.count ?? "—"} constat(s) à saisir · {selected.approved_at ? `Visée le ${dateTimeFr(selected.approved_at)}` : selected.submitted_at ? "En attente de visa" : "Comptage ouvert"}</p>
      <form className="mb-3 flex flex-wrap items-end gap-2">
        <input type="hidden" name="campagne" value={selected.id} />
        <Field label="Vue"><Select name="vue" defaultValue={sp.vue ?? ""}><option value="">Toutes les lignes</option><option value="attente">À compter</option><option value="ecarts">Écarts déclarés</option></Select></Field>
        <Field label="Code inventaire exact"><Input name="q" defaultValue={q} maxLength={120} /></Field>
        <Submit variant="secondary">Afficher</Submit>
      </form>
      {selected.submitted_at && <p className="mb-3 text-sm">{unresolved.count ?? "—"} écart(s) à arbitrer ou à recompter.</p>}
      <Table head={["Bien", "Lieu attendu", "Valeur brute à l’ouverture", "Constat"]} empty="Aucune ligne dans cette vue.">
        {(lines.data ?? []).map((row) => <tr key={row.id}>
          <Td><Link className="text-primary underline" href={`/comptabilite/immobilisations/${row.asset_id}`}>{row.asset_number} · {row.label}</Link><div>{row.inventory_number}</div></Td>
          <Td>{row.expected_location ?? "—"}</Td><Td>{fcfa(Number(row.gross_value))}</Td>
          <Td>{row.result && <p className="mb-2">{labels[row.result]}{row.observed_location && ` · ${row.observed_location}`}{row.note && ` · ${row.note}`}</p>}
            {row.recount_result && <p className="mb-2">
              Second constat {labels[row.recount_result]}{row.recount_location && ` · ${row.recount_location}`} · {row.recount_note}
            </p>}
            {writable && !selected.approved_at && row.decision === "recompter" && row.counted_by !== staff.id &&
              <form action={saveInventory} className="mb-2 flex flex-wrap gap-2">
                <input type="hidden" name="campaign" value={selected.id} /><input type="hidden" name="line" value={row.id} />
                <input type="hidden" name="step" value="recompter" />
                <Select name="result" aria-label="Résultat du second comptage" required>
                  <option value="">Second constat</option>
                  {["present", "deplace", "absent"].map((key) => <option key={key} value={key}>{labels[key]}</option>)}
                </Select>
                <Input name="location" aria-label="Lieu du second constat" placeholder="Lieu constaté" maxLength={200} />
                <Input name="note" aria-label="Justification du second constat" required minLength={5} maxLength={1000} />
                <Submit variant="secondary">Consigner le second comptage</Submit>
              </form>}
            {row.decision && <p className="mb-2">{decisions[row.decision]} · {row.decision_note}{row.decided_at && ` · ${dateTimeFr(row.decided_at)}`}</p>}
            {writable && selected.submitted_at && !selected.approved_at && ["deplace", "absent"].includes(row.result ?? "") &&
              <form action={saveInventory} className="mb-2 flex flex-wrap gap-2">
                <input type="hidden" name="campaign" value={selected.id} /><input type="hidden" name="line" value={row.id} />
                <input type="hidden" name="step" value="arbitrer" />
                <Select name="result" aria-label="Décision" required defaultValue={row.decision ?? ""}>
                  <option value="">Choisir une décision</option>
                  {Object.entries(decisions).filter(([key]) => key !== "recompter" || !row.recounted_at).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
                </Select>
                <Input name="note" aria-label="Justification de la décision" required minLength={5} maxLength={1000} defaultValue={row.decision_note ?? ""} />
                <Submit variant="secondary">Consigner la décision</Submit>
              </form>}
            {writable && !selected.submitted_at && <form action={saveInventory} className="flex flex-wrap gap-2">
              <input type="hidden" name="campaign" value={selected.id} /><input type="hidden" name="line" value={row.id} /><input type="hidden" name="step" value="compter" />
              <Select aria-label="Résultat du constat" name="result" defaultValue={row.result ?? ""} required><option value="">Constat</option>
                {Object.entries(labels).map(([value,label]) => <option key={value} value={value}>{label}</option>)}</Select>
              <Input aria-label="Lieu constaté" name="location" defaultValue={row.observed_location ?? row.expected_location ?? ""} maxLength={200} placeholder="Lieu constaté" />
              <Input aria-label="Justification" name="note" defaultValue={row.note ?? ""} maxLength={1000} placeholder="Justification" />
              <Submit variant="secondary">Consigner</Submit>
            </form>}
          </Td>
        </tr>)}
      </Table>
      <nav className="my-3 flex gap-3 text-primary" aria-label="Pagination des constats">
        {page > 1 && <Link href={url(page - 1)}>Précédente</Link>}
        {(lines.count ?? 0) > page * PAGE_SIZE && <Link href={url(page + 1)}>Suivante</Link>}
      </nav>
      {writable && !selected.approved_at && (!selected.submitted_at ? pending.count === 0 : selected.submitted_by !== staff.id && unresolved.count === 0) &&
        <form action={saveInventory}>
          <input type="hidden" name="campaign" value={selected.id} />
          <input type="hidden" name="step" value={selected.submitted_at ? "viser" : "soumettre"} />
          <Submit>{selected.submitted_at ? "Viser la campagne" : "Soumettre au visa"}</Submit>
        </form>}
    </Card>}
  </>;
}
