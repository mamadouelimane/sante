import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, todayISO } from "@/lib/format";
import { HOLDER } from "@/lib/surete";
import { SureteNav } from "../nav";
import { addBadge, addZone, logAccess, setBadgeStatus } from "../actions";

export const metadata = { title: "Zones, badges et accès" };
type B = { id: string; number: string; holder_name: string; holder_kind: string; zone_ids: string[]; valid_until: string | null; status: string };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "technique", "accueil"]);
  const sp = await searchParams;
  const mgr = can(staff, ["admin", "direction", "technique"]);
  const supabase = await createClient();
  const today = todayISO();
  const [{ data: zones }, { data: badges }, { data: log }] = await Promise.all([
    supabase.from("access_zones").select("id, name, restricted, notes").order("name"),
    supabase.from("access_badges").select("id, number, holder_name, holder_kind, zone_ids, valid_until, status").order("number").limit(sp.q ? 500 : 60).ilike("holder_name", `%${sp.q ?? ""}%`),
    supabase.from("zone_access_log").select("id, at, person, direction, reason, authorized, zone:access_zones(name), badge:access_badges(number)").order("at", { ascending: false }).limit(40),
  ]);
  const zs = zones ?? [];
  const Z = new Map(zs.map((z) => [z.id, z.name]));
  const bs = (badges ?? []) as B[];
  return (
    <>
      <PageHeader title="Zones à accès restreint, badges et registre des accès" subtitle="Le poste de garde saisit chaque passage ; l'autorisation se lit sur le badge (actif, valide, zone autorisée)" />
      <SureteNav current="/surete/acces" />
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.refus && <Notice tone="danger"><span data-refus>Accès non autorisé : passage consigné comme refusé. Prévenez le responsable de la zone.</span></Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Card title="Registre des accès" className="mb-6">
        <form action={logAccess} className="mb-3 flex flex-wrap items-end gap-2" data-form-acces>
          <Field label="Zone"><Select name="zone_id">{zs.map((z) => <option key={z.id} value={z.id}>{z.name}{z.restricted ? " (restreinte)" : ""}</option>)}</Select></Field>
          <Field label="N° de badge"><Input name="badge" /></Field><Field label="ou personne sans badge"><Input name="person" /></Field>
          <Field label="Sens"><Select name="direction"><option value="entree">Entrée</option><option value="sortie">Sortie</option></Select></Field><Field label="Motif"><Input name="reason" /></Field><Button>Consigner</Button>
        </form>
        <Table head={["Heure", "Zone", "Personne", "Badge", "Sens", "Motif", ""]}>
          {((log ?? []) as unknown as { id: string; at: string; person: string; direction: string; reason: string | null; authorized: boolean; zone: { name: string }; badge: { number: string } | null }[]).map((l) => (
            <tr key={l.id} data-passage={l.person}><Td className="text-sm">{dateTimeFr(l.at)}</Td><Td className="text-sm">{l.zone.name}</Td><Td>{l.person}</Td><Td className="text-sm">{l.badge?.number ?? "—"}</Td><Td className="text-sm">{l.direction === "entree" ? "Entrée" : "Sortie"}</Td><Td className="text-sm">{l.reason}</Td><Td><Badge tone={l.authorized ? "ok" : "danger"}>{l.authorized ? "Autorisé" : "Non autorisé"}</Badge></Td></tr>))}
        </Table>
      </Card>
      <Card title="Badges" className="mb-6">
        <form className="mb-3"><Input name="q" defaultValue={sp.q ?? ""} placeholder="Rechercher un titulaire" /></form>
        <Table head={["N°", "Titulaire", "Catégorie", "Zones autorisées", "Validité", "État", ""]}>
          {bs.map((b) => { const expired = b.valid_until && b.valid_until < today; return (
            <tr key={b.id} data-badge={b.number}><Td className="font-mono text-sm">{b.number}</Td><Td>{b.holder_name}</Td><Td className="text-sm">{HOLDER[b.holder_kind]}</Td><Td className="text-xs">{b.zone_ids.map((z) => Z.get(z)).join(", ") || "—"}</Td>
              <Td className="text-sm">{b.valid_until ? dateFr(b.valid_until) : "permanent"}</Td><Td><Badge tone={b.status === "actif" && !expired ? "ok" : "danger"}>{b.status === "actif" ? (expired ? "Expiré" : "Actif") : b.status === "perdu" ? "Perdu" : "Désactivé"}</Badge></Td>
              <Td>{mgr && b.status === "actif" && <span className="flex gap-2"><form action={setBadgeStatus.bind(null, b.id, "perdu")}><button className="text-xs text-primary underline">Perdu</button></form><form action={setBadgeStatus.bind(null, b.id, "desactive")}><button className="text-xs text-muted underline">Désactiver</button></form></span>}</Td></tr>); })}
        </Table>
        {mgr && <form action={addBadge} className="mt-3 grid gap-2 sm:grid-cols-5" data-form-badge>
          <Field label="N° de badge"><Input name="number" required /></Field><Field label="Titulaire"><Input name="holder_name" required /></Field>
          <Field label="Catégorie"><Select name="holder_kind">{Object.entries(HOLDER).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field><Field label="Valable jusqu'au"><Input name="valid_until" type="date" /></Field>
          <fieldset className="text-sm"><legend className="font-medium">Zones</legend>{zs.filter((z) => z.restricted).map((z) => <label key={z.id} className="block"><input type="checkbox" name="zone_ids" value={z.id} /> {z.name}</label>)}</fieldset>
          <div><Button>Créer le badge</Button></div></form>}
      </Card>
      <Card title="Zones">
        <ul className="mb-3 text-sm" data-zones>{zs.map((z) => <li key={z.id}>{z.name} {z.restricted ? <Badge tone="warn">Accès restreint</Badge> : <Badge tone="neutral">Libre</Badge>} {z.notes ? `· ${z.notes}` : ""}</li>)}</ul>
        {mgr && <form action={addZone} className="flex flex-wrap items-end gap-2" data-form-zone><Field label="Zone"><Input name="name" required /></Field><Field label="Remarque"><Input name="notes" /></Field><label className="text-sm"><input type="checkbox" name="restricted" defaultChecked /> Accès restreint</label><Button variant="secondary">Ajouter</Button></form>}
      </Card>
    </>
  );
}
