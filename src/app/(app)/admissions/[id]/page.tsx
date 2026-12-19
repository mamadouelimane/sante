import Link from "next/link";
import { confirmWardArrival } from "../../urgences/actions";
import { dischargeDraft } from "@/lib/discharge-draft";
import { addContact, removeContact } from "./proches-actions";
import { notFound } from "next/navigation";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { logAccess } from "@/lib/refs";
import { dateFr, dateTimeFr, days, fcfa, fullName } from "@/lib/format";
import { ADM_SOURCE, ADM_STATUS } from "@/lib/labels";
import { rightsState } from "@/lib/refs";
import { BILLING, WARD_ROLES } from "@/lib/types";
import { dischargePatient, transferBed, updateStay } from "../actions";
import { CLINICAL } from "@/lib/types";
import { DiagnosesPanel, IcdDatalist } from "@/components/diagnoses-panel";
import { ClinicalAssistant } from "@/components/clinical-assistant";
import { ActsPanel } from "@/components/acts-panel";
import { billStay } from "../../factures/actions";
import { Dictation } from "@/components/dictation";
import { aiOn, getAi } from "@/lib/ai-settings";

export const metadata = { title: "Séjour" };
const OK: Record<string, string> = { proche: "Proche ajouté : il reçoit un premier SMS.", proche_retire: "Ce proche ne sera plus informé.", admis: "Patient admis : le lit est maintenant occupé.", transfere: "Transfert effectué : l'ancien lit passe en nettoyage.", sorti: "Sortie enregistrée : le lit passe en nettoyage.", modifie: "Séjour mis à jour.", diagnostic: "Diagnostic ajouté.", diagnostic_maj: "Diagnostic mis à jour.", suggestion_ecartee: "Suggestion écartée : elle ne sera plus proposée pour ce séjour.", acte: "Acte tracé.", acte_annule: "Acte annulé.", avis_synthese: "Merci, votre avis sur la synthèse est enregistré.", mdo: "Diagnostic ajouté. Maladie à déclaration obligatoire : une fiche de notification est ouverte dans Surveillance et la direction est alertée." };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const draftWanted = sp.brouillon === "1";
  const staff = await requireRole([...WARD_ROLES, "direction"]);
  const supabase = await createClient();
  const draft = draftWanted ? await dischargeDraft(supabase, id) : "";
  const { data: contactsRaw } = await supabase.from("admission_contacts").select("id, name, relationship, phone").eq("admission_id", id).is("removed_at", null).order("created_at");
  const contacts = contactsRaw ?? [];
  const dictee = aiOn(await getAi(supabase), "dictee");
  const { data: a } = await supabase.from("admissions")
    .select("*, patient:patients(id, first_name, last_name, file_number, birth_date, sex, phone, allergies, conditions, blood_group, payer_id, coverage_rate, rights_until, payer:payers(name)), ward:wards(id, name, daily_rate), bed:beds(id, number, room), doctor:profiles!admissions_doctor_id_fkey(id, full_name)")
    .eq("id", id).maybeSingle();
  if (!a) notFound();
  const { data: handoff } = a.source === "urgences" && can(staff, CLINICAL)
    ? await supabase.from("er_visits").select("ward_handoff_received_at")
        .eq("admission_id", id).not("ward_handoff_started_at", "is", null).maybeSingle()
    : { data: null };
  type P = { id: string; first_name: string; last_name: string; file_number: string; birth_date: string | null; sex: string | null; phone: string | null; allergies: string[]; conditions: string[]; blood_group: string | null; payer_id: string | null; coverage_rate: number; rights_until: string | null; payer: { name: string } | null };
  const p = a.patient as P;
  const { data: emergency } = a.source === "urgences"
    ? await supabase.from("er_visits").select("id").eq("admission_id", id).order("arrived_at", { ascending: false }).limit(1).maybeSingle()
    : { data: null };
  const ward = a.ward as { id: string; name: string; daily_rate: number };
  const bed = a.bed as { id: string; number: string; room: string | null } | null;
  const doctor = a.doctor as { id: string; full_name: string } | null;
  const open = a.status === "en_cours";
  const writable = can(staff, WARD_ROLES);
  const n = days(a.admitted_at, a.discharged_at);
  const { data: sc } = await supabase.rpc("stay_charges", { p_admission: id });
  const stay = (sc ?? []) as { ref: string; kind: string; label: string; days: number; unit_price: number }[];
  const cost = stay.length ? stay.reduce((t, x) => t + x.days * x.unit_price, 0) : n * ward.daily_rate;
  const supp = stay.filter((x) => x.kind === "supplement").reduce((t, x) => t + x.days * x.unit_price, 0);
  const rights = rightsState(p);
  const share = rights === "ouverts" ? Math.round(((cost - supp) * p.coverage_rate) / 100) : 0;

  const [{ data: freeBeds }, { data: doctors }] = await Promise.all([
    open ? supabase.from("beds").select("id, number, ward:wards(name)").eq("status", "libre").order("number") : Promise.resolve({ data: [] }),
    supabase.from("profiles").select("id, full_name").eq("role", "medecin").eq("active", true).order("full_name"),
  ]);

  await logAccess(p.id, "sejour", id);
  return (
    <>
      <PageHeader
        title={`Séjour n° ${a.number} — ${fullName(p)}`}
        subtitle={`${ward.name}${bed ? ` · lit ${bed.number}${bed.room ? ` (${bed.room})` : ""}` : ""} · entré le ${dateTimeFr(a.admitted_at)}${a.discharged_at ? ` · sorti le ${dateTimeFr(a.discharged_at)}` : ""}`}
        actions={<>
          <LinkButton variant="secondary" href={`/patients/${p.id}`}>Dossier patient</LinkButton>
          {emergency && <LinkButton variant="secondary" href={`/urgences/${emergency.id}`}>Passage aux urgences</LinkButton>}
          {can(staff, ["admin", "accueil"]) && <LinkButton variant="secondary" href={`/caisse/encaisser?patient=${p.id}`}>Compte financier</LinkButton>}
          {can(staff, ["admin", "medecin", "infirmier", "direction"]) && <LinkButton variant="secondary" href={`/admissions/${id}/engagements`}>Engagements du séjour</LinkButton>}
          {can(staff, ["admin", "medecin", "infirmier"]) && <LinkButton variant="secondary" href={`/admissions/${id}/soins`}>Dossier de soins</LinkButton>}
          {can(staff, ["admin", "medecin", "infirmier", "direction", "qualite"]) && <LinkButton variant="secondary" href={`/admissions/${id}/securite`}>Sécurité des soins</LinkButton>}
          {can(staff, ["admin", "medecin", "infirmier", "pharmacie"]) && <LinkButton variant="secondary" href={`/admissions/${id}/conciliation`}>Conciliation médicamenteuse</LinkButton>}
          {!open && <LinkButton variant="secondary" href={`/admissions/${id}/sortie`}>Imprimer le bulletin de sortie</LinkButton>}
          {open && can(staff, ["admin", "medecin"]) && <LinkButton variant="secondary" href={`/prescriptions/nouvelle?patient=${p.id}&sejour=${id}`}>Prescrire</LinkButton>}
          {can(staff, ["admin", "medecin"]) && <LinkButton variant="secondary" href={`/comptes-rendus/nouveau?patient=${p.id}&sejour=${id}`}>Compte rendu</LinkButton>}
          {open && can(staff, ["admin", "medecin"]) && <LinkButton variant="secondary" href={`/deces/nouveau?patient=${p.id}`}>Déclarer le décès</LinkButton>}
          {can(staff, BILLING) && <form action={billStay.bind(null, id, null)}><Submit>Facturer le séjour</Submit></form>}
          {can(staff, ["admin", "medecin", "infirmier", "direction", "qualite"]) && <><LinkButton variant="secondary" href={`/admissions/${id}/reanimation`}>Réanimation</LinkButton><LinkButton variant="secondary" href={`/admissions/${id}/kine`}>Kinésithérapie</LinkButton><LinkButton variant="secondary" href={`/admissions/${id}/nutrition`}>Nutrition</LinkButton><LinkButton variant="secondary" href={`/admissions/${id}/parcours`}>Parcours de soins</LinkButton></>}
        </>}
      />
      {sp.ok && <Notice tone="ok">{OK[sp.ok] ?? "Enregistré."}</Notice>}
      {writable && <Link href={`/lits/sorties/taches?sejour=${id}`} className="mb-4 inline-block text-primary underline">Plan de sortie</Link>}
      {handoff && <Card title="Remise du patient par les urgences" className="mb-4">
        {handoff.ward_handoff_received_at
          ? <p>Arrivée confirmée le {dateTimeFr(handoff.ward_handoff_received_at)}.</p>
          : a.status === "en_cours" && <form action={confirmWardArrival.bind(null, id)}>
            <Submit>Confirmer la réception du patient dans le service</Submit>
          </form>}
      </Card>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {(p.allergies ?? []).length > 0 && <Notice tone="danger"><b>Allergies :</b> {p.allergies.join(", ")}</Notice>}
      {open && !a.rights_checked && rights !== "aucun" && <Notice tone="warn">Les droits de prise en charge n&apos;ont pas encore été vérifiés pour ce séjour.</Notice>}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card title="Séjour">
            <dl className="grid gap-3 text-sm sm:grid-cols-3">
              <div><dt className="text-muted">Statut</dt><dd><Badge tone={ADM_STATUS[a.status]?.tone}>{ADM_STATUS[a.status]?.label}</Badge></dd></div>
              <div><dt className="text-muted">Provenance</dt><dd>{ADM_SOURCE[a.source] ?? a.source}</dd></div>
              <div><dt className="text-muted">Durée</dt><dd className="font-semibold">{n} jour(s)</dd></div>
              <div><dt className="text-muted">Motif</dt><dd>{a.reason ?? "—"}</dd></div>
              <div><dt className="text-muted">Diagnostic</dt><dd>{a.diagnosis ?? "—"}</dd></div>
              <div><dt className="text-muted">Médecin</dt><dd>{doctor?.full_name ?? "—"}</dd></div>
            </dl>
            {a.discharge_summary && <div className="mt-4 rounded-lg bg-bg p-3 text-sm"><b>Compte rendu de sortie :</b><p className="mt-1 whitespace-pre-wrap">{a.discharge_summary}</p></div>}
            {open && writable && (
              <form action={updateStay.bind(null, id)} className="mt-5 grid gap-3 border-t border-line pt-4 sm:grid-cols-3">
                <Field label="Diagnostic"><Input name="diagnosis" defaultValue={a.diagnosis ?? ""} /></Field>
                <Field label="Médecin responsable">
                  <Select name="doctor_id" defaultValue={doctor?.id ?? ""}><option value="">—</option>{(doctors ?? []).map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}</Select>
                </Field>
                <Field label="Sortie prévue le"><Input type="date" name="expected_discharge" defaultValue={a.expected_discharge ?? ""} /></Field>
                <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" name="rights_checked" value="1" defaultChecked={a.rights_checked} className="h-4 w-4" /> Droits vérifiés</label>
                <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" name="companion" value="1" defaultChecked={a.companion} className="h-4 w-4" /> Lit accompagnant</label>
                <div className="sm:col-span-3"><Submit variant="secondary">Mettre à jour</Submit></div>
              </form>
            )}
          </Card>

          {open && writable && (
            <Card title="Transfert de lit">
              {(freeBeds ?? []).length === 0 ? <p className="text-sm text-muted">Aucun lit libre.</p> : (
                <form action={transferBed.bind(null, id)} className="flex flex-wrap items-end gap-3">
                  <Field label="Nouveau lit" className="min-w-64 flex-1">
                    <Select name="bed_id" required defaultValue="">
                      <option value="" disabled>— Choisir —</option>
                      {((freeBeds ?? []) as unknown as { id: string; number: string; ward: { name: string } }[]).map((b) => <option key={b.id} value={b.id}>{b.ward.name} — lit {b.number}</option>)}
                    </Select>
                  </Field>
                  <Submit variant="secondary">Transférer</Submit>
                </form>
              )}
            </Card>
          )}

          {can(staff, ["admin", "medecin", "infirmier", "direction"]) && (
            <>
              <IcdDatalist />
              <DiagnosesPanel patientId={p.id} admissionId={id} back={`/admissions/${id}`} editable={open && can(staff, CLINICAL)} title="Diagnostics du séjour (CIM-10)" />
              <ActsPanel patientId={p.id} admissionId={id} back={`/admissions/${id}`} edit={open && can(staff, ["admin", "medecin", "infirmier"])} />
              {can(staff, ["admin", "medecin", "infirmier"]) && <ClinicalAssistant patientId={p.id} admissionId={id} back={`/admissions/${id}`} editable={open}
                text={[a.reason, a.diagnosis, a.discharge_summary].filter(Boolean).join(". ")} />}
            </>
          )}
          {open && can(staff, ["admin", "medecin", "infirmier", "accueil"]) && (
            <Card title="Proches à informer">
              <span id="proches" />
              <p className="mb-2 text-sm text-muted">Avec l&apos;accord du patient, le proche reçoit par SMS les nouvelles non médicales du séjour : service, changement de service, sortie prévue, sortie. Jamais de diagnostic ni de résultat.</p>
              {contacts.length > 0 && <ul className="mb-3 divide-y divide-line text-sm" data-proches>{contacts.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 py-1.5"><span>{c.name}{c.relationship ? ` (${c.relationship})` : ""} · {c.phone}</span>
                  <form action={removeContact.bind(null, id, c.id)}><Submit variant="ghost" className="px-2 py-0.5 text-xs" pendingText="…">Ne plus informer</Submit></form></li>))}</ul>}
              <form action={addContact.bind(null, id)} className="grid gap-2 sm:grid-cols-3" data-form-proche>
                <Input name="name" placeholder="Nom du proche" required /><Input name="relationship" placeholder="Lien (fils, épouse…)" /><Input name="phone" placeholder="Téléphone" required />
                <label className="flex items-center gap-2 text-sm sm:col-span-3"><input type="checkbox" name="consent" /> Le patient a donné son accord pour que ce proche soit informé</label>
                <div className="sm:col-span-3"><Submit variant="secondary">Ajouter le proche</Submit></div>
              </form>
            </Card>
          )}
          {open && writable && (
            <Card title="Sortie du patient"><span id="sortie" />
              <form action={dischargePatient.bind(null, id)} className="grid gap-4 sm:grid-cols-2">
                <Field label="Mode de sortie">
                  <Select name="status" defaultValue="sortie">
                    <option value="sortie">Retour à domicile</option>
                    <option value="transfere">Transfert vers un autre établissement</option>
                    <option value="decede">Décès</option>
                  </Select>
                </Field>
                <Field label="Diagnostic de sortie en clair" hint="Le diagnostic principal codé CIM-10 est obligatoire (cadre ci-dessus)."><Input name="diagnosis" defaultValue={a.diagnosis ?? ""} /></Field>
                <Field label="Compte rendu de sortie *" className="sm:col-span-2">
                  <Textarea name="discharge_summary" required placeholder="Évolution, traitement de sortie, rendez-vous de contrôle…" defaultValue={draft} rows={draft ? 10 : undefined} data-cr-sortie />
                  <p className="mt-1 text-xs">{draft ? <span className="text-warn" data-brouillon>Brouillon assemblé à partir du séjour : relisez, corrigez et complétez les parties « à compléter » avant d&apos;enregistrer.</span>
                    : <Link className="text-primary" href={`/admissions/${id}?brouillon=1#sortie`} data-preparer-brouillon>Préparer un brouillon à partir du séjour</Link>}</p>
                  {dictee && <Dictation target="discharge_summary" label="compte rendu de sortie" />}
                </Field>
                <div className="sm:col-span-2"><Submit variant="danger">Enregistrer la sortie</Submit></div>
              </form>
            </Card>
          )}
        </div>

        <div className="flex flex-col gap-6">
          <Card title="Patient">
            <dl className="grid gap-2 text-sm">
              <div><dt className="text-muted">Dossier</dt><dd><Link className="text-primary" href={`/patients/${p.id}`}>{p.file_number}</Link></dd></div>
              <div><dt className="text-muted">Naissance</dt><dd>{dateFr(p.birth_date)} · {p.sex === "F" ? "Femme" : p.sex === "M" ? "Homme" : "—"}</dd></div>
              <div><dt className="text-muted">Téléphone</dt><dd>{p.phone ?? "—"}</dd></div>
              <div><dt className="text-muted">Groupe sanguin</dt><dd>{p.blood_group ?? "—"}</dd></div>
              <div><dt className="text-muted">Antécédents</dt><dd>{(p.conditions ?? []).join(", ") || "—"}</dd></div>
            </dl>
          </Card>
          <Card title="Estimation des frais de séjour">
            <dl className="grid gap-2 text-sm">
              {stay.length ? stay.map((x) => <div key={x.ref} className="flex justify-between gap-2" data-stay={x.kind}><dt>{x.label} — {x.days} × {fcfa(x.unit_price)}</dt><dd className="tabular-nums">{fcfa(x.days * x.unit_price)}</dd></div>)
                : <div className="flex justify-between"><dt>{n} j × {fcfa(ward.daily_rate)}</dt><dd className="font-semibold tabular-nums">{fcfa(cost)}</dd></div>}
              <div className="flex justify-between font-semibold"><dt>Total séjour</dt><dd className="tabular-nums" data-stay-total={cost}>{fcfa(cost)}</dd></div>
              <div className="flex justify-between"><dt>Part {p.payer?.name ?? "organisme"} ({rights === "ouverts" ? p.coverage_rate : 0} %{supp ? ", hors suppléments" : ""})</dt><dd className="tabular-nums">− {fcfa(share)}</dd></div>
              <div className="flex justify-between border-t border-line pt-2 font-bold"><dt>Reste à charge patient</dt><dd className="tabular-nums">{fcfa(cost - share)}</dd></div>
            </dl>
            <p className="mt-3 text-xs text-muted">« Facturer le séjour » ajoute les journées et les médicaments délivrés non encore facturés ; la part de l&apos;organisme est appliquée automatiquement.</p>
          </Card>
        </div>
      </div>
    </>
  );
}
