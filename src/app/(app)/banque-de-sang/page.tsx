import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, todayISO } from "@/lib/format";
import { GROUPS, PRODUCT, REQ_STATUS, URGENCY } from "@/lib/blood";
import { discardUnit, receiveUnit } from "./actions";

export const metadata = { title: "Banque de sang" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "labo", "medecin", "infirmier", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const today = todayISO(), in3 = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  const [{ data: units }, { data: reqs }] = await Promise.all([
    supabase.from("blood_units").select("id, unit_number, product, abo, rh, expiry, status, source").in("status", ["disponible", "reserve"]).order("expiry"),
    supabase.from("transfusion_requests").select("id, number, product, quantity, urgency, status, requested_at, patient:patients(first_name, last_name, file_number)").in("status", ["demandee", "prete", "delivree"]).order("requested_at", { ascending: false }),
  ]);
  const avail = (units ?? []).filter((u) => u.status === "disponible" && u.expiry >= today);
  const expired = (units ?? []).filter((u) => u.status === "disponible" && u.expiry < today);
  const lab = can(staff, ["admin", "labo"]);
  const count = (p: string, g: string) => avail.filter((u) => u.product === p && `${u.abo}${u.rh}` === g).length;
  type R = { id: string; number: number; product: string; quantity: number; urgency: string; status: string; requested_at: string; patient: { first_name: string; last_name: string; file_number: string } | null };
  return (
    <>
      <PageHeader title="Banque de sang" subtitle="Stock de produits sanguins, demandes, délivrance et hémovigilance" actions={<><Link className="mr-3 text-sm font-semibold text-primary" href="/banque-de-sang/stock">Stock, seuils et commandes</Link><Link className="mr-3 text-sm font-semibold text-primary" href="/banque-de-sang/donneurs">Donneurs et collectes</Link><Link className="mr-3 text-sm font-semibold text-primary" href="/banque-de-sang/qualification">Qualification des dons</Link><Link className="mr-3 text-sm font-semibold text-primary" href="/banque-de-sang/chaine-du-froid">Chaîne du froid</Link><Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/banque-de-sang/indicateurs">Hémovigilance</Link></>} />
      {sp.erreur && <div className="mb-4"><Notice tone="danger">{sp.erreur}</Notice></div>}
      {sp.ok && <div className="mb-4"><Notice tone="ok">{sp.ok === "recue" ? "Poche enregistrée." : "Poche retirée du stock."}</Notice></div>}
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <Stat label="Poches disponibles" value={avail.length} />
        <Stat label="Périment sous 3 jours" value={avail.filter((u) => u.expiry <= in3).length} />
        <Stat label="Périmées à retirer" value={expired.length} />
        <Stat label="Demandes en cours" value={(reqs ?? []).length} hint={`${(reqs ?? []).filter((r) => r.urgency === "vitale").length} vitale(s)`} />
      </div>
      <Card title="Stock disponible par groupe" className="mb-6">
        <table className="w-full text-center text-sm" data-stock>
          <thead><tr><th className="text-left">Produit</th>{GROUPS.map((g) => <th key={g}>{g}</th>)}</tr></thead>
          <tbody>{Object.entries(PRODUCT).map(([p, l]) => (
            <tr key={p} className="border-t border-line"><td className="py-1.5 text-left">{l}</td>
              {GROUPS.map((g) => { const n = count(p, g); return <td key={g} className={n === 0 ? "text-muted" : n < 3 && p === "CGR" ? "font-bold text-warn" : "font-semibold"} data-cell={`${p}${g}`}>{n}</td>; })}</tr>
          ))}</tbody>
        </table>
      </Card>
      <Card title="Demandes en cours" className="mb-6">
        <Table head={["N°", "Demandée le", "Patient", "Produit", "Urgence", "Statut", ""]} empty="Aucune demande en cours. Une demande se fait depuis le dossier du patient (bouton « Demande de sang »).">
          {((reqs ?? []) as unknown as R[]).map((r) => (
            <tr key={r.id} data-demande={r.number}>
              <Td>{r.number}</Td><Td>{dateTimeFr(r.requested_at)}</Td><Td>{r.patient?.first_name} {r.patient?.last_name}</Td>
              <Td>{r.quantity} {r.product}</Td><Td><Badge tone={r.urgency === "vitale" ? "danger" : r.urgency === "urgente" ? "warn" : "neutral"}>{URGENCY[r.urgency]}</Badge></Td>
              <Td><Badge tone={REQ_STATUS[r.status].t}>{REQ_STATUS[r.status].l}</Badge></Td><Td><Link className="text-primary underline" href={`/banque-de-sang/demande/${r.id}`}>Ouvrir</Link></Td>
            </tr>
          ))}
        </Table>
      </Card>
      {lab && (
        <Card title="Réception d'une poche" className="mb-6">
          <form action={receiveUnit} className="flex flex-wrap items-end gap-3">
            <Field label="N° de poche"><Input name="unit_number" required placeholder="CNTS-26-004512" /></Field>
            <Field label="Produit"><Select name="product" defaultValue="CGR">{Object.entries(PRODUCT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="Groupe"><Select name="group" required defaultValue="">{["", ...GROUPS].map((g) => <option key={g} value={g}>{g || "—"}</option>)}</Select></Field>
            <Field label="Volume (ml)"><Input name="volume" type="number" className="w-24" /></Field>
            <Field label="Prélevée le"><Input name="collected_on" type="date" max={today} /></Field>
            <Field label="Péremption"><Input name="expiry" type="date" required min={today} /></Field>
            <Field label="Origine"><Select name="source" defaultValue="CNTS"><option value="CNTS">CNTS</option><option value="collecte_locale">Collecte locale</option><option value="autre">Autre</option></Select></Field>
            <Submit>Enregistrer</Submit>
          </form>
        </Card>
      )}
      <Card title="Poches en stock">
        <Table head={["N° de poche", "Produit", "Groupe", "Péremption", "État", ""]} empty="Stock vide.">
          {(units ?? []).map((u) => (
            <tr key={u.id} data-poche={u.unit_number}>
              <Td className="font-mono text-xs">{u.unit_number}</Td><Td>{u.product}</Td><Td className="font-bold">{u.abo}{u.rh}</Td>
              <Td className={u.expiry < today ? "text-danger" : u.expiry <= in3 ? "text-warn" : ""}>{dateFr(u.expiry)}</Td>
              <Td>{u.expiry < today ? <Badge tone="danger">Périmée</Badge> : u.status === "reserve" ? <Badge tone="info">Réservée</Badge> : <Badge tone="ok">Disponible</Badge>}</Td>
              <Td>{lab && u.status === "disponible" && <form action={discardUnit.bind(null, u.id)} className="flex gap-1"><input name="reason" placeholder="Motif" defaultValue={u.expiry < today ? "Péremption" : ""} className="w-28 rounded border border-line px-2 py-1 text-xs" /><Submit variant="ghost" className="px-2 py-1 text-xs">Retirer</Submit></form>}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
