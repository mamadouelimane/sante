import { Badge, Card, Field, Input, Notice, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { EVENT_LABEL, HIE_STATUS, OPENHIM_AUTH_ENV, getHie, mediatorConfig } from "@/lib/openhim";
import { MODE_LABEL } from "@/lib/national";
import { backfill, retry, saveHie, sendNow } from "./actions";

export const metadata = { title: "OpenHIM — couche d'interopérabilité nationale" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const c = await getHie(supabase);
  const [{ data: items }, { data: counts }, { data: clinic }] = await Promise.all([
    supabase.from("hie_outbox").select("id, event, status, attempts, http_status, last_error, transaction_id, created_at, sent_at, next_try_at, patient:patients(first_name, last_name, file_number)").order("created_at", { ascending: false }).limit(100),
    supabase.from("hie_outbox").select("status"),
    supabase.from("clinics").select("name").single(),
  ]);
  const n = (s: string) => (counts ?? []).filter((x) => x.status === s).length;
  const auth = !!process.env[OPENHIM_AUTH_ENV];
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "https://gravity-sante.vercel.app";
  return (
    <div className="flex flex-col gap-6">
      {sp.ok === "enregistre" && <Notice tone="ok">Raccordement enregistré.</Notice>}
      {sp.ok === "envoi" && <Notice tone="ok">Envoi terminé : {sp.e} envoyé(s), {sp.s} simulé(s), {sp.x} échec(s).</Notice>}
      {sp.ok === "relance" && <Notice tone="ok">Envoi remis en file.</Notice>}
      {sp.ok === "historique" && <Notice tone="ok">{sp.n} identité(s) de patients consentants mises en file.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Notice tone="info">
        OpenHIM est la couche d&apos;interopérabilité de l&apos;architecture OpenHIE : elle reçoit les échanges des établissements, les authentifie, les journalise et les achemine vers
        les registres nationaux (dossier partagé, registre des patients, entrepôt de données). Seuls les patients qui ont <b>accepté le partage</b> sont transmis.
      </Notice>
      <div className="grid gap-4 sm:grid-cols-4" data-hie-stats>
        <Stat label="En attente" value={n("en_attente")} />
        <Stat label="Envoyés" value={n("envoye")} hint={n("simule") ? `${n("simule")} simulés` : undefined} />
        <Stat label="En échec (nouvel essai prévu)" value={n("echec")} />
        <Stat label="Abandonnés" value={n("abandonne")} />
      </div>
      <Card title="Raccordement">
        <div className="mb-3 flex flex-wrap gap-2 text-sm" data-hie-mode={c.mode}>
          <Badge tone={c.mode === "api" ? "ok" : c.mode === "simulation" ? "info" : "neutral"}>{c.mode === "api" ? "OpenHIM (envoi réel)" : MODE_LABEL[c.mode]}</Badge>
          <Badge tone={auth ? "ok" : "neutral"}>Identifiants {OPENHIM_AUTH_ENV} {auth ? "présents" : "absents"}</Badge>
        </div>
        <form action={saveHie} className="grid gap-3 sm:grid-cols-4" data-hie-form>
          <Field label="Mode"><Select name="mode" defaultValue={c.mode}><option value="desactive">Désactivé</option><option value="simulation">Simulation (rien ne sort)</option><option value="api">Envoi réel à OpenHIM</option></Select></Field>
          <Field label="Adresse du serveur OpenHIM" className="sm:col-span-2"><Input name="endpoint" type="url" placeholder="https://openhim.sante.gouv.sn:5000" defaultValue={c.endpoint ?? ""} /></Field>
          <Field label="Délai d'attente (s)"><Input name="timeout_s" type="number" min={1} max={30} defaultValue={c.timeout_ms / 1000} /></Field>
          <p className="font-mono text-xs text-muted sm:col-span-4">POST {"{adresse}"}/fhir — Bundle FHIR R4 « transaction » (Patient, Organization, Encounter, Condition) — authentification Basic du client OpenHIM « {OPENHIM_AUTH_ENV}=client:motdepasse » (variable du serveur, jamais en base) — nouvel essai jusqu&apos;à 6 fois, délai croissant.</p>
          <div className="flex flex-wrap gap-2 sm:col-span-4"><Submit>Enregistrer</Submit></div>
        </form>
        <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
          <form action={sendNow}><Submit variant="secondary">Envoyer maintenant</Submit></form>
          <form action={backfill}><Submit variant="secondary">Mettre en file l&apos;historique des patients consentants</Submit></form>
        </div>
      </Card>
      <Card title="Journal des envois">
        <Table head={["Créé le", "Événement", "Patient", "État", "Transaction OpenHIM", ""]} empty="Aucun envoi.">
          {((items ?? []) as unknown as { id: string; event: string; status: string; attempts: number; http_status: number | null; last_error: string | null; transaction_id: string | null; created_at: string; sent_at: string | null; next_try_at: string; patient: { first_name: string; last_name: string; file_number: string } | null }[]).map((i) => (
            <tr key={i.id} data-envoi={`${i.event}|${i.patient?.file_number}`}>
              <Td className="text-xs">{dateTimeFr(i.created_at)}</Td><Td className="text-sm">{EVENT_LABEL[i.event]}</Td>
              <Td>{fullName(i.patient)} <span className="text-xs text-muted">{i.patient?.file_number}</span></Td>
              <Td><Badge tone={HIE_STATUS[i.status].tone}>{HIE_STATUS[i.status].label}</Badge>{i.attempts > 0 && <span className="ml-1 text-xs text-muted">{i.attempts} essai(s)</span>}
                {i.last_error && <div className="text-xs text-danger">{i.last_error}</div>}
                {i.status === "echec" && <div className="text-xs text-muted">prochain essai {dateTimeFr(i.next_try_at)}</div>}</Td>
              <Td className="font-mono text-xs">{i.transaction_id ?? "—"}{i.sent_at && <div className="font-sans text-muted">{dateTimeFr(i.sent_at)}</div>}</Td>
              <Td>{(i.status === "echec" || i.status === "abandonne") && <form action={retry.bind(null, i.id)}><button className="text-sm text-primary underline">Relancer</button></form>}</Td>
            </tr>
          ))}
        </Table>
      </Card>
      <Card title="Configuration du médiateur (à importer dans la console OpenHIM)">
        <p className="mb-2 text-sm text-muted">Pour que les autres systèmes nationaux interrogent l&apos;API FHIR de l&apos;établissement à travers OpenHIM, l&apos;équipe nationale crée ce canal :</p>
        <pre className="max-h-72 overflow-auto rounded-lg bg-ink/5 p-3 text-xs" data-mediateur>{JSON.stringify(mediatorConfig(base, clinic?.name ?? ""), null, 2)}</pre>
      </Card>
    </div>
  );
}
