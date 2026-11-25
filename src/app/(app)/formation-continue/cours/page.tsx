import Link from "next/link";
import { Badge, Card, PageHeader } from "@/components/ui";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { COURSE_MODE, THEME } from "@/lib/cpd";

export const metadata = { title: "Cours en ligne" };

export default async function Page() {
  const me = await getStaff();
  const mgr = can(me, ["admin", "rh", "qualite"]);
  const supabase = await createClient();
  let q = supabase.from("training_courses").select("id, title, theme, hours, description, mode, online_open, mandatory_roles, validity_months, lessons:course_lessons(id)").eq("active", true).order("title");
  if (!mgr) q = q.eq("online_open", true);
  const [{ data: courses }, { data: views }, { data: attempts }] = await Promise.all([
    q,
    supabase.from("course_lesson_views").select("lesson_id").eq("profile_id", me.id),
    supabase.from("course_attempts").select("course_id, passed, score, created_at").eq("profile_id", me.id).order("created_at", { ascending: false }),
  ]);
  const seen = new Set((views ?? []).map((v) => v.lesson_id));
  const rows = (courses ?? []) as unknown as { id: string; title: string; theme: string; hours: number; description: string | null; mode: string; online_open: boolean; mandatory_roles: string[]; validity_months: number | null; lessons: { id: string }[] }[];
  return (
    <>
      <PageHeader title="Cours en ligne" subtitle="À suivre à son rythme, depuis le service ou chez soi ; la réussite au quiz donne une attestation et compte pour vos formations obligatoires" />
      <nav className="mb-6 flex flex-wrap gap-1 border-b border-line">
        {[["/formation-continue?vue=sessions", "Sessions"], ["/formation-continue?vue=mes-formations", "Mes formations"], ["/formation-continue/cours", "Cours en ligne"], ["/formation-continue?vue=catalogue", "Catalogue"]].map(([h, l]) =>
          <Link key={h} href={h} className={`-mb-px border-b-2 px-3 py-2 text-sm ${h.endsWith("/cours") ? "border-primary font-semibold text-primary" : "border-transparent text-muted"}`}>{l}</Link>)}
      </nav>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" data-courses>
        {rows.map((c) => {
          const done = (attempts ?? []).find((a) => a.course_id === c.id && a.passed);
          const n = c.lessons.filter((l) => seen.has(l.id)).length;
          const mandatory = c.mandatory_roles.includes(me.role);
          return (
            <Card key={c.id}>
              <div className="flex h-full flex-col gap-2" data-course={c.title}>
                <div className="flex flex-wrap gap-1"><Badge tone="neutral">{THEME[c.theme]}</Badge>{mandatory && <Badge tone="warn">Obligatoire pour vous</Badge>}{!c.online_open && <Badge tone="neutral">Non publié</Badge>}</div>
                <Link href={`/formation-continue/cours/${c.id}`} className="font-[family-name:var(--font-display)] text-lg font-semibold hover:text-primary">{c.title}</Link>
                <p className="text-sm text-muted">{c.description ?? `${COURSE_MODE[c.mode]} · ${c.hours} h`}</p>
                <div className="mt-auto pt-2">
                  {done ? <p className="text-sm text-ok">Validé le {dateFr(done.created_at)}{done.score !== null ? ` · ${done.score} %` : ""}</p> : (<>
                    <div className="h-1.5 rounded-full bg-line"><div className="h-1.5 rounded-full bg-primary" style={{ width: `${c.lessons.length ? Math.round((100 * n) / c.lessons.length) : 0}%` }} /></div>
                    <p className="mt-1 text-xs text-muted">{n} / {c.lessons.length} leçon{c.lessons.length > 1 ? "s" : ""}</p></>)}
                  {mgr && <Link className="mt-2 inline-block text-sm font-semibold text-primary" href={`/formation-continue/cours/${c.id}/gerer`}>Gérer le cours</Link>}
                </div>
              </div>
            </Card>);
        })}
        {rows.length === 0 && <p className="text-sm text-muted">Aucun cours en ligne publié pour l&apos;instant.</p>}
      </div>
    </>
  );
}
