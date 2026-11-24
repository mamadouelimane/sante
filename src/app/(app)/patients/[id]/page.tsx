import { BiometricPanel } from "./biometrie/panel";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, LinkButton, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { age, dateFr, dateTimeFr, fcfa, fullName } from "@/lib/format";
import { ADM_STATUS, APPT_STATUS, ER_STATUS, RX_STATUS, INVOICE_STATUS, IMAGING_STATUS, LAB_STATUS, OPD_STATUS, TRIAGE } from "@/lib/labels";
import { getPayers, getTariffCategories, logAccess, rightsState } from "@/lib/refs";
import { BreakGlass } from "./break-glass";
import { FamilyCard } from "./family";
import { BILLING, CLINICAL, FRONT, LAB_ROLES, WARD_ROLES } from "@/lib/types";
import { updatePatient } from "../actions";
import { PatientFields } from "../patient-form";
import { addToQueue } from "../../opd/actions";
import { ProblemList } from "@/components/diagnoses-panel";

const OK: Record<string, string> = { cree: "Patient enregistré.", modifie: "Dossier mis à jour.", rdv: "Rendez-vous créé.", urgence: "Accès d'urgence ouvert pour 4 heures : il est enregistré et sera revu par l'administration.", diagnostic_maj: "Liste des problèmes mise à jour.", responsable: "Responsable enregistré.", responsable_retire: "Responsable retiré.", fusionne: "Dossiers fusionnés : toutes les données sont maintenant sur ce dossier." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const staff = await getStaff();
  const supabase = await createClient();
  const { data: p } = await supabase.from("patients").select("*").eq("id", id).maybeSingle();
  if (!p) {
    const { data: prot } = await supabase.rpc("protected_patient", { p_patient: id });
    if (prot?.confidential || prot?.out_of_scope) return <BreakGlass id={id} fileNumber={prot.file_number} error={sp.erreur} outOfScope={!prot.confidential && prot.out_of_scope} />;
    notFound();
  }
  await logAccess(id, "dossier");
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

  const bio = await (async () => {
    const { data: c } = await supabase.from("clinics").select("biometric_mode, biometric_agent_url").eq("id", staff.clinic_id).single();
    if (!c || c.biometric_mode === "desactive") return { mode: "desactive", url: "", enrolled: null };
    const { data: e } = await createServiceClient().from("patient_biometrics").select("finger, simulated, enrolled_at").eq("patient_id", id).maybeSingle();
    return { mode: c.biometric_mode as string, url: c.biometric_agent_url as string, enrolled: e };
  })();
  return (
    <>
      {p.deceased_at && <p className="mb-3 rounded-lg bg-ink px-3 py-2 text-sm text-white" data-decede>Patient décédé le {new Date(p.deceased_at).toLocaleDateString("fr-FR")}{death ? <> · <Link className="underline" href={`/deces/${death.id}`}>certificat n° {death.number}</Link></> : null}</p>}
      <PageHeader
        title={fullName(p)}
        subtitle={`Dossier ${p.file_number} · ${p.sex === "F" ? "Femme" : p.sex === "M" ? "Homme" : "Sexe non renseigné"}${a !== null ? ` · ${a} ans` : ""}${p.phone ? ` · ${p.phone}` : ""}`}
        actions={
          <>
            {can(staff, FRONT) && <form action={queue}><Submit variant="secondary" pendingText="…">Mettre en salle d&apos;attente</Submit></form>}
            {can(staff, FRONT) && <LinkButton variant="secondary" href={`/rendez-vous?nouveau=1&patient=${id}`}>+ Rendez-vous</LinkButton>}
            {can(staff, WARD_ROLES) && !current && <LinkButton variant="secondary" href={`/admissions/nouvelle?patient=${id}`}>Hospitaliser</LinkButton>}
            {can(staff, WARD_ROLES) && <LinkButton variant="secondary" href={`/urgences?patient=${id}`}>Urgences</LinkButton>}
            {can(staff, ["admin", "medecin"]) && <LinkButton variant="secondary" href={`/prescriptions/nouvelle?patient=${id}`}>Prescrire</LinkButton>}
            {can(staff, ["admin", "medecin", "infirmier"]) && <LinkButton variant="secondary" href={`/references/nouvelle?patient=${id}`}>Référer</LinkButton>}
            {can(staff, ["admin", "direction", "medecin", "infirmier", "accueil"]) && <LinkButton variant="secondary" href={`/patients/${id}/vaccination`}>Vaccination</LinkButton>}
            {can(staff, ["admin", "medecin", "infirmier", "direction"]) && a !== null && a < 5 && <LinkButton variant="secondary" href={`/patients/${id}/pcime`}>PCIME</LinkButton>}
            {can(staff, ["admin", "medecin", "infirmier", "direction"]) && <LinkButton variant="secondary" href={`/patients/${id}/programmes`}>Programmes</LinkButton>}
            {can(staff, ["admin", "accueil", "caisse", "medecin", "infirmier", "direction"]) && <LinkButton variant="secondary" href={`/patients/${id}/droits`}>Droits et identité nationale</LinkButton>}
            {can(staff, ["admin", "medecin", "qualite"]) && <LinkButton variant="secondary" href={`/patients/${id}/integrite`}>Intégrité du dossier</LinkButton>}
            {can(staff, ["admin", "medecin", "infirmier", "accueil"]) && !p.deceased_at && <LinkButton variant="secondary" href={`/patients/${id}/bracelet`}>Bracelet</LinkButton>}
            {can(staff, ["admin", "medecin", "infirmier", "accueil"]) && !p.deceased_at && !current && <LinkButton variant="secondary" href={`/admissions/pre-admissions?patient=${id}`}>Pré-admission</LinkButton>}
            {can(staff, ["admin", "caisse", "accueil", "medecin"]) && <LinkButton variant="secondary" href={`/devis/nouveau?patient=${id}`}>Devis</LinkButton>}
            {can(staff, ["admin", "caisse", "accueil", "direction", "comptable"]) && <LinkButton variant="secondary" href={`/patients/${id}/avances`}>Cautions et avoirs</LinkButton>}
            {can(staff, ["admin", "medecin", "accueil"]) && <LinkButton variant="secondary" href={`/telesante/nouvelle?patient=${id}`}>Téléconsultation</LinkButton>}
            {can(staff, ["admin", "accueil", "medecin", "infirmier", "caisse"]) && <LinkButton variant="secondary" href={`/patients/${id}/portail`}>Portail patient</LinkButton>}
            {can(staff, ["admin", "accueil", "medecin", "infirmier", "caisse"]) && <LinkButton variant="secondary" href={`/patients/${id}/carte`}>Carte patient</LinkButton>}
            {can(staff, ["admin", "medecin", "infirmier"]) && <LinkButton variant="secondary" href={`/telesante/expertise/nouvelle?patient=${id}`}>Demander un avis</LinkButton>}
            {can(staff, ["admin", "pharmacie", "medecin", "infirmier"]) && <LinkButton variant="secondary" href={`/pharmacie/vigilance/nouvelle?patient=${id}`}>Effet indésirable</LinkButton>}
            {can(staff, ["admin", "medecin"]) && <LinkButton variant="secondary" href={`/banque-de-sang/nouvelle?patient=${id}`}>Demande de sang</LinkButton>}
            {can(staff, ["admin", "medecin", "infirmier", "accueil", "labo", "imagerie"]) && <LinkButton variant="secondary" href={`/patients/${id}/pieces`}>Pièces jointes</LinkButton>}
            {can(staff, ["admin", "medecin", "infirmier", "direction"]) && a !== null && a >= 12 && a <= 55 && <LinkButton variant="secondary" href={`/patients/${id}/planification`}>Planification familiale</LinkButton>}
            {can(staff, ["admin", "direction", "medecin", "infirmier"]) && <LinkButton variant="secondary" href={`/patients/${id}/courbes`}>Courbes</LinkButton>}
            {can(staff, ["admin", "medecin", "infirmier", "accueil"]) && <LinkButton variant="secondary" href={`/patients/${id}/documents`}>Certificats et courriers</LinkButton>}
            {can(staff, ["admin", "medecin", "infirmier"]) && <LinkButton variant="secondary" prefetch={false} href={`/patients/${id}/ips`}>Résumé patient (IPS)</LinkButton>}
            {can(staff, ["admin", "medecin", "infirmier", "imagerie"]) && <LinkButton variant="secondary" href={`/comptes-rendus?patient=${id}`}>Comptes rendus</LinkButton>}
            {can(staff, BILLING) && <LinkButton href={`/factures/nouvelle?patient=${id}`}>+ Facture</LinkButton>}
          </>
        }
      />
      {sp.ok && <Notice tone="ok">{OK[sp.ok] ?? "Enregistré."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {(p.allergies ?? []).length > 0 && <Notice tone="danger"><b>Allergies :</b> {(p.allergies as string[]).join(", ")}</Notice>}
      <div className="mb-6 flex flex-wrap gap-2 text-sm">
        {rights === "ouverts" && <Badge tone="ok">Pris en charge {p.coverage_rate} % · {payer.data?.name}{p.rights_until ? ` · jusqu'au ${dateFr(p.rights_until)}` : ""}</Badge>}
        {rights === "expires" && <Badge tone="danger">Droits expirés le {dateFr(p.rights_until)} · {payer.data?.name}</Badge>}
        {rights === "aucun" && <Badge>Sans prise en charge</Badge>}
        {p.national_id && <Badge tone="info">ID national {p.national_id}</Badge>}
        {p.blood_group && <Badge tone="info">Groupe {p.blood_group}</Badge>}
        {(p.conditions ?? []).map((c: string) => <Badge key={c} tone="warn">{c}</Badge>)}
        {current && <Link href={`/admissions/${current.id}`}><Badge tone="primary">Hospitalisé · {current.ward?.name} · lit {current.bed?.number ?? "—"}</Badge></Link>}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          {can(staff, ["admin", "medecin", "infirmier", "direction"]) && <ProblemList patientId={id} back={`/patients/${id}`} editable={can(staff, CLINICAL)} />}
          {(admList.length > 0 || (ers.data ?? []).length > 0) && (
            <Card title="Hospitalisations et urgences">
              <Table head={["Date", "Type", "Détail", "Statut"]}>
                {[
                  ...admList.map((x) => (
                    <tr key={x.id}>
                      <Td><Link className="text-primary" href={`/admissions/${x.id}`}>{dateFr(x.admitted_at)}</Link></Td>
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
            <Card title="Imagerie" actions={can(staff, ["admin", "medecin", "infirmier"]) ? <Link className="text-sm font-semibold text-primary" href={`/imagerie/nouvelle?patient=${id}`}>+ Demande</Link> : undefined}>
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
        <div className="flex h-fit flex-col gap-6">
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
    </>
  );
}
