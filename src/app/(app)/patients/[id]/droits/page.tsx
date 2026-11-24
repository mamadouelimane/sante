import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fullName } from "@/lib/format";
import { rightsState } from "@/lib/refs";
import { COVERAGE_RESULT, MODE_LABEL, REGISTRY_ACTION, REGISTRY_STATUS, getConnector, identityGaps, type LocalPatient, type RegistryIdentity } from "@/lib/national";
import { checkCoverage, linkNational, manualCoverage, publishRegistry, searchRegistry, sendToDpp, unlinkNational } from "./actions";

export const metadata = { title: "Droits et identité nationale" };

const VERIF: Record<string, [string, "ok" | "danger" | "warn" | "info"]> = {
  ouverts: ["Droits ouverts : la couverture du dossier a été mise à jour.", "ok"],
  fermes: ["Droits fermés : le patient est facturé sans prise en charge tant qu'il n'a pas régularisé sa situation.", "danger"],
  inconnu: ["Bénéficiaire inconnu de l'organisme : vérifiez le numéro d'adhérent ou demandez l'attestation.", "warn"],
  erreur: ["Le service national n'a pas répondu : réessayez plus tard ou saisissez l'attestation présentée par le patient.", "warn"],
  manuel: ["Attestation enregistrée : la couverture du dossier a été mise à jour.", "ok"],
};
const REG: Record<string, [string, "ok" | "warn" | "info"]> = {
  rattache: ["Dossier rattaché au registre national.", "ok"],
  cree: ["Identité créée au registre national et rattachée au dossier.", "ok"],
  detache: ["Identifiant national détaché du dossier.", "info"],
  introuvable: ["Patient introuvable au registre national : vous pouvez créer son identité nationale.", "warn"],
};

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const staff = await getStaff();
  if (!can(staff, ["admin", "accueil", "caisse", "medecin", "infirmier", "direction"])) notFound();
  const supabase = await createClient();
  const { data: p } = await supabase.from("patients").select("id, first_name, last_name, sex, birth_date, phone, address, nin, file_number, updated_at, payer_id, coverage_rate, member_number, rights_until, national_id, national_linked_at").eq("id", id).maybeSingle();
  if (!p) notFound();
  const [{ data: payers }, { data: checks }, { data: dpp }, { data: exchanges }, csu, reg, found] = await Promise.all([
    supabase.from("payers").select("id, name, kind, rate").eq("active", true).order("name"),
    supabase.from("coverage_checks").select("id, mode, result, rate, rights_until, regime, reference, error, response_ms, checked_at, payer:payers(name), by:profiles!coverage_checks_checked_by_fkey(full_name)").eq("patient_id", id).order("checked_at", { ascending: false }).limit(20),
    supabase.from("dpp_submissions").select("id, status, mode, reference, error, created_at, by:profiles!dpp_submissions_sent_by_fkey(full_name)").eq("patient_id", id).order("created_at", { ascending: false }).limit(10),
    supabase.from("registry_exchanges").select("id, action, mode, status, national_id, error, done_at, by:profiles!registry_exchanges_done_by_fkey(full_name)").eq("patient_id", id).order("done_at", { ascending: false }).limit(20),
    getConnector(supabase, "csu"),
    getConnector(supabase, "registre_patients"),
    sp.recherche ? supabase.from("registry_exchanges").select("detail").eq("id", sp.recherche).eq("patient_id", id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  type Check = { id: string; mode: string; result: string; rate: number | null; rights_until: string | null; regime: string | null; reference: string | null; error: string | null; response_ms: number | null; checked_at: string; payer: { name: string } | null; by: { full_name: string } | null };
  type Ex = { id: string; action: string; mode: string; status: string; national_id: string | null; error: string | null; done_at: string; by: { full_name: string } | null };
  const candidates = ((found.data?.detail as { candidats?: RegistryIdentity[] } | null)?.candidats ?? []);
  const rights = rightsState(p);
  const payerName = (payers ?? []).find((x) => x.id === p.payer_id)?.name;
  const lastCheck = ((checks ?? []) as unknown as Check[]).find((c) => c.result === "ouverts" || c.result === "fermes");
  const writeCov = can(staff, ["admin", "accueil", "caisse", "medecin", "infirmier"]);
  const writeReg = can(staff, ["admin", "accueil", "medecin"]);
  const v = sp.verif ? VERIF[sp.verif] : null;
  const r = sp.registre ? REG[sp.registre] : null;
  const local = p as unknown as LocalPatient;

  return (
    <>
      <PageHeader title="Droits et identité nationale" subtitle={`${fullName(p)} · ${p.file_number}${p.nin ? ` · NIN ${p.nin}` : ""}`} actions={<Link className="text-sm text-primary" href={`/patients/${id}`}>Dossier patient</Link>} />
      {v && <Notice tone={v[1]}>{v[0]}</Notice>}
      {r && <Notice tone={r[1]}>{r[0]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {sp.dpp && <div data-dpp-result={sp.dpp}><Notice tone={sp.dpp === "accepte" ? "ok" : "danger"}>{sp.dpp === "accepte" ? "Synthèse déposée dans le dossier patient partagé." : "Le dossier partagé a refusé le document : voir le détail ci-dessous."}</Notice></div>}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Couverture maladie">
          <div className="mb-4 flex flex-wrap gap-2 text-sm" data-couverture>
            {rights === "ouverts" && <Badge tone="ok">Pris en charge {p.coverage_rate} % · {payerName}{p.rights_until ? ` · jusqu'au ${dateFr(p.rights_until)}` : ""}</Badge>}
            {rights === "expires" && <Badge tone="danger">Droits expirés le {dateFr(p.rights_until)} · {payerName}</Badge>}
            {rights === "aucun" && <Badge>Sans prise en charge</Badge>}
            {lastCheck ? <Badge tone="info">Vérifié le {dateTimeFr(lastCheck.checked_at)} ({MODE_LABEL[lastCheck.mode]})</Badge> : <Badge tone="warn">Jamais vérifié</Badge>}
          </div>
          {writeCov && (
            <form action={checkCoverage.bind(null, id)} className="grid gap-3 sm:grid-cols-2">
              <Field label="Organisme"><Select name="payer_id" defaultValue={p.payer_id ?? (payers ?? []).find((x) => x.kind === "csu")?.id ?? ""} required>
                <option value="">—</option>{(payers ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
              <Field label="N° d'adhérent / d'immatriculation"><Input name="member_number" defaultValue={p.member_number ?? ""} /></Field>
              <Field label="NIN (carte d'identité CEDEAO)"><Input name="nin" inputMode="numeric" defaultValue={p.nin ?? ""} /></Field>
              <div className="flex items-end"><Submit disabled={csu.mode === "desactive"} pendingText="Interrogation…">Vérifier les droits</Submit></div>
              <p className="text-xs text-muted sm:col-span-2">
                {csu.mode === "simulation" && <>Mode <b>simulation</b> : la réponse est calculée sur place, aucune donnée ne quitte l&apos;établissement (les numéros terminés par 0 donnent des droits fermés).</>}
                {csu.mode === "api" && <>Interrogation du service national de l&apos;Agence CSU. La réponse met à jour le taux et la date de fin de droits du dossier.</>}
                {csu.mode === "desactive" && <>Vérification en ligne désactivée : enregistrez l&apos;attestation présentée par le patient.</>}
              </p>
            </form>
          )}
          {can(staff, ["admin", "accueil", "caisse"]) && (
            <details className="mt-4 rounded-lg border border-line p-3" open={csu.mode === "desactive"}>
              <summary className="cursor-pointer text-sm font-semibold">Saisir une attestation papier (service indisponible)</summary>
              <form action={manualCoverage.bind(null, id)} className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label="Organisme"><Select name="payer_id" defaultValue={p.payer_id ?? ""} required><option value="">—</option>{(payers ?? []).map((x) => <option key={x.id} value={x.id}>{x.name} ({x.rate} %)</option>)}</Select></Field>
                <Field label="Taux de prise en charge (%)"><Input name="rate" type="number" min={0} max={100} defaultValue={p.coverage_rate || 80} required /></Field>
                <Field label="N° d'adhérent"><Input name="member_number" defaultValue={p.member_number ?? ""} /></Field>
                <Field label="Fin de droits"><Input name="rights_until" type="date" required /></Field>
                <Field label="Référence de l'attestation" className="sm:col-span-2"><Input name="reference" placeholder="N° de la carte ou de l'attestation, mutuelle émettrice" required /></Field>
                <div><Submit variant="secondary">Enregistrer l&apos;attestation</Submit></div>
              </form>
            </details>
          )}
        </Card>

        <Card title="Registre national des patients">
          <div className="mb-4 text-sm" data-identifiant-national>
            {p.national_id
              ? <p>Identifiant national : <b className="font-mono">{p.national_id}</b> <span className="text-muted">· rattaché le {dateFr(p.national_linked_at)}</span></p>
              : <p className="text-muted">Dossier non rattaché au registre national : les autres établissements ne peuvent pas retrouver ce patient dans le dossier patient partagé.</p>}
            <p className="mt-1 text-xs text-muted">Connecteur : {MODE_LABEL[reg.mode]}{reg.mode === "simulation" ? " — l'identifiant est calculé sur place à partir du NIN, rien n'est transmis." : ""}</p>
          </div>
          {writeReg && !p.national_id && candidates.length === 0 && (
            <div className="flex flex-wrap gap-2">
              <form action={searchRegistry.bind(null, id)}><Submit disabled={reg.mode === "desactive"} pendingText="Recherche…">Rechercher au registre</Submit></form>
              {sp.registre === "introuvable" && <form action={publishRegistry.bind(null, id)}><Submit variant="secondary" pendingText="Création…">Créer l&apos;identité nationale</Submit></form>}
            </div>
          )}
          {writeReg && !p.national_id && candidates.length > 0 && (
            <div className="flex flex-col gap-3">
              <p className="text-sm font-semibold">{candidates.length > 1 ? `${candidates.length} personnes correspondent :` : "Personne trouvée au registre :"} vérifiez l&apos;identité sur la pièce présentée.</p>
              {candidates.map((c) => {
                const gaps = identityGaps(local, c);
                return (
                  <form key={c.national_id} action={linkNational.bind(null, id)} className="rounded-lg border border-line p-3 text-sm" data-candidat={c.national_id}>
                    <input type="hidden" name="national_id" value={c.national_id} />
                    <p><b className="font-mono">{c.national_id}</b> · {c.last_name} {c.first_name}{c.birth_date ? ` · né(e) le ${dateFr(c.birth_date)}` : ""}{c.sex ? ` · ${c.sex}` : ""}</p>
                    {gaps.length > 0 ? <p className="mt-1 text-warn">Écarts avec le dossier local — {gaps.join(" ; ")}</p> : <p className="mt-1 text-ok">Identité concordante avec le dossier local.</p>}
                    <label className="mt-2 flex items-center gap-2"><input type="checkbox" name="confirm" required /> Pièce d&apos;identité vérifiée, il s&apos;agit bien de ce patient</label>
                    <div className="mt-2"><Submit className="px-3 py-1">Rattacher ce dossier</Submit></div>
                  </form>
                );
              })}
              <Link className="text-sm text-primary" href={`/patients/${id}/droits`}>Aucune ne correspond</Link>
            </div>
          )}
          {p.national_id && can(staff, ["admin"]) && <form action={unlinkNational.bind(null, id)} className="mt-2"><Submit variant="ghost" className="px-2 py-1 text-xs">Détacher (erreur de rattachement)</Submit></form>}
        </Card>
      </div>

      <Card title="Historique des vérifications de droits" className="mt-6">
        <Table head={["Date", "Organisme", "Mode", "Résultat", "Détail", "Agent"]} empty="Aucune vérification.">
          {((checks ?? []) as unknown as Check[]).map((c) => (
            <tr key={c.id} data-verification={c.result}>
              <Td>{dateTimeFr(c.checked_at)}</Td><Td>{c.payer?.name ?? "—"}</Td><Td>{MODE_LABEL[c.mode]}</Td>
              <Td><Badge tone={COVERAGE_RESULT[c.result]?.tone}>{COVERAGE_RESULT[c.result]?.label}</Badge></Td>
              <Td className="text-muted">{[c.rate !== null ? `${c.rate} %` : null, c.rights_until ? `jusqu'au ${dateFr(c.rights_until)}` : null, c.reference, c.error, c.response_ms ? `${c.response_ms} ms` : null].filter(Boolean).join(" · ")}</Td>
              <Td>{c.by?.full_name ?? "—"}</Td>
            </tr>
          ))}
        </Table>
      </Card>
      <Card title="Dossier patient partagé national" className="mt-6">
        <p className="mb-3 text-sm text-muted">
          Dépose la synthèse du dossier (antécédents, allergies, traitements, vaccins, derniers résultats : document IPS au format FHIR) dans le dossier
          patient unique partagé, pour qu’elle soit consultable par les autres établissements. Le patient doit d’abord être rattaché au registre national.
        </p>
        {can(staff, ["admin", "medecin", "infirmier"]) && reg.mode !== "desactive" && (
          <form action={sendToDpp.bind(null, id)} className="mb-4"><Submit data-send-dpp>Déposer la synthèse ({MODE_LABEL[reg.mode].toLowerCase()})</Submit></form>)}
        <Table head={["Date", "Mode", "Résultat", "Référence", "Agent"]} empty="Aucun dépôt.">
          {((dpp ?? []) as unknown as { id: string; status: string; mode: string; reference: string | null; error: string | null; created_at: string; by: { full_name: string } | null }[]).map((d) => (
            <tr key={d.id} data-dpp={d.status}>
              <Td>{dateTimeFr(d.created_at)}</Td><Td>{MODE_LABEL[d.mode]}</Td>
              <Td><Badge tone={d.status === "accepte" ? "ok" : "danger"}>{d.status === "accepte" ? "Accepté" : d.status === "rejete" ? "Refusé" : "Erreur"}</Badge>{d.error ? <span className="ml-2 text-xs text-muted">{d.error}</span> : null}</Td>
              <Td className="font-mono text-xs">{d.reference ?? "—"}</Td><Td>{d.by?.full_name ?? "—"}</Td>
            </tr>))}
        </Table>
      </Card>
      <Card title="Échanges avec le registre national" className="mt-6">
        <Table head={["Date", "Action", "Mode", "Statut", "Identifiant", "Agent"]} empty="Aucun échange.">
          {((exchanges ?? []) as unknown as Ex[]).map((e) => (
            <tr key={e.id}>
              <Td>{dateTimeFr(e.done_at)}</Td><Td>{REGISTRY_ACTION[e.action]}</Td><Td>{MODE_LABEL[e.mode]}</Td>
              <Td><Badge tone={REGISTRY_STATUS[e.status]?.tone}>{REGISTRY_STATUS[e.status]?.label}</Badge>{e.error ? <span className="ml-2 text-xs text-muted">{e.error}</span> : null}</Td>
              <Td className="font-mono text-xs">{e.national_id ?? "—"}</Td><Td>{e.by?.full_name ?? "—"}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
