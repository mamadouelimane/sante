import { BiometricPanel } from "./biometrie/panel";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, LinkButton, Notice, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { age, dateFr, dateTimeFr, fcfa, fullName } from "@/lib/format";
import { ADM_STATUS, APPT_STATUS, ER_STATUS, RX_STATUS, INVOICE_STATUS, IMAGING_STATUS, LAB_STATUS, OPD_STATUS, TRIAGE } from "@/lib/labels";
import { getPayers, getTariffCategories, logAccess, rightsState } from "@/lib/refs";
import { BreakGlass } from "./break-glass";
import { SpecialtyPanel } from "./specialty-panel";
import { FamilyCard } from "./family";
import { BILLING, CLINICAL, FRONT, LAB_ROLES, WARD_ROLES } from "@/lib/types";
import { updatePatient } from "../actions";
import { PatientFields } from "../patient-form";
import { addToQueue } from "../../opd/actions";
import { ProblemList } from "@/components/diagnoses-panel";
import { MoreActions } from "@/components/shell/more-actions";
import { PatientSummary } from "./summary";

const OK: Record<string, string> = { examens: "Examens demandés.", examens_bilan: "Examens demandés ; bilan type enregistré.", examens_sans_bilan: "Examens demandés ; le bilan type n'a pas été enregistré (nom déjà utilisé ?).", ordonnance: "Ordonnance enregistrée.", imagerie: "Demande d'imagerie envoyée.", admission: "Patient admis.", cree: "Patient enregistré.", modifie: "Dossier mis à jour.", rdv: "Rendez-vous créé.", urgence: "Accès d'urgence ouvert pour 4 heures : il est enregistré et sera revu par l'administration.", diagnostic_maj: "Liste des problèmes mise à jour.", responsable: "Responsable enregistré.", responsable_retire: "Responsable retiré.", fusionne: "Dossiers fusionnés : toutes les données sont maintenant sur ce dossier." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const staff = await getStaff();
  const canOpenAdmission = can(staff, [...WARD_ROLES, "direction"]);
  const supabase = await createClient();
  const { data: p } = await supabase.from("patients").select("*").eq("id", id).maybeSingle();
  if (!p) {
    const { data: prot } = await supabase.rpc("protected_patient", { p_patient: id });
    if (prot?.confidential || prot?.out_of_scope) return <BreakGlass id={id} fileNumber={prot.file_number} error={sp.erreur} outOfScope={!prot.confidential && prot.out_of_scope} />;
    notFound();
  }
  await logAccess(id, "dossier");
  const { data: rec } = await supabase.from("patient_record_archives").select("status, archived_at, retention_until, legal_hold").eq("patient_id", id).maybeSingle();
  const { data: death } = p.deceased_at ? await supabase.from("death_certificates").select("id, number").eq("patient_id", id).maybeSingle() : { data: null };
  const accessLog = can(staff, ["admin", "direction"])
    ? (await supabase.from("access_log").select("id, at, resource, emergency, reason, user:profiles!access_log_user_fk(full_name)").eq("patient_id", id).order("at", { ascending: false }).limit(15)).data ?? []
    : [];

  const [appts, visits, labs, invoices, adms, ers, payers, payer, rxs, categories] = await Promise.all([
    supabase.from("appointments").select("id, start_at, status, reason, doctor:profiles(full_name)").eq("patient_id", id).order("start_at", { ascending: false }).limit(20),
    supabase.from("opd_visits").select("id, visit_date, status, reason, doctor:profiles(full_name), notes:opd_notes(diagnosis)").eq("patient_id", id).order("created_at", { ascending: false }).limit(20),
    can(staff, LAB_ROLES) ? supabase.from("lab_orders").select("id, created_at, status, items:lab_order_items(test_name)").eq("patient_id", id).order("created_at", { ascending: false }).limit(20) : Promise.resolve({ data: [] }),
    supabase.from("invoices").select("id, number, issued_at, total, paid, status").eq("patient_id", id).order("issued_at", { ascending: false }).limit(20),
    supabase.from("admissions").select("id, number, admitted_at, discharged_at, status, diagnosis, ward:wards(name), bed:beds(number)").eq("patient_id", id).order("admitted_at", { ascending: false }).limit(20),
    supabase.from("er_visits").select("id, arrived_at, triage, complaint, status, orientation").eq("patient_id", id).order("arrived_at", { ascending: false }).limit(20),
    getPayers(),
    p.payer_id ? supabase.from("payers").select("name, kind").eq("id", p.payer_id).maybeSingle() : Promise.resolve({ data: null }),
    can(staff, ["admin", "medecin", "infirmier", "pharmacie"]) ? supabase.from("prescriptions").select("id, number, created_at, status, items:prescription_items(drug:drugs(dci))").eq("patient_id", id).order("created_at", { ascending: false }).limit(20) : Promise.resolve({ data: [] }),
    getTariffCategories(),
  ]);
  const IMG_ROLES = ["admin", "medecin", "infirmier", "imagerie", "direction"] as const;
  const imgs = can(staff, [...IMG_ROLES]) ? (await supabase.from("imaging_orders").select("id, number, exam_name, status, created_at, conclusion, critical").eq("patient_id", id).order("created_at", { ascending: false }).limit(20)).data ?? [] : [];
  type Rx = { id: string; number: number; created_at: string; status: string; items: { drug: { dci: string } }[] };
  type Adm = { id: string; number: number; admitted_at: string; discharged_at: string | null; status: string; diagnosis: string | null; ward: { name: string } | null; bed: { number: string } | null };
  const admList = (adms.data ?? []) as unknown as Adm[];
  const current = admList.find((x) => x.status === "en_cours");
  const rights = rightsState(p);
  type Visit = { id: string; visit_date: string; status: string; reason: string | null; doctor: { full_name: string } | null; notes: { diagnosis: string | null } | null };
  type Appt = { id: string; start_at: string; status: string; reason: string | null; doctor: { full_name: string } | null };
  type Lab = { id: string; created_at: string; status: string; items: { test_name: string }[] };
  const a = age(p.birth_date);
  const update = updatePatient.bind(null, id);
  const queue = addToQueue.bind(null, id);

  const { data: vit } = await supabase.from("vitals").select("taken_at, sys, dia, hr, temp, spo2, weight, news2").eq("patient_id", id).order("taken_at", { ascending: false }).limit(1).maybeSingle();
  const bio = await (async () => {
    const { data: c } = await supabase.from("clinics").select("biometric_mode, biometric_agent_url").eq("id", staff.clinic_id).single();
    if (!c || c.biometric_mode === "desactive") return { mode: "desactive", url: "", enrolled: null };
    const { data: e } = await createServiceClient().from("patient_biometrics").select("finger, simulated, enrolled_at").eq("patient_id", id).maybeSingle();
    return { mode: c.biometric_mode as string, url: c.biometric_agent_url as string, enrolled: e };
  })();
  const rxList = (rxs.data ?? []) as unknown as Rx[];
  const activeRx = rxList.filter((r) => !["annulee", "terminee"].includes(r.status)).slice(0, 2).flatMap((r) => r.items.map((i) => i.drug.dci));
  const lastVisit = ((visits.data ?? []) as unknown as Visit[])[0];
  const tabs: [string, string][] = [["synthese", "Synthèse"], ["sejours", "Séjours et ordonnances"], ["consultations", "Consultations"], ...(can(staff, LAB_ROLES) || can(staff, [...IMG_ROLES]) ? [["examens", "Examens"] as [string, string]] : []), ["rdv-factures", "Rendez-vous et factures"], ["identite", "Identité et famille"]];
  const more: { title: string; items: { label: string; href: string; prefetch?: boolean }[] }[] = [
    { title: "Soins", items: [
      ...(can(staff, WARD_ROLES) ? [{ label: "Urgences", href: `/urgences?patient=${id}` }] : []),
      ...(can(staff, ["admin", "medecin", "infirmier"]) ? [{ label: "Référer", href: `/references/nouvelle?patient=${id}` }, { label: "Demander un avis", href: `/telesante/expertise/nouvelle?patient=${id}` }] : []),
      ...(can(staff, ["admin", "medecin", "accueil"]) ? [{ label: "Téléconsultation", href: `/telesante/nouvelle?patient=${id}` }] : []),
      ...(can(staff, ["admin", "direction", "medecin", "infirmier", "accueil"]) ? [{ label: "Vaccination", href: `/patients/${id}/vaccination` }] : []),
      ...(can(staff, ["admin", "medecin", "infirmier", "direction"]) && a !== null && a < 5 ? [{ label: "PCIME", href: `/patients/${id}/pcime` }] : []),
      ...(can(staff, ["admin", "medecin", "infirmier", "direction"]) ? [{ label: "Programmes", href: `/patients/${id}/programmes` }] : []),
      ...(can(staff, ["admin", "medecin", "infirmier", "direction"]) && a !== null && a >= 12 && a <= 55 ? [{ label: "Planification familiale", href: `/patients/${id}/planification` }] : []),
      ...(can(staff, ["admin", "medecin"]) ? [{ label: "Demande de sang", href: `/banque-de-sang/nouvelle?patient=${id}` }] : []),
      ...(can(staff, ["admin", "pharmacie", "medecin", "infirmier"]) ? [{ label: "Effet indésirable", href: `/pharmacie/vigilance/nouvelle?patient=${id}` }] : []),
      ...(can(staff, ["admin", "medecin", "infirmier", "accueil"]) && !p.deceased_at && !current ? [{ label: "Pré-admission", href: `/admissions/pre-admissions?patient=${id}` }] : []),
    ] },
    { title: "Documents", items: [
      ...(can(staff, ["admin", "medecin", "infirmier", "imagerie"]) ? [{ label: "Comptes rendus", href: `/comptes-rendus?patient=${id}` }] : []),
      ...(can(staff, ["admin", "medecin", "infirmier", "accueil"]) ? [{ label: "Certificats et courriers", href: `/patients/${id}/documents` }] : []),
      ...(can(staff, ["admin", "medecin", "infirmier"]) ? [{ label: "Résumé patient (IPS)", href: `/patients/${id}/ips`, prefetch: false }] : []),
      ...(can(staff, ["admin", "medecin", "infirmier", "accueil", "labo", "imagerie"]) ? [{ label: "Pièces jointes", href: `/patients/${id}/pieces` }] : []),
      ...(can(staff, ["admin", "direction", "medecin", "infirmier"]) ? [{ label: "Courbes", href: `/patients/${id}/courbes` }, { label: "Examens spécialisés", href: `/patients/${id}/specialites` }] : []),
      ...(can(staff, ["admin", "accueil", "medecin", "infirmier", "caisse"]) ? [{ label: "Carte patient", href: `/patients/${id}/carte` }, { label: "Portail patient", href: `/patients/${id}/portail` }] : []),
      ...(can(staff, ["admin", "medecin", "infirmier", "accueil"]) && !p.deceased_at ? [{ label: "Bracelet", href: `/patients/${id}/bracelet` }] : []),
    ] },
    { title: "Administratif", items: [
      ...(can(staff, ["admin", "accueil", "caisse", "medecin", "infirmier", "direction"]) ? [{ label: "Droits et identité nationale", href: `/patients/${id}/droits` }] : []),
      ...(can(staff, ["admin", "caisse", "accueil", "medecin"]) ? [{ label: "Devis", href: `/devis/nouveau?patient=${id}` }] : []),
      ...(can(staff, ["admin", "caisse", "accueil", "direction", "comptable"]) ? [{ label: "Cautions et avoirs", href: `/patients/${id}/avances` }, { label: "Relevé de compte", href: `/patients/${id}/releve` }] : []),
      ...(can(staff, ["admin", "qualite", "accueil", "direction", "communication", "secretariat"]) ? [{ label: "Enregistrer une réclamation", href: `/qualite/reclamations?patient=${id}` }] : []),
      ...(can(staff, ["admin", "medecin", "qualite"]) ? [{ label: "Intégrité du dossier", href: `/patients/${id}/integrite` }] : []),
    ] },
  ];
  const fact = (k: string, v: React.ReactNode) => <div className="flex justify-between gap-3 py-1.5"><dt className="text-muted">{k}</dt><dd className="text-right font-medium">{v}</dd></div>;
  return (
    <>
      {rec?.status === "archive" && <p className="mb-3 rounded-[10px] border border-line bg-bg px-3 py-2 text-sm" data-dossier-archive>Dossier archivé le {new Date(rec.archived_at).toLocaleDateString("fr-FR")}{rec.retention_until ? ` · conservé jusqu'au ${new Date(rec.retention_until).toLocaleDateString("fr-FR")}` : ""}{rec.legal_hold ? " · sous gel" : ""}. Il reste consultable et sera réactivé automatiquement au prochain passage du patient.</p>}
      {p.deceased_at && <p className="mb-3 rounded-[10px] bg-ink px-3 py-2 text-sm text-white" data-decede>Patient décédé le {new Date(p.deceased_at).toLocaleDateString("fr-FR")}{death ? <> · <Link className="underline" href={`/deces/${death.id}`}>certificat n° {death.number}</Link></> : null}</p>}
      <div className="grid gap-6 xl:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="flex h-fit flex-col gap-4 xl:sticky xl:top-24" aria-label="Identité et alertes du patient" data-patient-panel>
          <section className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary-soft text-base font-bold text-primary">{`${p.first_name?.[0] ?? ""}${p.last_name?.[0] ?? ""}`.toUpperCase()}</span>
              <div className="min-w-0">
                <h1 className="text-[22px] font-bold leading-tight">{fullName(p)}</h1>
                <p className="text-sm text-muted">{p.sex === "F" ? "Femme" : p.sex === "M" ? "Homme" : "Sexe non renseigné"}{a !== null ? ` · ${a} ans` : ""}{p.birth_date ? ` · ${dateFr(p.birth_date)}` : ""}</p>
              </div>
            </div>
            <dl className="mt-4 divide-y divide-line text-sm">
              {fact("Dossier", <span className="tabular-nums">{p.file_number}</span>)}
              {p.national_id && fact("ID national", <span className="tabular-nums" title="Identifiant du registre national des patients (et non le NIN de la carte d'identité)">{p.national_id}</span>)}
              {p.phone && fact("Téléphone", <span className="tabular-nums">{p.phone}</span>)}
              {fact("Couverture", rights === "ouverts" ? `${payer.data?.name ?? ""} · ${p.coverage_rate} %` : rights === "expires" ? <span className="text-danger">Droits expirés</span> : "Sans prise en charge")}
              {p.blood_group && fact("Groupe", p.blood_group)}
            </dl>
          </section>
          {((p.allergies ?? []).length > 0 || (p.conditions ?? []).length > 0 || current || rights === "expires") && (
            <section className="flex flex-col gap-2" aria-label="Alertes">
              {(p.allergies ?? []).length > 0 && <div className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger" data-allergies><b>Allergies :</b> {(p.allergies as string[]).join(", ")}</div>}
              {(p.conditions ?? []).length > 0 && <div className="rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn"><b>À surveiller :</b> {(p.conditions as string[]).join(", ")}</div>}
              {rights === "expires" && <div className="rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">Droits expirés le {dateFr(p.rights_until)} · {payer.data?.name}</div>}
              {current && <div className="rounded-xl bg-primary-soft px-4 py-3 text-sm text-primary"><b>Hospitalisé</b> · {current.ward?.name} · lit {current.bed?.number ?? "—"}{canOpenAdmission && <> · <Link className="underline" href={`/admissions/${current.id}`}>Ouvrir le séjour</Link></>}</div>}
            </section>
          )}
          {vit && (
            <section className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
              <h2 className="mb-3 text-xs font-semibold text-muted">Dernières constantes · {dateTimeFr(vit.taken_at)}</h2>
              <div className="grid grid-cols-2 gap-2">
                {[["Tension", vit.sys ? `${vit.sys}/${vit.dia ?? "?"}` : null, (vit.sys ?? 0) >= 140], ["Pouls", vit.hr, (vit.hr ?? 0) > 110], ["Température", vit.temp ? `${String(vit.temp).replace(".", ",")} °C` : null, (vit.temp ?? 0) >= 38], ["SpO₂", vit.spo2 ? `${vit.spo2} %` : null, (vit.spo2 ?? 100) < 94], ["Poids", vit.weight ? `${String(vit.weight).replace(".", ",")} kg` : null, false], ["NEWS2", vit.news2, (vit.news2 ?? 0) >= 5]]
                  .filter(([, v]) => v !== null && v !== undefined).slice(0, 4).map(([k, v, bad]) => (
                    <div key={String(k)} className="rounded-[10px] border border-line px-3 py-2"><div className="text-[11px] text-muted">{k}</div><div className={`font-semibold tabular-nums ${bad ? "text-danger" : ""}`}>{String(v)}</div></div>
                  ))}
              </div>
            </section>
          )}
          {activeRx.length > 0 && (
            <section className="rounded-[var(--radius-card)] border border-line bg-surface p-5 text-sm">
              <h2 className="mb-2 text-xs font-semibold text-muted">Traitements récents</h2>
              <ul className="flex flex-col gap-1">{[...new Set(activeRx)].slice(0, 6).map((d) => <li key={d}>{d}</li>)}</ul>
            </section>
          )}
        </aside>
        <div className="min-w-0">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {can(staff, FRONT) && <form action={queue}><Submit variant="secondary" pendingText="…">Mettre en salle d&apos;attente</Submit></form>}
            {can(staff, FRONT) && <LinkButton variant="secondary" href={`/rendez-vous?nouveau=1&patient=${id}`}>+ Rendez-vous</LinkButton>}
            {can(staff, ["admin", "medecin"]) && <LinkButton variant="secondary" href={`/patients/${id}/nouvelle/prescriptions`}>Prescrire</LinkButton>}
            {can(staff, ["admin", "medecin", "infirmier"]) && <LinkButton variant="secondary" href={`/patients/${id}/nouvelle/examens`}>Examens</LinkButton>}
            {can(staff, WARD_ROLES) && !current && <LinkButton variant="secondary" href={`/patients/${id}/nouvelle/admissions`}>Hospitaliser</LinkButton>}
            {can(staff, BILLING) && <LinkButton href={`/factures/nouvelle?patient=${id}`}>+ Facture</LinkButton>}
            <div className="ml-auto"><MoreActions groups={more} /></div>
          </div>
          <nav aria-label="Volets du dossier" className="no-print sticky top-16 z-20 -mx-1 mb-5 flex gap-1 overflow-x-auto border-b border-line bg-bg/95 px-1 backdrop-blur">
            {tabs.map(([k, l]) => <a key={k} href={`#${k}`} className="whitespace-nowrap border-b-2 border-transparent px-3 py-3 text-sm font-medium text-ink-2 hover:border-primary/40 hover:text-ink">{l}</a>)}
          </nav>
          {sp.ok && <Notice tone="ok">{OK[sp.ok] ?? "Enregistré."}</Notice>}
          {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
          <div className="flex flex-col gap-6">
            <div id="synthese" className="flex scroll-mt-32 flex-col gap-6">
              {can(staff, ["admin", "medecin", "infirmier"]) && <PatientSummary id={id} conditions={Array.isArray(p.conditions) ? p.conditions : []} />}
              {lastVisit && (
                <section className="rounded-[var(--radius-card)] border border-line bg-surface p-5 text-sm">
                  <h2 className="mb-1 text-[17px] font-semibold">Dernier contact</h2>
                  <p className="text-ink-2">Consultation du {dateFr(lastVisit.visit_date)}{lastVisit.doctor ? ` · ${lastVisit.doctor.full_name}` : ""}{lastVisit.reason ? ` · ${lastVisit.reason}` : ""}{can(staff, CLINICAL) && lastVisit.notes?.diagnosis ? ` · ${lastVisit.notes.diagnosis}` : ""}</p>
                </section>
              )}
              {can(staff, ["admin", "medecin", "infirmier", "direction"]) && <ProblemList patientId={id} back={`/patients/${id}`} editable={can(staff, CLINICAL)} />}
            </div>
            <div id="sejours" className="flex scroll-mt-32 flex-col gap-6">
          {(admList.length > 0 || (ers.data ?? []).length > 0) && (
            <Card title="Hospitalisations et urgences">
              <Table head={["Date", "Type", "Détail", "Statut"]}>
                {[
                  ...admList.map((x) => (
                    <tr key={x.id}>
                      <Td>{canOpenAdmission ? <Link className="text-primary" href={`/admissions/${x.id}`}>{dateFr(x.admitted_at)}</Link> : dateFr(x.admitted_at)}</Td>
                      <Td>Séjour n° {x.number}</Td>
                      <Td className="text-muted">{x.ward?.name}{x.bed ? ` · lit ${x.bed.number}` : ""}{x.diagnosis ? ` · ${x.diagnosis}` : ""}</Td>
                      <Td><Badge tone={ADM_STATUS[x.status]?.tone}>{ADM_STATUS[x.status]?.label}</Badge></Td>
                    </tr>
                  )),
                  ...(ers.data ?? []).map((e) => (
                    <tr key={e.id}>
                      <Td>{dateTimeFr(e.arrived_at)}</Td>
                      <Td>Urgences <Badge tone={TRIAGE[e.triage]?.tone}>N{e.triage}</Badge></Td>
                      <Td className="text-muted">{e.complaint}</Td>
                      <Td><Badge tone={ER_STATUS[e.status]?.tone}>{ER_STATUS[e.status]?.label}</Badge></Td>
                    </tr>
                  )),
                ]}
              </Table>
            </Card>
          )}
          {((rxs.data ?? []) as unknown as Rx[]).length > 0 && (
            <Card title="Ordonnances">
              <Table head={["N°", "Date", "Médicaments", "Statut"]}>
                {((rxs.data ?? []) as unknown as Rx[]).map((r) => (
                  <tr key={r.id}>
                    <Td><Link className="text-primary" href={`/prescriptions/${r.id}`}>{r.number}</Link></Td>
                    <Td>{dateFr(r.created_at)}</Td>
                    <Td className="text-muted">{r.items.map((i) => i.drug.dci).sort((x, y) => x.localeCompare(y, "fr")).join(", ")}</Td>
                    <Td><Badge tone={RX_STATUS[r.status]?.tone}>{RX_STATUS[r.status]?.label}</Badge></Td>
                  </tr>
                ))}
              </Table>
            </Card>
          )}
            </div>
            <div id="consultations" className="scroll-mt-32">
          <Card title="Consultations">
            <Table head={["Date", "Médecin", "Motif", can(staff, CLINICAL) ? "Diagnostic" : "", "Statut"]} empty="Aucune consultation.">
              {((visits.data ?? []) as unknown as Visit[]).map((v) => (
                <tr key={v.id}>
                  <Td>{can(staff, CLINICAL) ? <Link className="text-primary" href={`/opd/${v.id}`}>{dateFr(v.visit_date)}</Link> : dateFr(v.visit_date)}</Td>
                  <Td>{v.doctor?.full_name ?? "—"}</Td>
                  <Td className="text-muted">{v.reason ?? "—"}</Td>
                  <Td>{can(staff, CLINICAL) ? v.notes?.diagnosis ?? "—" : ""}</Td>
                  <Td><Badge tone={OPD_STATUS[v.status]?.tone}>{OPD_STATUS[v.status]?.label}</Badge></Td>
                </tr>
              ))}
            </Table>
          </Card>
            </div>
            <div id="examens" className="flex scroll-mt-32 flex-col gap-6">
          {can(staff, LAB_ROLES) && (
            <Card title="Examens de laboratoire">
              <Table head={["Date", "Examens", "Statut"]} empty="Aucun examen.">
                {((labs.data ?? []) as Lab[]).map((l) => (
                  <tr key={l.id}>
                    <Td><Link className="text-primary" href={`/labo/${l.id}`}>{dateFr(l.created_at)}</Link></Td>
                    <Td>{l.items.map((i) => i.test_name).join(", ")}</Td>
                    <Td><Badge tone={LAB_STATUS[l.status]?.tone}>{LAB_STATUS[l.status]?.label}</Badge></Td>
                  </tr>
                ))}
              </Table>
            </Card>
          )}
          {can(staff, [...IMG_ROLES]) && (
            <Card title="Imagerie" actions={can(staff, ["admin", "medecin", "infirmier"]) ? <Link className="text-sm font-semibold text-primary" href={`/patients/${id}/nouvelle/imagerie`}>+ Demande</Link> : undefined}>
              <Table head={["Date", "Examen", "Conclusion", "Statut"]} empty="Aucun examen d'imagerie.">
                {imgs.map((o) => (
                  <tr key={o.id}>
                    <Td><Link className="text-primary" href={`/imagerie/${o.id}`}>{dateFr(o.created_at)}</Link></Td>
                    <Td>{o.exam_name}</Td>
                    <Td className="max-w-xs truncate">{o.status === "validee" ? o.conclusion : "—"}</Td>
                    <Td><Badge tone={IMAGING_STATUS[o.status]?.tone}>{IMAGING_STATUS[o.status]?.label}</Badge>{o.critical && <> <Badge tone="danger">Critique</Badge></>}</Td>
                  </tr>
                ))}
              </Table>
            </Card>
          )}
          {can(staff, ["admin", "medecin", "infirmier", "direction", "qualite"]) && <SpecialtyPanel patientId={id} canWrite={can(staff, ["admin", "medecin", "infirmier"])} />}
            </div>
            <div id="rdv-factures" className="flex scroll-mt-32 flex-col gap-6">
          <Card title="Rendez-vous">
            <Table head={["Date", "Médecin", "Motif", "Statut"]} empty="Aucun rendez-vous.">
              {((appts.data ?? []) as unknown as Appt[]).map((r) => (
                <tr key={r.id}>
                  <Td>{dateTimeFr(r.start_at)}</Td>
                  <Td>{r.doctor?.full_name ?? "—"}</Td>
                  <Td className="text-muted">{r.reason ?? "—"}</Td>
                  <Td><Badge tone={APPT_STATUS[r.status]?.tone}>{APPT_STATUS[r.status]?.label}</Badge></Td>
                </tr>
              ))}
            </Table>
          </Card>
          <Card title="Factures">
            <Table head={["N°", "Date", "Total", "Payé", "Statut"]} empty="Aucune facture.">
              {(invoices.data ?? []).map((i) => (
                <tr key={i.id}>
                  <Td>{can(staff, BILLING) ? <Link className="text-primary" href={`/factures/${i.id}`}>{i.number}</Link> : i.number}</Td>
                  <Td>{dateFr(i.issued_at)}</Td>
                  <Td className="tabular-nums">{fcfa(i.total)}</Td>
                  <Td className="tabular-nums">{fcfa(i.paid)}</Td>
                  <Td><Badge tone={INVOICE_STATUS[i.status]?.tone}>{INVOICE_STATUS[i.status]?.label}</Badge></Td>
                </tr>
              ))}
            </Table>
          </Card>
            </div>
            <div id="identite" className="grid scroll-mt-32 gap-6 lg:grid-cols-2">
        {bio.mode !== "desactive" && can(staff, ["admin", "accueil", "medecin", "infirmier"]) && (
          <Card title="Empreinte digitale"><BiometricPanel patientId={id} mode={bio.mode as "simulation" | "agent"} agentUrl={bio.url} enrolled={bio.enrolled} /></Card>)}
        <FamilyCard patientId={id} birthDate={p.birth_date} phone={p.phone} edit={can(staff, ["admin", "accueil", "medecin", "infirmier"])} />
        <Card title="Informations" className="h-fit">
          {can(staff, FRONT) ? (
            <form action={update} className="flex flex-col gap-4">
              <PatientFields p={p} payers={payers} categories={categories} />
              <Submit variant="secondary">Mettre à jour</Submit>
            </form>
          ) : (
            <dl className="grid gap-2 text-sm">
              <div><dt className="text-muted">Téléphone</dt><dd>{p.phone ?? "—"}</dd></div>
              <div><dt className="text-muted">Adresse</dt><dd>{p.address ?? "—"}</dd></div>
              <div><dt className="text-muted">Assurance</dt><dd>{p.insurance ?? "—"}</dd></div>
            </dl>
          )}
          <p className="mt-4 text-xs text-muted">Créé le {dateFr(p.created_at)}{p.legacy_number ? ` · ancien n° ${p.legacy_number}` : ""}{p.confidential ? " · dossier protégé" : ""}</p>
        </Card>
        {accessLog.length > 0 && (
          <Card title="Qui a consulté ce dossier">
            <ul className="flex flex-col gap-1 text-xs">
              {(accessLog as unknown as { id: number; at: string; resource: string; emergency: boolean; reason: string | null; user: { full_name: string } | null }[]).map((l) => (
                <li key={l.id} className={l.emergency ? "font-semibold text-danger" : ""}>{dateTimeFr(l.at)} · {l.user?.full_name ?? "?"} · {l.emergency ? `accès d'urgence : ${l.reason}` : l.resource}</li>
              ))}
            </ul>
          </Card>
        )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
