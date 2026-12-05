import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Button, Card, LinkButton, PageHeader, Stat } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName, timeFr, todayISO } from "@/lib/format";
import { SPECIALTIES } from "@/lib/specialty-forms";
import { SERVICE_ROLES, SPACES } from "@/lib/service-spaces";
import { KIND_LABEL } from "@/lib/care-programs";
import { loadPrograms } from "@/lib/care-programs-store";
import { callPatient } from "../../opd/actions";

export const metadata = { title: "Espace du service" };
export const dynamic = "force-dynamic";
const VSTATUS: Record<string, [string, "warn" | "info" | "ok" | "neutral"]> = { attente: ["En attente", "warn"], en_cours: ["En consultation", "info"], terminee: ["Terminée", "ok"] };
type P = { id: string; first_name: string; last_name: string; file_number: string };

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const staff = await requireRole(SERVICE_ROLES);
  const { code } = await params;
  const supabase = await createClient();
  const { data: d } = await supabase.from("departments").select("id, code, name, pole, location, phone, head:profiles!departments_head_id_fkey(id, full_name), nurse:profiles!departments_nurse_manager_id_fkey(full_name)").eq("code", code.toUpperCase()).maybeSingle();
  if (!d) notFound();
  const space = SPACES[d.code] ?? { specialties: [], tools: [] };
  const programs = (await loadPrograms(supabase)).forService(d.code);
  const today = todayISO();
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const in7 = new Date(Date.now() + 7 * 864e5).toISOString();
  const { data: team } = await supabase.from("profiles").select("id, full_name, role").eq("department_id", d.id).eq("active", true).order("role").order("full_name");
  const teamIds = (team ?? []).map((t) => t.id);
  const none = ["00000000-0000-0000-0000-000000000000"];
  const [{ data: visits }, { data: rdv }, { data: adms }, { data: surg }, { data: exams }, { data: due }, { count: acts }, { count: cons30 }] = await Promise.all([
    supabase.from("opd_visits").select("id, queue_number, status, reason, created_at, patient:patients(id, first_name, last_name, file_number), doctor:profiles(full_name)").eq("department_id", d.id).eq("visit_date", today).neq("status", "annulee").order("queue_number"),
    supabase.from("appointments").select("id, start_at, status, reason, patient:patients(id, first_name, last_name, file_number), doctor:profiles(full_name)").in("doctor_id", teamIds.length ? teamIds : none).gte("start_at", `${today}T00:00:00Z`).lte("start_at", `${today}T23:59:59Z`).order("start_at"),
    supabase.from("admissions").select("id, admitted_at, reason, patient:patients(id, first_name, last_name, file_number), ward:wards!inner(name, department_id), bed:beds(number)").eq("status", "en_cours").eq("ward.department_id", d.id).order("admitted_at"),
    supabase.from("surgeries").select("id, procedure, scheduled_at, status, urgency, patient:patients(id, first_name, last_name, file_number)").in("surgeon_id", teamIds.length ? teamIds : none).gte("scheduled_at", `${today}T00:00:00Z`).lte("scheduled_at", in7).not("status", "in", "(annulee,terminee)").order("scheduled_at").limit(30),
    space.specialties.length ? supabase.from("specialty_exams").select("specialty, level").in("specialty", space.specialties).gte("created_at", since).limit(5000) : Promise.resolve({ data: [] }),
    space.specialties.length ? supabase.rpc("specialty_due", { p_horizon: 0 }) : Promise.resolve({ data: [] }),
    supabase.from("services").select("id", { count: "exact", head: true }).eq("department_id", d.id),
    supabase.from("opd_visits").select("id", { count: "exact", head: true }).eq("department_id", d.id).gte("visit_date", since.slice(0, 10)).neq("status", "annulee"),
  ]);
  type V = { id: string; queue_number: number; status: string; reason: string | null; created_at: string; patient: P | null; doctor: { full_name: string } | null };
  const vs = (visits ?? []) as unknown as V[];
  const rs = (rdv ?? []) as unknown as { id: string; start_at: string; status: string; reason: string | null; patient: P | null; doctor: { full_name: string } | null }[];
  const hs = (adms ?? []) as unknown as { id: string; admitted_at: string; reason: string | null; patient: P | null; ward: { name: string }; bed: { number: string } | null }[];
  const ss = (surg ?? []) as unknown as { id: string; procedure: string; scheduled_at: string; status: string; urgency: string | null; patient: P | null }[];
  const ex = (exams ?? []) as { specialty: string; level: string }[];
  const late = ((due ?? []) as { patient_id: string; first_name: string; last_name: string; file_number: string; specialty: string; form: string; days_late: number }[]).filter((x) => space.specialties.includes(x.specialty));
  const care = can(staff, ["admin", "medecin", "infirmier"]);
  const w = vs.filter((v) => v.status === "attente").length;
  return (
    <>
      <PageHeader title={d.name} subtitle={[d.pole, d.location, d.phone, (d.head as unknown as { full_name: string } | null)?.full_name ? `Chef de service : ${(d.head as unknown as { full_name: string }).full_name}` : null].filter(Boolean).join(" · ")}
        actions={<>
          {can(staff, ["admin", "medecin", "infirmier", "accueil"]) && <LinkButton href={`/opd?service=${d.id}`}>Ajouter un patient en consultation</LinkButton>}
          {(can(staff, ["admin", "direction"]) || (d.head as unknown as { id: string } | null)?.id === staff.id || (staff.role === "medecin" && staff.department_id === d.id)) && <LinkButton variant="secondary" href={`/services/${d.id}`}>Paramétrer le service</LinkButton>}
          <Link className="text-sm text-primary" href="/services-cliniques">← Services</Link>
        </>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3 xl:grid-cols-6" data-service-stats>
        <Stat label="En attente" value={String(w)} /><Stat label="Consultations du jour" value={String(vs.length)} hint={`${cons30 ?? 0} sur 30 jours`} />
        <Stat label="Rendez-vous du jour" value={String(rs.length)} /><Stat label="Hospitalisés" value={String(hs.length)} />
        <Stat label="Interventions (7 j)" value={String(ss.length)} /><Stat label="Suivis en retard" value={String(late.length)} />
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="File d'attente de la consultation">
          {vs.length === 0 ? <p className="text-sm text-muted">Aucun patient en consultation aujourd&apos;hui.</p> : (
            <ul className="divide-y divide-line text-sm" data-file>
              {vs.map((v) => (
                <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2" data-visite={v.patient?.file_number}>
                  <span><b className="tabular-nums">n° {v.queue_number}</b> · {v.patient ? <Link className="font-semibold text-primary" href={`/patients/${v.patient.id}`}>{fullName(v.patient)}</Link> : "—"} <span className="text-muted">{v.reason ?? ""}{v.doctor ? ` · ${v.doctor.full_name}` : ""}</span></span>
                  <span className="flex items-center gap-2"><Badge tone={VSTATUS[v.status]?.[1] ?? "neutral"}>{VSTATUS[v.status]?.[0] ?? v.status}</Badge>
                    {care && v.status === "attente" && <form action={callPatient.bind(null, v.id)}><Button className="px-3 py-1">Appeler</Button></form>}
                    {care && v.status === "en_cours" && <LinkButton className="px-3 py-1" href={`/opd/${v.id}`}>Ouvrir</LinkButton>}</span>
                </li>))}
            </ul>)}
        </Card>
        <Card title="Rendez-vous du jour">
          {rs.length === 0 ? <p className="text-sm text-muted">Aucun rendez-vous aujourd&apos;hui pour l&apos;équipe du service.</p> : (
            <ul className="divide-y divide-line text-sm" data-rdv>{rs.map((r) => <li key={r.id} className="py-2"><b>{timeFr(r.start_at)}</b> · {r.patient ? <Link className="text-primary" href={`/patients/${r.patient.id}`}>{fullName(r.patient)}</Link> : "—"} <span className="text-muted">{r.doctor?.full_name}{r.reason ? ` · ${r.reason}` : ""}</span></li>)}</ul>)}
        </Card>
        <Card title="Patients hospitalisés">
          {hs.length === 0 ? <p className="text-sm text-muted">Aucun patient hospitalisé dans les unités du service.</p> : (
            <ul className="divide-y divide-line text-sm" data-hospitalises>{hs.map((h) => <li key={h.id} className="py-2"><Link className="font-semibold text-primary" href={`/admissions/${h.id}`}>{h.patient ? fullName(h.patient) : "—"}</Link> <span className="text-muted">· {h.ward.name}{h.bed ? `, lit ${h.bed.number}` : ""} · depuis le {dateFr(h.admitted_at)}{h.reason ? ` · ${h.reason}` : ""}</span></li>)}</ul>)}
        </Card>
        <Card title="Programme opératoire (7 jours)">
          {ss.length === 0 ? <p className="text-sm text-muted">Aucune intervention programmée par l&apos;équipe.</p> : (
            <ul className="divide-y divide-line text-sm" data-bloc>{ss.map((s) => <li key={s.id} className="py-2"><b>{dateFr(s.scheduled_at)} {timeFr(s.scheduled_at)}</b> · <Link className="text-primary" href={`/bloc/${s.id}`}>{s.procedure}</Link> <span className="text-muted">· {s.patient ? fullName(s.patient) : ""}</span></li>)}</ul>)}
        </Card>
        {space.specialties.length > 0 && (
          <Card title="Examens de spécialité">
            <ul className="space-y-2 text-sm" data-examens>
              {space.specialties.filter((k) => SPECIALTIES[k]).map((k) => (
                <li key={k}>
                  <Link className="font-semibold text-primary" href={`/specialites/${k}`}>{SPECIALTIES[k].label}</Link>
                  <span className="ml-2 text-xs text-muted">{ex.filter((e) => e.specialty === k).length} examen(s) sur 30 j{ex.some((e) => e.specialty === k && e.level === "urgent") ? " · " : ""}</span>
                  {ex.some((e) => e.specialty === k && e.level === "urgent") && <Badge tone="danger">{ex.filter((e) => e.specialty === k && e.level === "urgent").length} urgent(s)</Badge>}
                  <div className="text-xs text-muted">{SPECIALTIES[k].forms.map((f) => f.label).join(" · ")}</div>
                </li>))}
            </ul>
            {late.length > 0 && (<>
              <div className="mt-4 text-sm font-semibold">Suivis en retard</div>
              <ul className="text-sm" data-suivis>{late.slice(0, 10).map((x, i) => <li key={i}><Link className="text-primary" href={`/patients/${x.patient_id}`}>{x.first_name} {x.last_name}</Link> <span className="text-muted">· {SPECIALTIES[x.specialty]?.forms.find((f) => f.key === x.form)?.label ?? x.form} · {x.days_late} j de retard</span></li>)}</ul>
            </>)}
          </Card>)}
        {(programs.length > 0 || can(staff, ["admin", "medecin"])) && (
          <Card title="Programmes de soins du service" actions={can(staff, ["admin", "medecin"]) ? <Link className="text-sm font-semibold text-primary" href={`/services-cliniques/${d.code}/programmes/parametrer`} data-parametrer>Paramétrer</Link> : undefined}>
            <ul className="flex flex-col gap-2 text-sm" data-programmes>
              {programs.length === 0 && <li className="text-muted">Aucun programme : créez le premier depuis « Paramétrer ».</li>}
              {programs.map((p) => (
                <li key={p.key}><Badge tone={p.kind === "suivi" ? "info" : p.kind === "parcours" ? "warn" : "ok"}>{KIND_LABEL[p.kind]}</Badge>{" "}
                  <Link className="font-semibold text-primary" href={`/services-cliniques/${d.code}/programmes/${p.key}`}>{p.title}</Link> <span className="text-xs text-muted">· {p.summary}</span></li>
              ))}
            </ul>
          </Card>
        )}
        <Card title="Outils du service">
          <ul className="grid gap-2 text-sm sm:grid-cols-2" data-outils>
            {space.tools.map((t) => <li key={t.href}><Link className="text-primary underline" href={t.href}>{t.label}</Link></li>)}
            <li><Link className="text-primary underline" href="/labo">Laboratoire</Link></li>
            <li><Link className="text-primary underline" href="/imagerie">Imagerie</Link></li>
            <li><Link className="text-primary underline" href="/comptes-rendus">Comptes rendus</Link></li>
            <li><Link className="text-primary underline" href="/rendez-vous">Agenda des rendez-vous</Link></li>
            <li><Link className="text-primary underline" href="/telesante">Avis à distance</Link></li>
          </ul>
        </Card>
        <Card title="Équipe du service">
          {(team ?? []).length === 0 ? <p className="text-sm text-muted">Aucun agent rattaché à ce service. L&apos;administrateur ou le chef de service rattache les agents depuis « Paramétrer le service ».</p> : (
            <ul className="grid gap-1 text-sm sm:grid-cols-2" data-equipe>{(team ?? []).map((t) => <li key={t.id}>{t.full_name} <span className="text-xs text-muted">({t.role})</span></li>)}</ul>)}
          <p className="mt-3 text-xs text-muted">{acts ?? 0} acte(s) au catalogue du service{can(staff, ["admin", "direction"]) ? " — tarifs dans la gestion du service" : ""}.</p>
        </Card>
      </div>
    </>
  );
}
