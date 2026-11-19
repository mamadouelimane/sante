import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { paramsOf } from "@/lib/lab";
import { cookies } from "next/headers";
import { addInstrument, addMapping, deleteMapping, newKey, toggleInstrument } from "./actions";
import { OneTimeKey } from "./key-button";

export const metadata = { title: "Automates de laboratoire" };
const MSG: Record<string, { l: string; t: "ok" | "warn" | "danger" | "neutral" }> = { integre: { l: "Intégré", t: "ok" }, partiel: { l: "Partiel", t: "warn" }, inconnu: { l: "Tube inconnu", t: "danger" }, erreur: { l: "Erreur", t: "danger" } };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "labo"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: ins }, { data: maps }, { data: tests }, { data: msgs }, { data: keyed }] = await Promise.all([
    supabase.from("lab_instruments").select("id, name, protocol, active, last_message_at").order("name"),
    supabase.from("lab_instrument_mappings").select("id, instrument_id, code, param_name, test:lab_tests(name)").order("code"),
    supabase.from("lab_tests").select("id, name, parameters").eq("active", true).order("name"),
    supabase.from("lab_instrument_messages").select("id, instrument_id, received_at, sample, order_id, status, detail").order("received_at", { ascending: false }).limit(50),
    supabase.rpc("instruments_with_key"),
  ]);
  const flash = (await cookies()).get("gs_cle_automate")?.value ?? "";
  const [flashId, flashKey] = flash.includes(":") ? [flash.slice(0, flash.indexOf(":")), flash.slice(flash.indexOf(":") + 1)] : ["", ""];
  const hasKey = new Set(((keyed ?? []) as { id: string }[]).map((x) => x.id));
  const targets = (tests ?? []).flatMap((t) => paramsOf(t.parameters).map((p) => ({ v: `${t.id}|${p.name}`, l: `${t.name} › ${p.name}` })));
  type M = { id: string; instrument_id: string; code: string; param_name: string; test: { name: string } | null };
  return (
    <>
      <PageHeader title="Automates de laboratoire" subtitle="Réception automatique des résultats (HL7 v2 ORU^R01, ASTM E1394)"
        actions={<Link className="text-sm text-primary underline" href="/labo">Retour au laboratoire</Link>} />
      {sp.erreur && <div className="mb-4"><Notice tone="danger">{sp.erreur}</Notice></div>}
      {sp.ok && <div className="mb-4"><Notice tone="ok">Enregistré.</Notice></div>}
      <Notice tone="info">
        L&apos;automate (ou son intergiciel) envoie chaque message en POST sur <code>/api/automates</code> avec l&apos;en-tête <code>X-Instrument-Key</code>.
        Le tube est reconnu par le code-barres de l&apos;étiquette imprimée au prélèvement. Les valeurs arrivent <b>non validées</b> : le biologiste les contrôle et les valide.
      </Notice>
      <Card title="Ajouter un automate" className="my-6">
        <form action={addInstrument} className="flex flex-wrap items-end gap-3">
          <Field label="Nom"><Input name="name" required placeholder="Sysmex XN-350 (hématologie)" /></Field>
          <Field label="Protocole"><Select name="protocol" defaultValue="hl7"><option value="hl7">HL7 v2 (ORU^R01)</option><option value="astm">ASTM E1394 / LIS2-A2</option></Select></Field>
          <Submit>Ajouter</Submit>
        </form>
      </Card>
      {(ins ?? []).map((i) => (
        <Card key={i.id} title={`${i.name} — ${i.protocol === "hl7" ? "HL7" : "ASTM"}`} className="mb-6">
          <div id={i.id} className="mb-3 flex flex-wrap items-center gap-2 text-sm" data-automate={i.name}>
            <Badge tone={i.active ? "ok" : "neutral"}>{i.active ? "Actif" : "Désactivé"}</Badge>
            <Badge tone={hasKey.has(i.id) ? "info" : "warn"}>{hasKey.has(i.id) ? "Clé définie" : "Pas de clé"}</Badge>
            {i.last_message_at && <span className="text-xs text-muted">Dernier message : {dateTimeFr(i.last_message_at)}</span>}
            <form><Submit variant="ghost" className="px-2 py-1 text-xs" formAction={toggleInstrument.bind(null, i.id, !i.active)}>{i.active ? "Désactiver" : "Activer"}</Submit></form>
          </div>
          {flashId === i.id && flashKey && <OneTimeKey value={flashKey} />}
          <form action={newKey.bind(null, i.id)} className="mt-2"><Submit variant="secondary" className="px-2 py-1 text-xs">{hasKey.has(i.id) ? "Nouvelle clé (l'ancienne cesse de fonctionner)" : "Générer la clé"}</Submit></form>
          <h3 className="mb-2 mt-4 text-sm font-semibold">Correspondance des codes</h3>
          <form action={addMapping.bind(null, i.id)} className="mb-3 flex flex-wrap items-end gap-2">
            <Input name="code" placeholder="Code de l'automate (ex. HGB)" className="w-48" aria-label="Code de l'automate" />
            <Select name="target" defaultValue="" aria-label="Paramètre"><option value="">Examen › paramètre…</option>{targets.map((t) => <option key={t.v} value={t.v}>{t.l}</option>)}</Select>
            <Submit variant="secondary">Relier</Submit>
          </form>
          <Table head={["Code automate", "Examen", "Paramètre", ""]} empty="Aucune correspondance : les valeurs reçues seront ignorées.">
            {((maps ?? []) as unknown as M[]).filter((m) => m.instrument_id === i.id).map((m) => (
              <tr key={m.id} data-correspondance={m.code}><Td className="font-mono">{m.code}</Td><Td>{m.test?.name}</Td><Td>{m.param_name}</Td>
                <Td><form><Submit variant="ghost" className="px-2 py-1 text-xs" formAction={deleteMapping.bind(null, m.id)}>Retirer</Submit></form></Td></tr>
            ))}
          </Table>
        </Card>
      ))}
      <Card title="Derniers messages reçus">
        <Table head={["Reçu le", "Automate", "Tube", "État", "Détail", ""]} empty="Aucun message reçu.">
          {(msgs ?? []).map((m) => (
            <tr key={m.id} data-message={m.status}>
              <Td className="text-xs">{dateTimeFr(m.received_at)}</Td><Td className="text-sm">{(ins ?? []).find((i) => i.id === m.instrument_id)?.name}</Td>
              <Td className="font-mono text-xs">{m.sample ?? "—"}</Td><Td><Badge tone={MSG[m.status].t}>{MSG[m.status].l}</Badge></Td>
              <Td className="text-xs">{m.detail}</Td><Td>{m.order_id && <Link className="text-sm text-primary underline" href={`/labo/${m.order_id}`}>Demande</Link>}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
