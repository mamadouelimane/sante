import Link from "next/link";
import { appointmentServiceSlug, publicServices } from "@/lib/public-services";
import { PLAN_STATE, type PlanRow } from "@/lib/complaints";
import { redirect } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, fcfa } from "@/lib/format";
import { portalSession, resultRows } from "@/lib/portal";
import { portalCancel, portalBook, portalLogout, portalPay } from "../actions";
import { getLang } from "@/lib/lang";
import { translator, type MsgKey } from "@/lib/i18n";
import { LangSwitch } from "@/components/lang-switch";
import { PortalNav } from "@/components/portal-nav";
import { InstallApp } from "@/components/install-app";

export const dynamic = "force-dynamic";
export const metadata = { title: "Mon dossier — portail patient", robots: { index: false } };

const TABS = [["accueil", "portail.tab.accueil"], ["resultats", "portail.tab.resultats"], ["ordonnances", "portail.tab.ordonnances"], ["factures", "portail.tab.factures"], ["rendez-vous", "portail.tab.rdv"]] as const satisfies readonly (readonly [string, MsgKey])[];
const ERR: Record<string, string> = { operateur: "Ce moyen de paiement n'est pas proposé par l'établissement.", facture: "Facture introuvable.", reglee: "Cette facture est déjà réglée.", paiement: "Le paiement n'a pas pu être lancé. Réessayez ou réglez à la caisse." };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const service = sp.vue === "rendez-vous" ? appointmentServiceSlug(sp.service) : null;
  const s = await portalSession();
  if (!s) redirect("/portail?erreur=session" + (sp.vue === "rendez-vous" ? "&vue=rendez-vous" : "") + (service ? `&service=${service}` : ""));
  const lang = await getLang(), tr = translator(lang);
  const vue = TABS.some(([k]) => k === sp.vue) ? sp.vue : "accueil";
  const db = createServiceClient();
  const { data: aiS } = await db.from("ai_settings").select("provider, allow_wolof").eq("clinic_id", s.clinic_id).maybeSingle();
  const assistantOn = !!aiS && aiS.provider !== "desactive" && aiS.allow_wolof;
  const { count: nKids } = await db.from("patient_guardians").select("id", { count: "exact", head: true }).eq("guardian_patient_id", s.patient_id).eq("legal", true);
  const pid = s.patient_id;
  const [{ data: p }, { data: clinic }, { data: labs }, { data: imgs }, { data: rx }, { data: inv }, { data: rdv }, { data: pay }] = await Promise.all([
    db.from("patients").select("first_name, last_name, file_number, birth_date, blood_group, allergies").eq("id", pid).single(),
    db.from("clinics").select("name, phone, address").eq("id", s.clinic_id).single(),
    db.from("lab_orders").select("id, created_at, items:lab_order_items(id, test_name, parameters), result:lab_results(results, comment, validated_at)").eq("patient_id", pid).eq("status", "validee").order("created_at", { ascending: false }).limit(50),
    db.from("imaging_orders").select("id, exam_name, validated_at, conclusion").eq("patient_id", pid).eq("status", "validee").order("validated_at", { ascending: false }).limit(30),
    db.from("prescriptions").select("id, number, created_at, status, verification_code, prescriber:profiles!prescriptions_prescriber_id_fkey(full_name), items:prescription_items(id, dose, route, frequency, duration_days, quantity, instructions, drug:drugs(dci, strength, form))")
      .eq("patient_id", pid).neq("status", "annulee").order("created_at", { ascending: false }).limit(30),
    db.from("invoices").select("id, number, issued_at, total, payer_amount, paid, status, verification_code").eq("patient_id", pid).neq("status", "annulee").order("issued_at", { ascending: false }).limit(50),
    db.from("appointments").select("id, start_at, status, reason, source, doctor:profiles!appointments_doctor_id_fkey(full_name)").eq("patient_id", pid).gte("start_at", new Date(Date.now() - 86400000).toISOString()).neq("status", "annule").order("start_at").limit(20),
    db.from("payment_accounts").select("provider").eq("clinic_id", s.clinic_id).eq("enabled", true),
  ]);
  type L = { id: string; created_at: string; items: { id: string; test_name: string; parameters: { name: string; unit?: string; min?: number; max?: number }[] | null }[]; result: { results: Record<string, Record<string, string>>; comment: string | null; validated_at: string } | { results: Record<string, Record<string, string>>; comment: string | null; validated_at: string }[] | null };
  const { count: unread } = await db.from("message_threads").select("id", { count: "exact", head: true }).eq("patient_id", pid).eq("patient_unread", true);
  const labList = ((labs ?? []) as unknown as L[]).map((l) => ({ ...l, result: Array.isArray(l.result) ? l.result[0] : l.result }));
  const invList = (inv ?? []).map((i) => ({ ...i, rest: Math.max(0, i.total - i.payer_amount - i.paid) }));
  const due = invList.reduce((t, i) => t + i.rest, 0);
  const { data: plans } = vue === "factures" ? await db.from("payment_plans").select("id, invoice:invoices(number)").eq("patient_id", pid).eq("status", "actif") : { data: [] };
  const schedules = await Promise.all((plans ?? []).map(async (pl) => ({ number: (pl.invoice as unknown as { number: number } | null)?.number, rows: ((await db.rpc("payment_plan_schedule", { p_plan: pl.id })).data ?? []) as PlanRow[] })));
  const providers = (pay ?? []).map((x) => x.provider as "wave" | "orange_money");
  const tab = (k: string, l: string) => <Link key={k} href={`/portail/espace?vue=${k}`} className={`whitespace-nowrap rounded-full px-3 py-1 text-sm font-semibold ${vue === k ? "bg-primary text-white" : "border border-line bg-surface text-muted"}`}>{l}</Link>;
  type R = { id: string; number: number; created_at: string; status: string; verification_code: string | null; prescriber: { full_name: string } | null; items: { id: string; dose: string; route: string; frequency: string; duration_days: number; quantity: number; instructions: string | null; drug: { dci: string; strength: string | null; form: string | null } }[] };

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-5 px-4 py-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted">{clinic?.name}</p>
          <h1 className="text-xl font-bold" data-patient>{p?.first_name} {p?.last_name}</h1>
          <p className="text-xs text-muted">Dossier {p?.file_number}{p?.birth_date ? ` · né(e) le ${dateFr(p.birth_date)}` : ""}</p>
        </div>
        <div className="flex flex-col items-end gap-2"><LangSwitch lang={lang} back={`/portail/espace?vue=${vue}`} /><form action={portalLogout}><button className="rounded-lg border border-line px-3 py-1.5 text-sm">{tr("portail.deconnexion")}</button></form></div>
      </header>
      <nav className="flex gap-2 overflow-x-auto pb-1">{TABS.map(([k, l]) => tab(k, tr(l)))}<Link href="/portail/messages" data-onglet-messages className="whitespace-nowrap rounded-full border border-line bg-surface px-3 py-1 text-sm font-semibold text-muted">{tr("portail.tab.messages")}{unread ? ` (${unread})` : ""}</Link><Link href="/portail/carnet" className="whitespace-nowrap rounded-full border border-line bg-surface px-3 py-1 text-sm font-semibold text-muted">Mon carnet</Link>{(nKids ?? 0) > 0 && <Link href="/portail/enfants" data-onglet-enfants className="whitespace-nowrap rounded-full border border-line bg-surface px-3 py-1 text-sm font-semibold text-muted">Mes enfants</Link>}<Link href="/portail/acces" data-onglet-acces className="whitespace-nowrap rounded-full border border-line bg-surface px-3 py-1 text-sm font-semibold text-muted">Qui a vu mon dossier</Link><Link href="/portail/sortie" className="whitespace-nowrap rounded-full border border-line bg-surface px-3 py-1 text-sm font-semibold text-muted">Mes plans de sortie</Link><Link href="/portail/demarches" className="whitespace-nowrap rounded-full border border-line bg-surface px-3 py-1 text-sm font-semibold text-muted">Mes démarches</Link><Link href="/portail/preferences" data-onglet-preferences className="whitespace-nowrap rounded-full border border-line bg-surface px-3 py-1 text-sm font-semibold text-muted">Mes préférences</Link>{assistantOn && <Link href="/portail/assistant" data-onglet-assistant className="whitespace-nowrap rounded-full border border-line bg-surface px-3 py-1 text-sm font-semibold text-muted">Assistant · Ndimbal</Link>}</nav>
      {vue === "accueil" && <InstallApp />}
      {sp.erreur && <p className="rounded-lg bg-danger-soft p-3 text-sm text-danger">{ERR[sp.erreur] ?? "Erreur."}</p>}

      {vue === "accueil" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Link href="/portail/espace?vue=resultats" className="rounded-xl border border-line bg-surface p-4"><div className="text-2xl font-bold">{labList.length + (imgs?.length ?? 0)}</div><div className="text-sm text-muted">{tr("portail.nb_resultats")}</div></Link>
          <Link href="/portail/espace?vue=ordonnances" className="rounded-xl border border-line bg-surface p-4"><div className="text-2xl font-bold">{rx?.length ?? 0}</div><div className="text-sm text-muted">{tr("portail.nb_ordonnances")}</div></Link>
          <Link href="/portail/espace?vue=factures" className="rounded-xl border border-line bg-surface p-4"><div className="text-2xl font-bold" data-reste>{fcfa(due)}</div><div className="text-sm text-muted">{tr("portail.reste")}</div></Link>
          <Link href="/portail/espace?vue=rendez-vous" className="rounded-xl border border-line bg-surface p-4"><div className="text-2xl font-bold">{rdv?.length ?? 0}</div><div className="text-sm text-muted">{tr("portail.nb_rdv")}</div></Link>
          {p?.allergies?.length ? <p className="rounded-xl bg-danger-soft p-3 text-sm text-danger sm:col-span-2">{tr("portail.allergies", { a: p.allergies.join(", ") })}</p> : null}
          <p className="text-xs text-muted sm:col-span-2">Les résultats apparaissent ici après validation par le biologiste ou le radiologue. Pour toute question sur un résultat, parlez-en à votre médecin{clinic?.phone ? ` ou appelez le ${clinic.phone}` : ""}.</p>
        </div>
      )}

      {vue === "resultats" && (
        <div className="flex flex-col gap-4">
          {labList.length === 0 && !imgs?.length && <p className="text-sm text-muted">{tr("portail.aucun")}</p>}
          {labList.map((l) => (
            <section key={l.id} className="rounded-xl border border-line bg-surface p-4" data-resultat>
              <h2 className="font-semibold">Analyses du {dateFr(l.created_at)}</h2>
              <p className="mb-2 text-xs text-muted">Validées le {dateTimeFr(l.result?.validated_at)}</p>
              {l.items.map((it) => {
                const rows = resultRows(it.parameters, l.result?.results?.[it.id]);
                return (
                  <div key={it.id} className="mb-2">
                    <h3 className="text-sm font-semibold">{it.test_name}</h3>
                    <table className="w-full text-sm"><tbody>
                      {rows.map((r) => (
                        <tr key={r.name} className="border-b border-line/50 last:border-0">
                          <td className="py-1">{r.name}</td>
                          <td className={`py-1 text-right font-semibold tabular-nums ${r.flag ? "text-danger" : ""}`} data-valeur={r.name}>{r.value} {r.unit}{r.flag ? (r.flag === "haut" ? " ↑" : " ↓") : ""}</td>
                          <td className="py-1 pl-3 text-right text-xs text-muted">{r.range}</td>
                        </tr>
                      ))}
                    </tbody></table>
                  </div>
                );
              })}
              {l.result?.comment && <p className="text-sm italic">{l.result.comment}</p>}
            </section>
          ))}
          {(imgs ?? []).map((i) => (
            <section key={i.id} className="rounded-xl border border-line bg-surface p-4">
              <h2 className="font-semibold">{i.exam_name}</h2><p className="mb-2 text-xs text-muted">Compte rendu validé le {dateTimeFr(i.validated_at)}</p>
              <p className="whitespace-pre-line text-sm">{i.conclusion}</p>
            </section>
          ))}
        </div>
      )}

      {vue === "ordonnances" && (
        <div className="flex flex-col gap-4">
          {(rx ?? []).length === 0 && <p className="text-sm text-muted">{tr("portail.aucun")}</p>}
          {((rx ?? []) as unknown as R[]).map((r) => (
            <section key={r.id} className="rounded-xl border border-line bg-surface p-4" data-ordonnance>
              <h2 className="font-semibold">Ordonnance n° {r.number} du {dateFr(r.created_at)}</h2>
              <p className="mb-2 text-xs text-muted">{r.prescriber?.full_name}{r.verification_code ? ` · code de vérification ${r.verification_code}` : ""}</p>
              <ul className="space-y-1 text-sm">{r.items.map((i) => (
                <li key={i.id}><b>{i.drug.dci} {i.drug.strength ?? ""}</b> — {i.dose}, {i.frequency}, pendant {i.duration_days} jour(s){i.instructions ? ` (${i.instructions})` : ""}</li>
              ))}</ul>
              {r.verification_code && <p className="mt-2 text-xs text-muted">Le pharmacien peut vérifier l&apos;authenticité sur <Link className="underline" href={`/verifier/${r.verification_code}`}>la page de vérification</Link>.</p>}
            </section>
          ))}
        </div>
      )}

      {vue === "factures" && (
        <div className="flex flex-col gap-3">
          <p className="text-sm">Reste à payer : <b>{fcfa(due)}</b></p>
          {schedules.map((sc, k) => (
            <section key={k} className="rounded-xl border border-line bg-surface p-4" data-portail-echeancier>
              <h2 className="mb-2 font-semibold">Échéancier — facture n° {sc.number}</h2>
              <ul className="flex flex-col gap-1 text-sm">{sc.rows.map((r) => (
                <li key={r.id} className="flex justify-between gap-2"><span>{dateFr(r.due_date)}</span><span className="tabular-nums">{fcfa(r.amount)}</span>
                  <span className={r.state === "en_retard" ? "font-semibold text-danger" : r.state === "payee" ? "text-ok" : "text-muted"}>{PLAN_STATE[r.state]?.label}</span></li>))}</ul>
            </section>))}
          {invList.length === 0 && <p className="text-sm text-muted">{tr("portail.aucun")}</p>}
          {invList.map((i) => (
            <section key={i.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4" data-facture={i.number}>
              <div>
                <h2 className="font-semibold">Facture n° {i.number} — {dateFr(i.issued_at)}</h2>
                <p className="text-xs text-muted">Total {fcfa(i.total)}{i.payer_amount ? ` · pris en charge ${fcfa(i.payer_amount)}` : ""} · payé {fcfa(i.paid)}</p>
              </div>
              {i.rest > 0 ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-danger">{fcfa(i.rest)}</span>
                  {providers.map((pr) => (
                    <form key={pr} action={portalPay.bind(null, i.id, pr)}><button className="rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-white">{tr("portail.payer", { p: pr === "wave" ? "Wave" : "Orange Money" })}</button></form>
                  ))}
                  {providers.length === 0 && <span className="text-xs text-muted">{tr("portail.caisse")}</span>}
                </div>
              ) : <span className="text-sm font-semibold text-ok">{tr("portail.reglee")}</span>}
            </section>
          ))}
        </div>
      )}

      {vue === "rendez-vous" && <Booking patientId={s.patient_id} clinicId={s.clinic_id} rdv={(rdv ?? []) as unknown as A[]} sp={sp} phone={clinic?.phone ?? null} tr={tr} />}
      <p className="text-center text-xs text-muted">{tr("portail.session")}</p>
      <PortalNav active={vue} unread={unread ?? 0} />
      {vue === "accueil" && <Link className="my-3 inline-block text-primary underline" href="/portail/pre-admissions">Préparer une admission</Link>}
    </main>
  );
}

type A = { id: string; start_at: string; status: string; reason: string | null; source: string; doctor: { full_name: string } | null };
type Tr = ReturnType<typeof translator>;

/** Rendez-vous à venir, annulation, et réservation d'un créneau libre. */
async function Booking({ patientId, clinicId, rdv, sp, phone, tr }: {
  patientId: string; clinicId: string; rdv: A[]; sp: Record<string, string>; phone: string | null; tr: Tr;
}) {
  const db = createServiceClient();
  const slug = appointmentServiceSlug(sp.service);
  const specialty = slug ? publicServices.get(slug) : undefined;
  const { data: department } = specialty ? await db.from("departments").select("id")
    .eq("clinic_id", clinicId).eq("code", specialty.departmentCode).eq("active", true).maybeSingle() : { data: null };
  const appointmentId = sp.ok === "rdv" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(sp.rdv ?? "") ? sp.rdv : null;
  const [availability, confirmation] = await Promise.all([
    !specialty || department ? db.rpc("free_slots", {
      p_clinic: clinicId, p_doctor: null, p_from: new Date().toISOString().slice(0, 10), p_days: 21,
      p_department: department?.id ?? null,
    }) : Promise.resolve({ data: [] }),
    appointmentId ? db.from("appointments")
      .select("id, start_at, status, reason, source, doctor:profiles!appointments_doctor_id_fkey(full_name)")
      .eq("id", appointmentId).eq("patient_id", patientId).eq("clinic_id", clinicId).eq("status", "prevu")
      .in("source", ["portail", "ussd", "whatsapp"]).gt("start_at", new Date().toISOString()).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const confirmed = confirmation.data as unknown as A | null;
  const appointments = confirmed && !rdv.some(({ id }) => id === confirmed.id) ? [confirmed, ...rdv] : rdv;
  const slots = (availability.data ?? []) as { doctor_id: string; start_at: string }[];
  const docIds = [...new Set(slots.map((x) => x.doctor_id))];
  const doctors = db.from("profiles").select("id, full_name").eq("clinic_id", clinicId).in("id", docIds).order("full_name");
  const { data: docs } = docIds.length && (!specialty || department)
    ? await (department ? doctors.eq("department_id", department.id) : doctors) : { data: [] };
  const doc = (docs ?? []).some((doctor) => doctor.id === sp.medecin) ? sp.medecin : null;
  const byDay = new Map<string, string[]>();
  for (const x of slots.filter((x) => x.doctor_id === doc)) { const d = x.start_at.slice(0, 10); byDay.set(d, [...(byDay.get(d) ?? []), x.start_at]); }
  const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  return (
    <div className="flex flex-col gap-3">
      {confirmed && <div id="confirmation" role="status" className="scroll-mt-5 rounded-lg bg-ok-soft p-4 text-sm text-ok" data-rdv-ok>
        <h2 className="text-base font-bold">Rendez-vous confirmé</h2>
        <p>{dateTimeFr(confirmed.start_at)}{confirmed.doctor?.full_name ? ` · ${confirmed.doctor.full_name}` : ""}.</p>
        <p>Présentez-vous 15 minutes avant.</p>
        <Link href={`/portail/preparer/${confirmed.id}`} className="mt-2 inline-block font-semibold underline">Préparer ma consultation</Link>
      </div>}
      {sp.ok === "prepare" && <p className="rounded-lg bg-ok-soft p-3 text-sm text-ok" data-prep-ok>Merci : vos réponses ont été transmises au médecin.</p>}
      {sp.ok === "annule" && <p className="rounded-lg bg-ok-soft p-3 text-sm text-ok">Rendez-vous annulé.</p>}
      {sp.erreur_rdv && <p className="rounded-lg bg-danger-soft p-3 text-sm text-danger" data-rdv-erreur>{sp.erreur_rdv}</p>}
      {appointments.length === 0 && <p className="text-sm text-muted">{tr("portail.aucun")}</p>}
      {appointments.map((a) => (
        <section key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface p-4" data-rdv>
          <div><h2 className="font-semibold">{dateTimeFr(a.start_at)}</h2><p className="text-sm">{a.doctor?.full_name ?? ""}{a.reason ? ` — ${a.reason}` : ""}</p></div>
          {a.status === "prevu" && new Date(a.start_at).getTime() > Date.now() + 2 * 3600000 && (
            <form action={portalCancel.bind(null, a.id)}><button className="rounded-lg border border-line px-3 py-1.5 text-sm" data-annuler-rdv>Annuler</button></form>
          )}
          {a.status === "prevu" && new Date(a.start_at).getTime() > Date.now() && <Link href={`/portail/preparer/${a.id}`} className="rounded-lg border border-primary px-3 py-1.5 text-sm text-primary" data-preparer-rdv>Préparer ma consultation</Link>}
        </section>
      ))}
      <section className="rounded-xl border border-line bg-surface p-4" data-prise-rdv>
        <h2 className="mb-2 font-semibold">{specialty ? `Créneaux · ${specialty.name}` : "Prendre un rendez-vous"}</h2>
        {specialty && <Link href="/portail/espace?vue=rendez-vous" className="mb-3 inline-block text-sm text-primary underline">Tous les services</Link>}
        {!docs?.length ? <p className="text-sm text-muted">Aucun créneau ouvert en ligne pour le moment{phone ? ` : appelez le ${phone}` : ""}.</p> : (
          <>
            <div className="mb-3 flex flex-wrap gap-2">
              {(docs ?? []).map((d) => <a key={d.id} href={`/portail/espace?vue=rendez-vous&medecin=${d.id}${slug ? `&service=${slug}` : ""}`} className={`rounded-full px-3 py-1 text-sm ${doc === d.id ? "bg-primary text-white" : "border border-line"}`} data-medecin={d.full_name}>{d.full_name}</a>)}
            </div>
            {doc && [...byDay.entries()].slice(0, 7).map(([d, times]) => (
              <div key={d} className="mb-3">
                <h3 className="mb-1 text-sm font-semibold first-letter:uppercase">{day(d)}</h3>
                <div className="flex flex-wrap gap-2">
                  {times.slice(0, 16).map((t) => (
                    <form key={t} action={portalBook.bind(null, doc, t, slug)}><button className="rounded-lg border border-primary px-2 py-1 text-sm text-primary" data-creneau={t}>{t.slice(11, 16)}</button></form>
                  ))}
                </div>
              </div>
            ))}
            {!doc && <p className="text-sm text-muted">Choisissez un médecin pour voir ses créneaux libres.</p>}
          </>
        )}
        <p className="mt-2 text-xs text-muted">Annulation possible en ligne jusqu&apos;à 2 heures avant. 3 rendez-vous en ligne à venir au maximum.</p>
      </section>
    </div>
  );
}
