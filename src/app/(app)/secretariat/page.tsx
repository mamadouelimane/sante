import { Fragment } from "react";
import Link from "next/link";
import { Badge, Card, LinkButton, Notice, PageHeader, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { age, dateFr, dateTimeFr, fullName, timeFr, todayISO } from "@/lib/format";
import { APPT_STATUS } from "@/lib/labels";
import { CHANNEL, WORKFLOW, mySecretariatDepartments, specialtyOf } from "@/lib/secretariat";
import { vaccineStatus } from "@/lib/vaccines";
import { markAppointment } from "./actions";

export const metadata = { title: "Secrétariat de service" };
const OK: Record<string, string> = { arrive: "Arrivée enregistrée : la consultation est ouverte dans le service.", absent: "Absence enregistrée : le patient apparaît dans les relances.", pret: "Compte rendu transmis au médecin pour signature.", envoye: "Envoi enregistré." };
type P = { id: string; first_name: string; last_name: string; file_number: string; phone: string | null; birth_date?: string | null; sex?: string | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "medecin", "secretariat"]);
  const sp = await searchParams;
  const depts = await mySecretariatDepartments();
  if (!depts.length) return (<><PageHeader title="Secrétariat de service" /><Notice tone="info">Aucun service ne vous est rattaché. L&apos;administrateur rattache les secrétaires à leurs services dans Paramètres → Utilisateurs.</Notice></>);
  const { data: me } = await (await createClient()).from("profiles").select("department_id").eq("id", staff.id).maybeSingle();
  const dept = depts.find((d) => d.id === sp.service) ?? depts.find((d) => d.id === me?.department_id) ?? depts[0];
  const spec = specialtyOf(dept.name);
  const TABS: [string, string][] = [["jour", "Aujourd'hui"], ["comptes-rendus", "Comptes rendus"], ["relances", "Relances"], ["programme", "Programmé"],
    ...(spec === "pediatrie" ? [["vaccins", "Vaccins en retard"] as [string, string]] : spec === "gyneco" ? [["grossesses", "Suivi des grossesses"] as [string, string]] : [])];
  const vue = TABS.some(([k]) => k === sp.vue) ? sp.vue : "jour";
  const supabase = await createClient();
  const admin = createServiceClient();
  const date = sp.date ?? todayISO();
  const [{ data: ov }, { data: docs }] = await Promise.all([
    supabase.rpc("secretariat_overview", { p_dept: dept.id }),
    admin.from("profiles").select("id, full_name").eq("clinic_id", staff.clinic_id).eq("department_id", dept.id).eq("active", true).or("role.eq.medecin,extra_roles.cs.{medecin}").order("full_name"),
  ]);
  const o = (ov ?? {}) as Record<string, number | null>;
  // plusieurs médecins par service : vue d'ensemble ou filtre sur un médecin
  const doctorIds = (docs ?? []).map((d) => d.id);
  const doc = doctorIds.includes(sp.medecin) ? sp.medecin : "";
  const ids = doc ? [doc] : doctorIds.length ? doctorIds : ["00000000-0000-0000-0000-000000000000"];
  const docName = new Map((docs ?? []).map((d) => [d.id, d.full_name]));
  const href = (q: Record<string, string>) => `/secretariat?${new URLSearchParams({ service: dept.id, vue, ...(doc ? { medecin: doc } : {}), ...(sp.date ? { date: sp.date } : {}), ...q })}`;
  const doctorBar = (counts: Map<string, number>, what: string) => doctorIds.length > 1 && (
    <nav aria-label="Médecins du service" className="mb-4 flex flex-wrap gap-2" data-doctor-bar>
      {[["", "Tous les médecins", [...counts.values()].reduce((x, y) => x + y, 0)] as [string, string, number], ...(docs ?? []).map((d) => [d.id, d.full_name, counts.get(d.id) ?? 0] as [string, string, number])].map(([id, name, n]) => (
        <Link key={id || "tous"} href={href({ medecin: id })} aria-current={doc === id ? "true" : undefined} title={`${n} ${what}`}
          className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm ${doc === id ? "border-primary bg-primary text-white" : "border-line-strong bg-surface text-ink-2 hover:border-primary/50"}`}>
          {name}<span className={`rounded-full px-1.5 text-xs tabular-nums ${doc === id ? "bg-white/20" : "bg-line"}`}>{n}</span></Link>))}
    </nav>);

  let content: React.ReactNode = null;
  if (vue === "jour") {
    const { data } = await supabase.from("appointments").select("id, start_at, status, reason, doctor_id, patient:patients(id, first_name, last_name, file_number, phone)")
      .in("doctor_id", doctorIds.length ? doctorIds : ids).gte("start_at", `${date}T00:00:00Z`).lte("start_at", `${date}T23:59:59Z`).neq("status", "annule").order("start_at");
    const all = (data ?? []) as unknown as { id: string; start_at: string; status: string; reason: string | null; doctor_id: string; patient: P | null }[];
    const counts = new Map<string, number>(); for (const a of all) counts.set(a.doctor_id, (counts.get(a.doctor_id) ?? 0) + 1);
    const rows = doc ? all.filter((a) => a.doctor_id === doc) : [...all].sort((x, y) => (docName.get(x.doctor_id) ?? "").localeCompare(docName.get(y.doctor_id) ?? "") || x.start_at.localeCompare(y.start_at));
    content = (<>{doctorBar(counts, "rendez-vous ce jour")}
      <Card title={`Agenda ${doc ? `de ${docName.get(doc)}` : "du service"} · ${dateFr(date)}`} actions={<div className="flex gap-2"><LinkButton variant="secondary" href={href({ date: new Date(new Date(date).getTime() - 864e5).toISOString().slice(0, 10) })}>← Veille</LinkButton><LinkButton variant="secondary" href={href({ date: new Date(new Date(date).getTime() + 864e5).toISOString().slice(0, 10) })}>Lendemain →</LinkButton><LinkButton href={`/rendez-vous?nouveau=1&date=${date}${doc ? `&medecin=${doc}` : ""}`}>+ Rendez-vous</LinkButton></div>}>
        <Table head={["Heure", "Patient", "Médecin", "Motif", "État", ""]} empty={doctorIds.length ? "Aucun rendez-vous ce jour." : "Aucun médecin n'est rattaché à ce service (Paramètres → Utilisateurs)."}>
          {rows.map((a, i) => (<Fragment key={a.id}>
            {!doc && doctorIds.length > 1 && a.doctor_id !== rows[i - 1]?.doctor_id && (
              <tr data-doctor-group><td colSpan={6} className="bg-bg px-4 py-2 text-sm font-semibold">{docName.get(a.doctor_id)} · {counts.get(a.doctor_id)} rendez-vous</td></tr>)}
            <tr data-agenda={a.status}>
              <Td className="tabular-nums">{timeFr(a.start_at)}</Td>
              <Td>{a.patient ? <><Link className="font-semibold text-primary" href={`/patients/${a.patient.id}`}>{fullName(a.patient)}</Link><div className="text-xs text-muted">{a.patient.file_number}{a.patient.phone ? ` · ${a.patient.phone}` : ""}</div></> : "—"}</Td>
              <Td className="text-sm">{docName.get(a.doctor_id) ?? "—"}</Td>
              <Td className="text-sm text-muted">{a.reason ?? "—"}</Td>
              <Td><Badge tone={APPT_STATUS[a.status]?.tone}>{APPT_STATUS[a.status]?.label}</Badge></Td>
              <Td>{a.status === "prevu" && (
                <div className="flex gap-2">
                  <form action={markAppointment.bind(null, a.id, "arrive", dept.id, date)}><Submit className="h-9 px-3 py-0">Arrivé</Submit></form>
                  <form action={markAppointment.bind(null, a.id, "absent", dept.id, date)}><Submit variant="secondary" className="h-9 px-3 py-0">Absent</Submit></form>
                </div>)}</Td>
            </tr></Fragment>
          ))}
        </Table>
      </Card></>
    );
  } else if (vue === "comptes-rendus") {
    const { data } = await supabase.from("clinical_reports").select("id, number, title, status, workflow, created_at, signed_at, sent_at, sent_channel, patient:patients(first_name, last_name, file_number), author_id, author:profiles!clinical_reports_author_id_fkey(full_name)")
      .eq("department_id", dept.id).not("workflow", "is", null).order("created_at", { ascending: false }).limit(200);
    type R = { id: string; number: number; title: string; status: string; workflow: string; created_at: string; signed_at: string | null; sent_at: string | null; sent_channel: string | null; patient: P; author: { full_name: string } | null };
    const every = (data ?? []) as unknown as (R & { author_id: string })[];
    const counts = new Map<string, number>(); for (const r of every) if (r.workflow !== "envoye") counts.set(r.author_id, (counts.get(r.author_id) ?? 0) + 1);
    const all = doc ? every.filter((r) => r.author_id === doc) : every;
    const groups: [string, R[]][] = [["a_mettre_en_forme", all.filter((r) => r.workflow === "a_mettre_en_forme")], ["a_envoyer", all.filter((r) => r.workflow === "a_envoyer")], ["a_signer", all.filter((r) => r.workflow === "a_signer")], ["envoye", all.filter((r) => r.workflow === "envoye").slice(0, 15)]];
    content = (
      <div className="flex flex-col gap-6">
        {doctorBar(counts, "comptes rendus en cours")}
        {groups.map(([k, list]) => (
          <Card key={k} title={`${WORKFLOW[k].label} (${list.length})`}>
            <Table head={["N°", "Patient", "Compte rendu", "Médecin", k === "envoye" ? "Envoyé" : "Depuis"]} empty="Rien pour l'instant.">
              {list.map((r) => {
                const days = Math.floor((Date.now() - new Date(r.created_at).getTime()) / 864e5);
                return (
                  <tr key={r.id} data-cr={k}>
                    <Td><Link className="font-semibold text-primary" href={`/secretariat/compte-rendu/${r.id}?service=${dept.id}`}>{r.number}</Link></Td>
                    <Td>{fullName(r.patient)}<div className="text-xs text-muted">{r.patient.file_number}</div></Td>
                    <Td className="text-sm">{r.title}</Td>
                    <Td className="text-sm">{r.author?.full_name ?? "—"}</Td>
                    <Td className={`text-sm ${k !== "envoye" && days >= 7 ? "font-semibold text-danger" : ""}`}>{k === "envoye" ? `${dateFr(r.sent_at)} · ${CHANNEL[r.sent_channel ?? ""] ?? ""}` : `${days} j`}</Td>
                  </tr>);
              })}
            </Table>
          </Card>
        ))}
        <p className="text-sm text-muted">Le médecin confie un brouillon ou une dictée au secrétariat depuis le compte rendu (« Confier au secrétariat »). Une fois mis en forme, il lui est renvoyé pour signature ; signé, il revient ici pour l&apos;envoi.</p>
      </div>
    );
  } else if (vue === "relances") {
    const since = new Date(Date.now() - 30 * 864e5).toISOString();
    const { data } = await supabase.from("appointments").select("id, start_at, reason, doctor_id, patient:patients(id, first_name, last_name, file_number, phone)").in("doctor_id", doctorIds.length ? doctorIds : ids).eq("status", "absent").gte("start_at", since).order("start_at", { ascending: false });
    const rows = (data ?? []) as unknown as { id: string; start_at: string; reason: string | null; doctor_id: string; patient: P | null }[];
    const pids = [...new Set(rows.map((r) => r.patient?.id).filter(Boolean))] as string[];
    const { data: future } = pids.length ? await supabase.from("appointments").select("patient_id").in("patient_id", pids).in("status", ["prevu", "arrive"]).gte("start_at", new Date().toISOString()) : { data: [] };
    const rebooked = new Set((future ?? []).map((f) => f.patient_id));
    const pending = rows.filter((r) => r.patient && !rebooked.has(r.patient.id));
    const counts = new Map<string, number>(); for (const r of pending) counts.set(r.doctor_id, (counts.get(r.doctor_id) ?? 0) + 1);
    const todo = doc ? pending.filter((r) => r.doctor_id === doc) : pending;
    content = (<>{doctorBar(counts, "patients à recontacter")}
      <Card title={`Patients absents à recontacter (${todo.length})`}>
        <Table head={["Rendez-vous manqué", "Patient", "Téléphone", "Médecin", "Motif", ""]} empty="Aucun patient à recontacter sur les 30 derniers jours.">
          {todo.map((r) => (
            <tr key={r.id} data-relance>
              <Td className="text-sm">{dateTimeFr(r.start_at)}</Td>
              <Td><Link className="font-semibold text-primary" href={`/patients/${r.patient!.id}`}>{fullName(r.patient!)}</Link></Td>
              <Td className="whitespace-nowrap tabular-nums">{r.patient!.phone ?? "—"}</Td>
              <Td className="text-sm">{docName.get(r.doctor_id) ?? "—"}</Td>
              <Td className="text-sm text-muted">{r.reason ?? "—"}</Td>
              <Td><LinkButton variant="secondary" href={`/rendez-vous?nouveau=1&patient=${r.patient!.id}&medecin=${r.doctor_id}`}>Reprogrammer</LinkButton></Td>
            </tr>))}
        </Table>
      </Card></>
    );
  } else if (vue === "programme") {
    const to = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
    const { data: wards } = await admin.from("wards").select("id").eq("clinic_id", staff.clinic_id).eq("department_id", dept.id);
    const wardIds = (wards ?? []).map((w) => w.id);
    const [{ data: pre }, { data: surg }] = await Promise.all([
      admin.from("pre_admissions").select("id, planned_on, kind, reason, status, ward_id, doctor_id, patient:patients(id, first_name, last_name, file_number, phone)").eq("clinic_id", staff.clinic_id).gte("planned_on", todayISO()).lte("planned_on", to).not("status", "in", "(admise,annulee)").order("planned_on"),
      admin.from("surgeries").select("id, scheduled_at, procedure, status, surgeon_id, patient:patients(id, first_name, last_name, file_number)").eq("clinic_id", staff.clinic_id).in("surgeon_id", ids).gte("scheduled_at", new Date().toISOString()).lte("scheduled_at", `${to}T23:59:59Z`).neq("status", "annulee").order("scheduled_at"),
    ]);
    const preRows = ((pre ?? []) as unknown as { id: string; planned_on: string; kind: string; reason: string | null; ward_id: string | null; doctor_id: string | null; patient: P }[]).filter((x) => (x.ward_id && wardIds.includes(x.ward_id)) || (x.doctor_id && doctorIds.includes(x.doctor_id)));
    content = (
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={`Entrées programmées · 14 jours (${preRows.length})`}>
          <Table head={["Date", "Patient", "Motif"]} empty="Aucune entrée programmée.">
            {preRows.map((x) => <tr key={x.id}><Td className="text-sm">{dateFr(x.planned_on)}</Td><Td><Link className="font-semibold text-primary" href={`/patients/${x.patient.id}`}>{fullName(x.patient)}</Link></Td><Td className="text-sm text-muted">{x.reason ?? x.kind}</Td></tr>)}
          </Table>
        </Card>
        <Card title={`Interventions programmées · 14 jours (${(surg ?? []).length})`}>
          <Table head={["Date", "Patient", "Intervention"]} empty="Aucune intervention programmée.">
            {((surg ?? []) as unknown as { id: string; scheduled_at: string; procedure: string; patient: P }[]).map((x) => <tr key={x.id}><Td className="text-sm">{dateTimeFr(x.scheduled_at)}</Td><Td><Link className="font-semibold text-primary" href={`/patients/${x.patient.id}`}>{fullName(x.patient)}</Link></Td><Td className="text-sm">{x.procedure}</Td></tr>)}
          </Table>
        </Card>
      </div>
    );
  } else if (vue === "vaccins") {
    const since = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
    const born = new Date(Date.now() - 5 * 365.25 * 864e5).toISOString().slice(0, 10);
    const { data: visits } = await admin.from("opd_visits").select("patient:patients!inner(id, first_name, last_name, file_number, phone, birth_date, sex, deceased_at)")
      .eq("clinic_id", staff.clinic_id).eq("department_id", dept.id).gte("visit_date", since).gte("patient.birth_date", born).is("patient.deceased_at", null).limit(3000);
    const byId = new Map<string, P>();
    for (const v of (visits ?? []) as unknown as { patient: P }[]) byId.set(v.patient.id, v.patient);
    const kids = [...byId.values()];
    const given: { patient_id: string; vaccine: string; dose: number; given_on: string }[] = [];
    for (let i = 0; i < kids.length; i += 150) {
      const { data } = await admin.from("vaccinations").select("patient_id, vaccine, dose, given_on").in("patient_id", kids.slice(i, i + 150).map((k) => k.id));
      given.push(...((data ?? []) as typeof given));
    }
    const late = kids.map((k) => ({ k, doses: vaccineStatus(k.birth_date ?? null, k.sex ?? null, given.filter((g) => g.patient_id === k.id)).filter((d) => d.status === "en_retard") }))
      .filter((x) => x.doses.length).sort((a, b) => b.doses.length - a.doses.length);
    content = (
      <Card title={`Enfants du service avec des vaccins en retard (${late.length})`}>
        <Table head={["Enfant", "Âge", "Doses en retard", "Téléphone", ""]} empty="Tous les enfants suivis dans le service sont à jour.">
          {late.map(({ k, doses }) => (
            <tr key={k.id} data-vaccin-retard>
              <Td><Link className="font-semibold text-primary" href={`/patients/${k.id}`}>{fullName(k)}</Link><div className="text-xs text-muted">{k.file_number}</div></Td>
              <Td className="text-sm">{(() => { const m = Math.floor((Date.now() - new Date(k.birth_date!).getTime()) / (30.44 * 864e5)); return m < 24 ? `${m} mois` : `${age(k.birth_date!)} ans`; })()}</Td>
              <Td className="text-sm"><b>{doses.length}</b> · {doses.slice(0, 4).map((d) => d.label).join(", ")}{doses.length > 4 ? "…" : ""}</Td>
              <Td className="whitespace-nowrap tabular-nums">{k.phone ?? "—"}</Td>
              <Td><LinkButton variant="secondary" href={`/rendez-vous?nouveau=1&patient=${k.id}`}>Convoquer</LinkButton></Td>
            </tr>))}
        </Table>
      </Card>
    );
  } else if (vue === "grossesses") {
    const { data: preg } = await admin.from("pregnancies").select("id, lmp, edd, risk_factors, patient:patients(id, first_name, last_name, file_number, phone), anc:anc_visits(visit_date, next_visit)").eq("clinic_id", staff.clinic_id).eq("status", "en_cours").limit(500);
    const today = todayISO();
    const rows = ((preg ?? []) as unknown as { id: string; lmp: string | null; edd: string | null; risk_factors: string[] | null; patient: P; anc: { visit_date: string; next_visit: string | null }[] }[]).map((g) => {
      const last = [...g.anc].sort((a, b) => b.visit_date.localeCompare(a.visit_date))[0];
      const sa = g.lmp ? Math.floor((Date.now() - new Date(g.lmp).getTime()) / (7 * 864e5)) : null;
      const late = !!last?.next_visit && last.next_visit < today;
      const soon = !!g.edd && g.edd >= today && g.edd <= new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
      return { ...g, last, sa, late, soon, cpn: g.anc.length };
    }).sort((a, b) => Number(b.late) - Number(a.late) || Number(b.soon) - Number(a.soon) || (a.edd ?? "").localeCompare(b.edd ?? ""));
    const { count: births } = await supabase.from("civil_declarations").select("id", { count: "exact", head: true }).eq("kind", "naissance").eq("status", "a_transmettre");
    content = (
      <div className="flex flex-col gap-4">
        <Notice tone="info">Déclarations de naissance préparées et pas encore transmises : <b>{births ?? 0}</b>. <Link className="font-semibold text-primary" href="/etat-civil">Ouvrir l&apos;état civil</Link></Notice>
        <Card title={`Grossesses suivies (${rows.length})`}>
          <Table head={["Patiente", "Terme", "Consultations prénatales", "Prochain rendez-vous", "À faire"]} empty="Aucune grossesse en cours.">
            {rows.map((g) => (
              <tr key={g.id} data-grossesse={g.late ? "retard" : g.soon ? "terme" : "suivi"}>
                <Td><Link className="font-semibold text-primary" href={`/patients/${g.patient.id}`}>{fullName(g.patient)}</Link><div className="text-xs text-muted">{g.patient.file_number}{g.patient.phone ? ` · ${g.patient.phone}` : ""}</div></Td>
                <Td className="text-sm">{g.sa !== null ? `${g.sa} SA` : "—"}{g.edd ? ` · terme ${dateFr(g.edd)}` : ""}</Td>
                <Td className="text-sm">{g.cpn}{g.last ? ` · dernière le ${dateFr(g.last.visit_date)}` : ""}</Td>
                <Td className={`text-sm ${g.late ? "font-semibold text-danger" : ""}`}>{g.last?.next_visit ? dateFr(g.last.next_visit) : "—"}</Td>
                <Td className="text-sm">{g.late ? "Relancer : CPN manquée" : g.soon ? "Accouchement dans le mois : préparer l'admission" : (g.risk_factors ?? []).length ? `À risque : ${(g.risk_factors ?? []).join(", ")}` : "—"}</Td>
              </tr>))}
          </Table>
        </Card>
      </div>
    );
  }

  return (
    <>
      <PageHeader title={`Secrétariat · ${dept.name}`} subtitle={doctorIds.length ? `${doctorIds.length} médecin${doctorIds.length > 1 ? "s" : ""} : ${(docs ?? []).map((d) => d.full_name).join(", ")}` : "Aucun médecin rattaché au service"}
        actions={depts.length > 1 ? (
          <form className="flex w-full min-w-0 items-center gap-2 sm:w-auto"><input type="hidden" name="vue" value={vue} />
            <select name="service" defaultValue={dept.id} className="h-10 min-w-0 flex-1 rounded-[10px] border border-line-strong bg-surface px-3 text-sm" aria-label="Service">{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
            <button className="h-10 rounded-[10px] border border-line-strong bg-surface px-3 text-sm font-semibold">Changer</button></form>) : undefined} />
      {can(staff, ["admin", "medecin", "secretariat"]) && <div className="mb-4"><LinkButton variant="secondary" href="/secretariat/agendas">Agenda hebdomadaire</LinkButton></div>}
      {can(staff, ["admin", "secretariat"]) && <div className="mb-4"><LinkButton href="/secretariat/premieres-visites">Premières visites · Demandes de rappel</LinkButton></div>}
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <section aria-label="Indicateurs du secrétariat" className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5" data-sec-stats>
        {[["À mettre en forme", o.a_mettre_en_forme, "comptes-rendus"], ["À envoyer", o.a_envoyer, "comptes-rendus"], ["Chez le médecin pour signature", o.a_signer, "comptes-rendus"],
          ["Délai médian jusqu'à l'envoi", o.delai_envoi_jours === null || o.delai_envoi_jours === undefined ? "—" : `${String(o.delai_envoi_jours).replace(".", ",")} j`, "comptes-rendus"],
          ["Rendez-vous non honorés · 30 j", `${o.absents_30j ?? 0}${o.rdv_30j ? ` / ${o.rdv_30j}` : ""}`, "relances"]].map(([l, v, t]) => (
          <Link key={String(l)} href={href({ vue: String(t) })} className="rounded-[var(--radius-card)] border border-line bg-surface p-4 hover:border-primary/40">
            <div className="font-[family-name:var(--font-display)] text-[26px] font-bold tabular-nums">{String(v ?? 0)}</div><div className="text-sm text-muted">{l}</div>
          </Link>))}
      </section>
      <nav aria-label="Listes du secrétariat" className="mb-5 flex gap-1 overflow-x-auto border-b border-line">
        {TABS.map(([k, l]) => <Link key={k} href={`/secretariat?service=${dept.id}&vue=${k}${doc ? `&medecin=${doc}` : ""}`} aria-current={vue === k ? "page" : undefined}
          className={`whitespace-nowrap border-b-2 px-3 py-3 text-sm ${vue === k ? "border-primary font-semibold text-primary" : "border-transparent text-ink-2 hover:text-ink"}`}>{l}</Link>)}
      </nav>
      {content}
    </>
  );
}
