import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr } from "@/lib/format";
import { addBreach, addRequest, answerRequest, initRegister, saveProcessing, updateBreach } from "./actions";

export const metadata = { title: "Protection des données" };
const TABS = [["vue", "Vue d'ensemble"], ["traitements", "Registre des traitements"], ["droits", "Demandes des personnes"], ["violations", "Violations de données"]] as const;
const KIND: Record<string, string> = { acces: "Accès à son dossier", copie: "Copie du dossier", rectification: "Rectification", opposition: "Opposition (partage, rappels…)", effacement: "Effacement", limitation: "Limitation" };
const ST: Record<string, string> = { recue: "Reçue", en_cours: "En cours", repondue: "Répondue", refusee: "Refusée (motivée)" };
const FORM: Record<string, string> = { declaration: "Déclaration", autorisation: "Demande d'autorisation", dispense: "Dispense" };
const CST: Record<string, string> = { a_faire: "À faire", deposee: "Déposée", obtenue: "Récépissé ou autorisation obtenu" };
const NAT: Record<string, string> = { confidentialite: "Confidentialité (divulgation, accès non autorisé)", integrite: "Intégrité (modification non autorisée)", disponibilite: "Disponibilité (perte, indisponibilité)" };
const OK: Record<string, string> = { "1": "Enregistré.", registre: "Registre des traitements créé : vérifiez chaque fiche et complétez les références de la CDP.", demande: "Demande enregistrée : réponse attendue sous 30 jours.", violation: "Violation enregistrée et inscrite au registre d'intégrité." };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "direction"]);
  const sp = await searchParams;
  const vue = TABS.some(([k]) => k === sp.vue) ? sp.vue : "vue";
  const supabase = await createClient();
  const [{ data: ov }, { data: pa }, { data: rr }, { data: br }] = await Promise.all([
    supabase.rpc("compliance_overview"),
    supabase.from("processing_activities").select("*").order("code"),
    supabase.from("rights_requests").select("*").order("received_at", { ascending: false }).limit(200),
    supabase.from("data_breaches").select("*").order("detected_at", { ascending: false }).limit(200),
  ]);
  const o = (ov ?? {}) as Record<string, number | string | boolean | null>;
  const days = (d: unknown) => (d ? Math.floor((Date.now() - new Date(String(d)).getTime()) / 86_400_000) : null);
  const checks: [string, boolean, string, string][] = [
    ["Registre des traitements tenu", Number(o.traitements) > 0, `${o.traitements ?? 0} traitement(s)`, "?vue=traitements"],
    ["Formalités auprès de la CDP", Number(o.traitements) > 0 && Number(o.formalites_a_faire) === 0, `${o.formalites_a_faire ?? 0} à faire, ${o.formalites_obtenues ?? 0} obtenue(s)`, "?vue=traitements"],
    ["Demandes des personnes traitées dans les délais", Number(o.demandes_en_retard) === 0, `${o.demandes_ouvertes ?? 0} ouverte(s), ${o.demandes_en_retard ?? 0} en retard`, "?vue=droits"],
    ["Violations graves notifiées", Number(o.violations_non_notifiees) === 0, `${o.violations_ouvertes ?? 0} ouverte(s), ${o.violations_non_notifiees ?? 0} non notifiée(s)`, "?vue=violations"],
    ["Sauvegardes automatiques chiffrées", !!o.sauvegarde_cle && (days(o.derniere_sauvegarde) ?? 99) <= 2, o.derniere_sauvegarde ? `dernière le ${dateTimeFr(String(o.derniere_sauvegarde))}` : "pas de clé de sauvegarde", "/parametres/sauvegardes"],
    ["Revue des accès de moins de 6 mois", (days(o.revue_acces) ?? 999) <= 183, o.revue_acces ? `compte le moins récemment revu : ${dateFr(String(o.revue_acces))}` : "jamais faite", "/parametres/utilisateurs?vue=revue"],
    ["Registre d'intégrité vérifié ce mois-ci", (days(o.registre_verifie) ?? 99) <= 31, o.registre_verifie ? `dernière vérification le ${dateTimeFr(String(o.registre_verifie))}` : "jamais vérifié", "/securite/registre"],
    ["Double authentification exigée pour des rôles", Number(o.mfa_roles) > 0, Number(o.mfa_roles) > 0 ? `${o.mfa_roles} rôle(s)` : "facultative pour tous", "/parametres/utilisateurs?vue=securite"],
  ];
  return (
    <>
      <PageHeader title="Protection des données personnelles" subtitle="Obligations de l'établissement au titre de la loi n° 2008-12 : registre, droits des personnes, violations"  actions={<a className="text-sm font-semibold text-primary" href="/securite/conformite/dossier">Dossier de conformité imprimable</a>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <nav className="mb-6 flex flex-wrap gap-2 border-b border-line">{TABS.map(([k, l]) => <Link key={k} href={`?vue=${k}`} className={`-mb-px border-b-2 px-3 py-2 text-sm ${vue === k ? "border-primary font-semibold text-primary" : "border-transparent text-muted"}`}>{l}</Link>)}</nav>

      {vue === "vue" && (
        <div className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-4">
            <Stat label="Points conformes" value={`${checks.filter((c) => c[1]).length} / ${checks.length}`} />
            <Stat label="Traitements recensés" value={o.traitements ?? 0} />
            <Stat label="Demandes ouvertes" value={o.demandes_ouvertes ?? 0} hint={`${o.demandes_en_retard ?? 0} en retard`} />
            <Stat label="Violations ouvertes" value={o.violations_ouvertes ?? 0} />
          </div>
          <Card title="Points de contrôle">
            <ul className="flex flex-col divide-y divide-line" data-compliance>
              {checks.map(([l, ok, d, href]) => (
                <li key={l} className="flex items-center justify-between gap-4 py-2 text-sm" data-check={ok ? "ok" : "ko"}>
                  <span><span className={ok ? "text-ok" : "text-warn"}>{ok ? "✔" : "◯"}</span> {l} <span className="text-muted">— {d}</span></span>
                  <Link className="shrink-0 text-primary underline" href={href.startsWith("?") ? `/securite/conformite${href}` : href}>Ouvrir</Link>
                </li>))}
            </ul>
          </Card>
          <p className="text-sm text-muted">Le dossier documentaire (analyse d&apos;impact, politique de sécurité, plan de continuité, architecture, réversibilité, manuels) est fourni avec le logiciel dans le dossier <span className="font-mono">docs/conformite</span>.</p>
        </div>
      )}

      {vue === "traitements" && (
        <div className="flex flex-col gap-3">
          {!(pa ?? []).length && <Card><p className="mb-3 text-sm">Le registre recense chaque traitement de données personnelles de l&apos;établissement. Gravity Santé le pré-remplit avec les traitements que fait réellement le logiciel ; vous les relisez et complétez.</p>
            <form action={initRegister}><Submit>Créer le registre pré-rempli</Submit></form></Card>}
          {(pa ?? []).map((t) => (
            <details key={t.id} className="rounded-xl border border-line bg-white p-4" data-processing={t.code}>
              <summary className="flex cursor-pointer flex-wrap items-center gap-2"><b>{t.name}</b>{t.sensitive && <Badge tone="warn">Données de santé</Badge>}<Badge tone={t.cdp_status === "obtenue" ? "ok" : t.cdp_status === "deposee" ? "neutral" : "danger"}>{FORM[t.cdp_formality]} : {CST[t.cdp_status]}</Badge>{t.cdp_reference && <span className="text-xs text-muted">n° {t.cdp_reference}</span>}</summary>
              <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                {[["Finalité", t.purpose], ["Base légale", t.legal_basis], ["Personnes concernées", t.data_subjects], ["Données", t.data_categories], ["Transferts", t.transfers], ["Mesures de sécurité", t.security_measures]].map(([k, v]) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd>{v}</dd></div>)}
              </dl>
              <form action={saveProcessing} className="mt-3 grid gap-3 sm:grid-cols-2">
                <input type="hidden" name="id" value={t.id} />
                <Field label="Formalité"><Select name="cdp_formality" defaultValue={t.cdp_formality}>{Object.entries(FORM).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                <Field label="État"><Select name="cdp_status" defaultValue={t.cdp_status}>{Object.entries(CST).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
                <Field label="Référence CDP (récépissé, délibération)"><Input name="cdp_reference" defaultValue={t.cdp_reference ?? ""} /></Field>
                <Field label="Durée de conservation"><Input name="retention" defaultValue={t.retention} /></Field>
                <Field label="Destinataires" className="sm:col-span-2"><Input name="recipients" defaultValue={t.recipients} /></Field>
                <Submit className="w-fit">Enregistrer</Submit>
              </form>
            </details>))}
        </div>
      )}

      {vue === "droits" && (
        <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
          <Table head={["Demande", "Demandeur", "Reçue", "Échéance", "État"]} empty="Aucune demande.">
            {(rr ?? []).map((r) => { const late = ["recue", "en_cours"].includes(r.status) && new Date(r.due_at) < new Date(); return (
              <tr key={r.id} data-request={r.number}>
                <Td><b>{r.number}</b><div className="text-xs text-muted">{KIND[r.kind]}</div></Td>
                <Td className="text-sm">{r.requester_name}{!r.identity_checked && <div className="text-xs text-warn">identité non vérifiée</div>}</Td>
                <Td className="text-sm">{dateFr(r.received_at)}</Td>
                <Td className={`text-sm ${late ? "font-semibold text-danger" : ""}`}>{dateFr(r.due_at)}</Td>
                <Td>
                  <details><summary className="cursor-pointer text-sm">{ST[r.status]}</summary>
                    <form action={answerRequest} className="mt-2 flex w-72 flex-col gap-2"><input type="hidden" name="id" value={r.id} />
                      <Select name="status" defaultValue={r.status}>{Object.entries(ST).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
                      <Textarea name="response" rows={3} defaultValue={r.response ?? ""} placeholder="Réponse apportée ou motif du refus" />
                      <Submit className="w-fit">Enregistrer</Submit></form></details>
                </Td>
              </tr>); })}
          </Table>
          <Card title="Enregistrer une demande">
            <form action={addRequest} className="flex flex-col gap-3" data-request-form>
              <Field label="Demandeur"><Input name="requester_name" required /></Field>
              <Field label="Contact"><Input name="requester_contact" placeholder="Téléphone ou adresse" /></Field>
              <Field label="Qualité"><Select name="requester_quality"><option value="patient">Le patient</option><option value="representant_legal">Représentant légal</option><option value="ayant_droit">Ayant droit (patient décédé)</option><option value="autre">Autre</option></Select></Field>
              <Field label="Objet"><Select name="kind">{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label="Précisions"><Textarea name="details" rows={3} /></Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="identity_checked" value="1" />Identité vérifiée (pièce présentée)</label>
              <Submit>Enregistrer la demande</Submit>
              <p className="text-xs text-muted">La copie du dossier se fait depuis la fiche du patient (synthèse au format international IPS).</p>
            </form>
          </Card>
        </div>
      )}

      {vue === "violations" && (
        <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
          <div className="flex flex-col gap-3">
            {!(br ?? []).length && <Card><p className="text-sm text-muted">Aucune violation enregistrée.</p></Card>}
            {(br ?? []).map((v) => (
              <Card key={v.id}>
                <div className="flex flex-wrap items-center gap-2" data-breach={v.number}><b>{v.number}</b><Badge tone={v.severity === "elevee" ? "danger" : v.severity === "moyenne" ? "warn" : "neutral"}>Gravité {v.severity}</Badge><span className="text-xs text-muted">{NAT[v.nature]} · détectée le {dateTimeFr(v.detected_at)}</span>{v.closed_at && <Badge tone="ok">Close</Badge>}</div>
                <p className="mt-2 text-sm">{v.description}</p>
                {v.measures && <p className="mt-1 text-sm text-muted">Mesures : {v.measures}</p>}
                <div className="mt-3 flex flex-wrap gap-3 text-sm">
                  <span>CDP : {v.cdp_notified_at ? `notifiée le ${dateTimeFr(v.cdp_notified_at)}` : <span className={v.severity !== "faible" ? "font-semibold text-danger" : ""}>non notifiée</span>}</span>
                  <span>Personnes : {v.persons_informed_at ? `informées le ${dateTimeFr(v.persons_informed_at)}` : "non informées"}</span>
                </div>
                {!v.closed_at && <div className="mt-3 flex flex-wrap gap-2">
                  {!v.cdp_notified_at && <form action={updateBreach}><input type="hidden" name="id" value={v.id} /><input type="hidden" name="what" value="cdp" /><Submit className="w-fit" data-notify-cdp>Notification CDP faite</Submit></form>}
                  {!v.persons_informed_at && <form action={updateBreach}><input type="hidden" name="id" value={v.id} /><input type="hidden" name="what" value="personnes" /><Submit className="w-fit">Personnes informées</Submit></form>}
                  <form action={updateBreach} className="flex gap-2"><input type="hidden" name="id" value={v.id} /><input type="hidden" name="what" value="close" /><Input name="measures" defaultValue={v.measures} placeholder="Mesures prises" /><Submit className="w-fit">Clore</Submit></form>
                </div>}
              </Card>))}
          </div>
          <Card title="Déclarer une violation">
            <p className="mb-3 text-xs text-muted">Toute perte, divulgation ou modification non autorisée de données personnelles. Prévenez la CDP sans tarder quand des données de santé sont touchées. L&apos;inscription est horodatée dans le registre d&apos;intégrité.</p>
            <form action={addBreach} className="flex flex-col gap-3" data-breach-form>
              <Field label="Nature"><Select name="nature">{Object.entries(NAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
              <Field label="Ce qui s'est passé"><Textarea name="description" required rows={3} /></Field>
              <Field label="Données concernées"><Input name="data_concerned" /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Personnes touchées (estimation)"><Input name="persons_count" type="number" min={0} /></Field>
                <Field label="Gravité"><Select name="severity" defaultValue="moyenne"><option value="faible">Faible</option><option value="moyenne">Moyenne</option><option value="elevee">Élevée</option></Select></Field>
              </div>
              <Field label="Survenue le"><Input name="occurred_at" type="datetime-local" /></Field>
              <Field label="Premières mesures"><Textarea name="measures" rows={2} /></Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="health_data" value="1" defaultChecked />Des données de santé sont touchées</label>
              <Submit>Enregistrer la violation</Submit>
            </form>
          </Card>
        </div>
      )}
    </>
  );
}
