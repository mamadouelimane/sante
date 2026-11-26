import { Badge, Card, Field, Input, LinkButton, Notice, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { INDICATORS, INDICATOR_GROUPS, previousWeekPeriod, simrKey } from "@/lib/dhis2";
import { createApiKey, revokeApiKey, saveDhis2, sendDhis2Now } from "../actions";
import { getConnector, MODE_LABEL } from "@/lib/national";

const SUB: Record<string, [string, "ok" | "warn" | "danger" | "neutral"]> = { accepte: ["Accepté", "ok"], partiel: ["Accepté avec réserves", "warn"], rejete: ["Rejeté", "danger"], erreur: ["Erreur d'envoi", "danger"] };

export const metadata = { title: "Interopérabilité" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const staff = await getStaff();
  const supabase = await createClient();
  const [{ data: keys }, { data: maps }, { data: clinic }, { data: subs }, conn] = await Promise.all([
    supabase.from("api_clients").select("id, name, key_prefix, active, last_used_at, created_at").order("created_at", { ascending: false }),
    supabase.from("dhis2_mappings").select("indicator, data_element, category_option_combo"),
    supabase.from("clinics").select("dhis2_org_unit, facility_code").eq("id", staff.clinic_id).single(),
    supabase.from("dhis2_submissions").select("id, period, mode, trigger, status, imported, updated, ignored, conflicts, error, created_at, sender:profiles!dhis2_submissions_sent_by_fkey(full_name)").order("created_at", { ascending: false }).limit(12),
    getConnector(supabase, "dhis2"),
  ]);
  const { data: diseases } = await supabase.from("idsr_diseases").select("code, name").order("sort");
  const pw = previousWeekPeriod();
  const weekInput = `${pw.slice(0, 4)}-W${pw.slice(5).padStart(2, "0")}`;
  const map = new Map((maps ?? []).map((m) => [m.indicator, m]));
  const month = new Date(Date.now() - 15 * 86_400_000).toISOString().slice(0, 7);
  return (
    <div className="flex flex-col gap-6">
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {sp.envoi && <div data-envoi={sp.envoi}><Notice tone={sp.envoi === "accepte" ? "ok" : sp.envoi === "partiel" ? "warn" : "danger"}>Rapport DHIS2 : {SUB[sp.envoi]?.[0] ?? sp.envoi}.</Notice></div>}
      {sp.cle && (
        <Notice tone="warn">
          <b>Clé créée — copiez-la maintenant, elle ne sera plus affichée :</b>
          <code data-api-key className="mt-2 block break-all rounded bg-white p-2 font-mono text-sm">{sp.cle}</code>
        </Notice>
      )}
      <Card title="Serveur FHIR R4 (dossier patient partagé, autres structures)">
        <p className="mb-3 text-sm text-muted">
          Adresse : <code className="font-mono">/api/fhir</code> · ressources Patient (et résumé international IPS : <code className="font-mono">Patient/&#123;id&#125;/$summary</code>), Encounter, Observation (constantes et résultats de laboratoire en LOINC), MedicationRequest (ATC), Condition (CIM-10), Immunization, AllergyIntolerance, Claim (demandes de remboursement des factures prises en charge, avec leur état) ;
          registres : Organization (établissement et partenaires), Location (unités et lits libres), Practitioner (professionnels inscrits à l&apos;Ordre).
          Lecture seule, une clé par système appelant, chaque accès inscrit au journal ; le refus de partage du patient est respecté.
        </p>
        <Table head={["Système", "Clé", "Dernière utilisation", "Statut", ""]} empty="Aucune clé.">
          {(keys ?? []).map((k) => (
            <tr key={k.id}>
              <Td className="font-medium">{k.name}</Td><Td className="font-mono text-xs">{k.key_prefix}…</Td>
              <Td>{k.last_used_at ? dateTimeFr(k.last_used_at) : "Jamais"}</Td>
              <Td>{k.active ? <Badge tone="ok">Active</Badge> : <Badge>Révoquée</Badge>}</Td>
              <Td>{k.active && <form action={revokeApiKey.bind(null, k.id)}><Submit variant="ghost" className="px-2 py-1 text-xs">Révoquer</Submit></form>}</Td>
            </tr>
          ))}
        </Table>
        <form action={createApiKey} className="mt-4 flex items-end gap-3">
          <Field label="Nouveau système autorisé" className="flex-1"><Input name="name" placeholder="Dossier patient partagé (ministère)" required /></Field>
          <Submit>Créer une clé</Submit>
        </form>
      </Card>
      <Card title="Rapport mensuel DHIS2 (entrepôt national EDS-SN)">
        <div className="mb-4 flex flex-wrap gap-2">
          <LinkButton prefetch={false} variant="secondary" href={`/rapports/dhis2?mois=${month}`}>Télécharger {month} (JSON DHIS2)</LinkButton>
          <LinkButton prefetch={false} variant="secondary" href={`/rapports/dhis2?mois=${month}&format=csv`}>Télécharger {month} (CSV)</LinkButton>
        </div>
        <div className="mb-4 rounded-lg border border-line p-4" data-dhis2-auto>
          <p className="mb-3 text-sm">
            Envoi automatique : <b>{conn.mode === "desactive" ? "désactivé" : `le 5 de chaque mois pour le mois écoulé, et chaque lundi pour la semaine SIMR écoulée (${MODE_LABEL[conn.mode].toLowerCase()})`}</b>.
            Le mode se règle dans Paramètres, Connecteurs nationaux. Un mois déjà accepté n&apos;est pas renvoyé automatiquement.
          </p>
          {(staff.role === "admin" || staff.role === "direction") && conn.mode !== "desactive" && (
            <div className="flex flex-wrap gap-6">
              <form action={sendDhis2Now} className="flex items-end gap-3">
                <Field label="Rapport mensuel"><Input name="mois" type="month" defaultValue={month} /></Field>
                <Submit data-send-dhis2>Envoyer maintenant</Submit>
              </form>
              <form action={sendDhis2Now} className="flex items-end gap-3">
                <Field label="Rapport hebdomadaire SIMR"><Input name="semaine" type="week" defaultValue={weekInput} /></Field>
                <Submit data-send-dhis2-semaine>Envoyer la semaine</Submit>
              </form>
            </div>)}
          <div className="mt-4">
            <Table head={["Période", "Déclenchement", "Résultat", "Valeurs", "Détail"]} empty="Aucun envoi pour l'instant.">
              {(subs ?? []).map((x) => (
                <tr key={x.id} data-submission={x.period}>
                  <Td className="font-mono">{x.period.includes("W") ? `${x.period.slice(0, 4)} semaine ${x.period.slice(5)}` : `${x.period.slice(0, 4)}-${x.period.slice(4)}`}</Td>
                  <Td className="text-sm">{x.trigger === "auto" ? "Automatique" : `Manuel — ${(x.sender as unknown as { full_name: string } | null)?.full_name ?? ""}`}<div className="text-xs text-muted">{dateTimeFr(x.created_at)} · {MODE_LABEL[x.mode]}</div></Td>
                  <Td><Badge tone={SUB[x.status][1]}>{SUB[x.status][0]}</Badge></Td>
                  <Td className="text-sm">{x.imported} importée(s), {x.updated} mise(s) à jour, {x.ignored} ignorée(s)</Td>
                  <Td className="text-xs">{x.error ?? ((x.conflicts as { value: string }[]).slice(0, 3).map((c) => c.value).join(" ; ") || "—")}</Td>
                </tr>))}
            </Table>
          </div>
        </div>
        <form action={saveDhis2} className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Code de l'unité d'organisation DHIS2 (orgUnit)"><Input name="org_unit" defaultValue={clinic?.dhis2_org_unit ?? ""} placeholder="ex. Ab12CdEfGhI" /></Field>
            <Field label="Code de l'établissement (carte sanitaire)"><Input name="facility_code" defaultValue={clinic?.facility_code ?? ""} /></Field>
          </div>
          {INDICATOR_GROUPS.map((g) => (
            <div key={g} data-dhis2-group={g}>
              <h3 className="mb-2 text-sm font-semibold">{g} <span className="font-normal text-muted">(mensuel)</span></h3>
              <Table head={["Indicateur", "Élément de données DHIS2 (UID)", "Combinaison de catégories (facultatif)"]}>
                {INDICATORS.filter((i) => i.group === g).map((i) => (
                  <tr key={i.key}>
                    <Td>{i.label}</Td>
                    <Td><Input name={`de_${i.key}`} defaultValue={map.get(i.key)?.data_element ?? ""} /></Td>
                    <Td><Input name={`coc_${i.key}`} defaultValue={map.get(i.key)?.category_option_combo ?? ""} /></Td>
                  </tr>
                ))}
              </Table>
            </div>
          ))}
          <details className="rounded-lg border border-line p-4" data-dhis2-simr>
            <summary className="cursor-pointer text-sm font-semibold">Surveillance SIMR <span className="font-normal text-muted">(hebdomadaire : cas et décès par maladie à déclaration obligatoire)</span></summary>
            <div className="mt-3">
              <Table head={["Maladie", "Cas : élément de données (UID)", "Décès : élément de données (UID)"]}>
                {(diseases ?? []).map((d) => (
                  <tr key={d.code}>
                    <Td>{d.name}</Td>
                    <Td><Input name={`de_${simrKey(d.code, "cas")}`} defaultValue={map.get(simrKey(d.code, "cas"))?.data_element ?? ""} /></Td>
                    <Td><Input name={`de_${simrKey(d.code, "deces")}`} defaultValue={map.get(simrKey(d.code, "deces"))?.data_element ?? ""} /></Td>
                  </tr>
                ))}
              </Table>
            </div>
          </details>
          <div><Submit>Enregistrer la correspondance</Submit></div>
        </form>
      </Card>
    </div>
  );
}
