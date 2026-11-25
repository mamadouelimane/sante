import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr } from "@/lib/format";
import { ROLE_LABEL, STATE, THEME } from "@/lib/cpd";
import { cancelEnrollment, closeSession, enroll, planSession, saveCourse, seedCourses } from "./actions";
import { announce, evaluate } from "./cours/actions";
import { Textarea } from "@/components/ui";

export const metadata = { title: "Formation continue" };
const OK: Record<string, string> = { annonce: "Annonce envoyée aux agents concernés.", avis: "Merci pour votre avis.", formation: "Formation enregistrée.", catalogue: "Catalogue de base chargé.", session: "Session planifiée.", inscrit: "Inscription enregistrée.", annule: "Inscription annulée.", cloture: "Session close : attestations délivrées aux présents qui ont réussi." };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const me = await getStaff();
  const sp = await searchParams;
  const mgr = can(me, ["admin", "rh", "qualite"]);
  const viewer = can(me, ["admin", "rh", "qualite", "direction"]);
  const VUES = [["sessions", "Sessions"], ["mes-formations", "Mes formations"], ["cours", "Cours en ligne"], ["catalogue", "Catalogue"], ...(viewer ? [["conformite", "Conformité de l'équipe"]] : [])] as [string, string][];
  const vue = VUES.some(([k]) => k === sp.vue) ? sp.vue : "sessions";
  const supabase = await createClient();
  const [{ data: courses }, { data: sessions }, { data: mine }] = await Promise.all([
    supabase.from("training_courses").select("id, title, theme, hours, mandatory_roles, validity_months, provider, active").order("title"),
    supabase.from("training_sessions").select("id, starts_at, place, trainer, capacity, status, course:training_courses(id, title, hours), enr:training_enrollments(id, profile_id, status, passed, person:profiles!training_enrollments_profile_id_fkey(full_name))").neq("status", "annulee").order("starts_at", { ascending: false }).limit(60),
    supabase.from("training_enrollments").select("id, status, passed, completed_on, certificate_code, session:training_sessions(id, starts_at, place, course:training_courses(id, title, hours, validity_months))").eq("profile_id", me.id).order("created_at", { ascending: false }),
  ]);
  type S = { id: string; starts_at: string; place: string | null; trainer: string | null; capacity: number; status: string; course: { id: string; title: string; hours: number } | null; enr: { id: string; profile_id: string; status: string; passed: boolean | null; person: { full_name: string } | null }[] };
  const ss = (sessions ?? []) as unknown as S[];
  const now = new Date().toISOString();
  const { data: compliance } = vue === "conformite" && viewer ? await supabase.rpc("training_compliance") : { data: [] };
  type C = { profile_id: string; full_name: string; role: string; course_id: string; title: string; last_done: string | null; due: string | null; state: string };
  const comp = (compliance ?? []) as C[];
  const { data: staffList } = mgr ? await supabase.from("profiles").select("id, full_name").eq("active", true).order("full_name") : { data: [] };
  // obligations de l'agent connecté
  const myDue = (courses ?? []).filter((c) => c.active && (c.mandatory_roles as string[]).includes(me.role));
  type M = { id: string; status: string; passed: boolean | null; completed_on: string | null; certificate_code: string | null; session: { id: string; starts_at: string; place: string | null; course: { id: string; title: string; hours: number; validity_months: number | null } | null } | null };
  const mineList = (mine ?? []) as unknown as M[];
  const [{ data: onlinePass }, { data: myEvals }] = await Promise.all([
    supabase.from("course_attempts").select("id, created_at, course_id").eq("profile_id", me.id).eq("passed", true),
    supabase.from("training_evaluations").select("session_id").eq("profile_id", me.id),
  ]);
  const evaluated = new Set((myEvals ?? []).map((e) => e.session_id));

  return (
    <>
      <PageHeader title="Formation continue" subtitle="Formations obligatoires par métier, sessions, attestations vérifiables et suivi des recyclages" />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <nav className="mb-6 flex flex-wrap gap-1 border-b border-line">
        {VUES.map(([k, l]) => <Link key={k} href={k === "cours" ? "/formation-continue/cours" : `/formation-continue?vue=${k}`} className={`-mb-px border-b-2 px-3 py-2 text-sm ${vue === k ? "border-primary font-semibold text-primary" : "border-transparent text-muted"}`}>{l}</Link>)}
      </nav>

      {vue === "sessions" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="flex flex-col gap-3 lg:col-span-2">
            {ss.length === 0 && <p className="text-sm text-muted">Aucune session.</p>}
            {ss.map((s) => {
              const active = s.enr.filter((e) => e.status !== "annule");
              const mineE = s.enr.find((e) => e.profile_id === me.id && e.status !== "annule");
              const past = s.starts_at <= now;
              return (
                <div key={s.id} className="rounded-xl border border-line bg-surface p-4" data-session={s.course?.title}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <b>{s.course?.title}</b>
                    {s.status === "realisee" ? <Badge tone="ok">Réalisée</Badge> : <Badge tone="info">{active.length} / {s.capacity} inscrits</Badge>}
                  </div>
                  <p className="text-sm text-muted">{dateTimeFr(s.starts_at)}{s.place ? ` · ${s.place}` : ""}{s.trainer ? ` · ${s.trainer}` : ""} · {s.course?.hours} h</p>
                  {s.status === "planifiee" && !past && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {mgr && <form action={announce.bind(null, null, s.id, "/formation-continue?vue=sessions")}><Submit variant="ghost" data-announce-session>Annoncer</Submit></form>}
                      {mineE ? <Badge tone="ok">Vous êtes inscrit</Badge> : <form action={enroll.bind(null, s.id, null)}><Submit variant="secondary">M&apos;inscrire</Submit></form>}
                      {mgr && (
                        <form action={enroll.bind(null, s.id, null)} className="flex gap-1" data-inscrire-agent>
                          <Select name="profile_id" aria-label="Agent" className="w-52">{(staffList ?? []).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</Select>
                          <Submit variant="secondary">Inscrire</Submit>
                        </form>
                      )}
                    </div>
                  )}
                  {mgr && s.status === "planifiee" && past && active.length > 0 && (
                    <form action={closeSession.bind(null, s.id)} className="mt-3 border-t border-line pt-3" data-cloturer>
                      <p className="mb-2 text-sm font-semibold">Feuille de présence</p>
                      <ul className="grid gap-1 text-sm sm:grid-cols-2">
                        {active.map((e) => (
                          <li key={e.id} className="flex items-center gap-3" data-presence={e.person?.full_name}>
                            <label className="flex items-center gap-1"><input type="checkbox" name="present" value={e.profile_id} defaultChecked /> {e.person?.full_name}</label>
                            <label className="flex items-center gap-1 text-xs text-muted"><input type="checkbox" name="failed" value={e.profile_id} /> échec</label>
                          </li>
                        ))}
                      </ul>
                      <Submit className="mt-2">Clore la session</Submit>
                    </form>
                  )}
                  {s.status === "realisee" && <p className="mt-1 text-xs text-muted">{active.filter((e) => e.passed).length} attestation(s), {active.filter((e) => e.status === "absent").length} absent(s)</p>}
                </div>
              );
            })}
          </div>
          {mgr && (
            <Card title="Planifier une session">
              <form action={planSession} className="flex flex-col gap-3" data-planifier-session>
                <Field label="Formation"><Select name="course_id" required>{(courses ?? []).filter((c) => c.active).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</Select></Field>
                <div className="grid grid-cols-2 gap-2"><Field label="Date"><Input type="date" name="date" required /></Field><Field label="Heure"><Input type="time" name="time" defaultValue="09:00" /></Field></div>
                <Field label="Lieu"><Input name="place" placeholder="Salle de réunion" /></Field>
                <Field label="Formateur"><Input name="trainer" /></Field>
                <Field label="Places"><Input name="capacity" inputMode="numeric" defaultValue="15" /></Field>
                <Submit>Planifier</Submit>
              </form>
            </Card>
          )}
        </div>
      )}

      {vue === "mes-formations" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <Table head={["Formation", "Date", "Résultat", ""]} empty="Aucune formation suivie ni inscription.">
              {mineList.map((e) => (
                <tr key={e.id} data-ma-formation={e.session?.course?.title}>
                  <Td>{e.session?.course?.title}<div className="text-xs text-muted">{e.session?.course?.hours} h</div></Td>
                  <Td className="text-sm">{e.session ? dateFr(e.session.starts_at) : "—"}</Td>
                  <Td>{e.status === "inscrit" ? <Badge tone="info">Inscrit</Badge> : e.status === "annule" ? <Badge>Annulé</Badge> : e.status === "absent" ? <Badge tone="warn">Absent</Badge> : e.passed ? <Badge tone="ok">Réussie</Badge> : <Badge tone="danger">Non validée</Badge>}</Td>
                  <Td>{e.status === "present" && e.session && !evaluated.has(e.session.id) && e.session.course && (
                      <details className="mb-1 text-sm" data-evaluer><summary className="cursor-pointer text-primary">Donner mon avis</summary>
                        <form action={evaluate.bind(null, e.session.course.id, e.session.id, "/formation-continue?vue=mes-formations")} className="mt-2 flex flex-col gap-1">
                          <Select name="rating" defaultValue="4" aria-label="Satisfaction">{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>Satisfaction {n}/5</option>)}</Select>
                          <Select name="usefulness" defaultValue="4" aria-label="Utilité">{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>Utilité {n}/5</option>)}</Select>
                          <Textarea name="comment" rows={2} placeholder="Commentaire" aria-label="Commentaire" /><Submit variant="secondary">Envoyer</Submit></form></details>)}
                    {e.certificate_code ? <Link className="text-sm text-primary underline" href={`/formation-continue/attestation/${e.id}`}>Attestation</Link>
                    : e.status === "inscrit" ? <form action={cancelEnrollment.bind(null, e.id)}><button className="text-sm text-danger">Annuler</button></form> : null}</Td>
                </tr>
              ))}
            </Table>
          </div>
          <Card title="Mes formations obligatoires">
            {myDue.length === 0 ? <p className="text-sm text-muted">Aucune formation obligatoire pour votre métier.</p> : (
              <ul className="flex flex-col gap-2 text-sm" data-mes-obligations>
                {myDue.map((c) => {
                  const done = [...mineList.filter((e) => e.passed && e.session?.course?.title === c.title).map((e) => e.completed_on!), ...(onlinePass ?? []).filter((a) => a.course_id === c.id).map((a) => String(a.created_at).slice(0, 10))].sort().pop();
                  const due = done && c.validity_months ? new Date(new Date(done).setMonth(new Date(done).getMonth() + c.validity_months)).toISOString().slice(0, 10) : null;
                  const state = !done ? "jamais" : due && due < now.slice(0, 10) ? "expiree" : "a_jour";
                  return <li key={c.id} className="flex items-start justify-between gap-2"><span>{c.title}{due && <span className="block text-xs text-muted">valable jusqu&apos;au {dateFr(due)}</span>}</span><Badge tone={STATE[state].tone}>{STATE[state].label}</Badge></li>;
                })}
              </ul>
            )}
          </Card>
        </div>
      )}

      {vue === "catalogue" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            {mgr && (courses ?? []).length === 0 && <form action={seedCourses} className="mb-4"><Submit variant="secondary">Charger le catalogue de base (formations réglementaires)</Submit></form>}
            <Table head={["Formation", "Thème", "Durée", "Obligatoire pour", "Validité"]} empty="Aucune formation au catalogue.">
              {(courses ?? []).map((c) => (
                <tr key={c.id} data-formation={c.title}>
                  <Td className="font-semibold">{c.title}{c.provider && <div className="text-xs font-normal text-muted">{c.provider}</div>}</Td>
                  <Td className="text-sm">{THEME[c.theme]}</Td><Td>{c.hours} h</Td>
                  <Td className="text-xs">{(c.mandatory_roles as string[]).length ? (c.mandatory_roles as string[]).map((r) => ROLE_LABEL[r]).join(", ") : "Facultative"}</Td>
                  <Td className="text-sm">{c.validity_months ? `${c.validity_months} mois` : "Permanente"}</Td>
                </tr>
              ))}
            </Table>
          </div>
          {mgr && (
            <Card title="Nouvelle formation">
              <form action={saveCourse} className="flex flex-col gap-3" data-nouvelle-formation>
                <Field label="Titre"><Input name="title" required /></Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Thème"><Select name="theme">{Object.entries(THEME).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
                  <Field label="Durée (heures)"><Input name="hours" inputMode="decimal" required /></Field>
                </div>
                <Field label="Validité (mois, vide = permanente)"><Input name="validity" inputMode="numeric" /></Field>
                <fieldset className="text-sm"><legend className="mb-1 font-semibold">Obligatoire pour</legend>
                  <div className="grid grid-cols-2 gap-1">{Object.entries(ROLE_LABEL).map(([k, l]) => <label key={k} className="flex items-center gap-1"><input type="checkbox" name="roles" value={k} /> {l}</label>)}</div>
                </fieldset>
                <Field label="Organisme"><Input name="provider" /></Field>
                <Submit>Enregistrer</Submit>
              </form>
            </Card>
          )}
        </div>
      )}

      {vue === "conformite" && (
        <>
          <div className="mb-6 grid gap-4 sm:grid-cols-4" data-conformite-stats>
            <Stat label="Obligations suivies" value={comp.length} />
            <Stat label="À jour" value={comp.length ? `${Math.round((100 * comp.filter((c) => c.state === "a_jour").length) / comp.length)} %` : "—"} />
            <Stat label="À renouveler (60 jours)" value={comp.filter((c) => c.state === "a_renouveler").length} />
            <Stat label="Expirées ou jamais suivies" value={comp.filter((c) => c.state === "expiree" || c.state === "jamais").length} />
          </div>
          <Table head={["Agent", "Formation obligatoire", "Dernière réussite", "Échéance", "État"]} empty="Aucune formation obligatoire au catalogue.">
            {comp.filter((c) => c.state !== "a_jour" || sp.tout).map((c) => (
              <tr key={c.profile_id + c.course_id} data-conformite={`${c.full_name}|${c.title}`}>
                <Td>{c.full_name}<div className="text-xs text-muted">{ROLE_LABEL[c.role]}</div></Td><Td className="text-sm">{c.title}</Td>
                <Td className="text-sm">{c.last_done ? dateFr(c.last_done) : "—"}</Td><Td className="text-sm">{c.due ? dateFr(c.due) : "—"}</Td>
                <Td><Badge tone={STATE[c.state].tone}>{STATE[c.state].label}</Badge></Td>
              </tr>
            ))}
          </Table>
          <p className="mt-2 text-sm"><Link className="text-primary underline" href={sp.tout ? "/formation-continue?vue=conformite" : "/formation-continue?vue=conformite&tout=1"}>{sp.tout ? "N'afficher que les écarts" : "Afficher aussi les agents à jour"}</Link></p>
        </>
      )}
    </>
  );
}
