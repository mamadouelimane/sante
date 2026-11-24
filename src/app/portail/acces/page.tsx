import Link from "next/link";
import { redirect } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/server";
import { portalSession } from "@/lib/portal";
import { dateTimeFr } from "@/lib/format";
import { ROLE_LABEL } from "@/lib/labels";
import { SYSTEM_RESOURCES, accessLabel } from "@/lib/access-labels";
import { PortalNav } from "@/components/portal-nav";
import { reportAccess } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Qui a consulté mon dossier — portail patient", robots: { index: false } };
const card = "rounded-xl border border-line bg-surface p-4";
const ERR: Record<string, string> = { introuvable: "Accès introuvable.", deja: "Vous avez déjà signalé cet accès." };

/** Journal des consultations du dossier, vu par le patient, avec possibilité de signaler un accès. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const s = await portalSession();
  if (!s) redirect("/portail?erreur=session");
  const sp = await searchParams;
  const db = createServiceClient();
  const since = new Date(Date.now() - 365 * 864e5).toISOString();
  const [{ data: rows }, { data: reports }] = await Promise.all([
    db.from("access_log").select("id, at, resource, emergency, reason, user:profiles!access_log_user_fk(full_name, role)").eq("patient_id", s.patient_id).eq("clinic_id", s.clinic_id).gte("at", since).order("at", { ascending: false }).limit(300),
    db.from("patient_access_reports").select("access_id, status, response, handled_at").eq("patient_id", s.patient_id),
  ]);
  const rep = new Map((reports ?? []).map((r) => [String(r.access_id), r]));
  // regroupe les consultations successives d'une même personne dans la même heure
  type Row = { id: number; at: string; resource: string; emergency: boolean; reason: string | null; user: { full_name: string; role: string } | null };
  const list: (Row & { n: number })[] = [];
  for (const r of (rows ?? []) as unknown as Row[]) {
    if (SYSTEM_RESOURCES.has(r.resource)) continue;
    const prev = list[list.length - 1];
    if (prev && !r.emergency && !prev.emergency && prev.user?.full_name === r.user?.full_name && accessLabel(prev.resource) === accessLabel(r.resource)
      && Math.abs(new Date(prev.at).getTime() - new Date(r.at).getTime()) < 3600e3) { prev.n++; continue; }
    list.push({ ...r, n: 1 });
  }
  const people = new Set(list.map((r) => r.user?.full_name ?? "api")).size;
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-6 pb-24" data-acces>
      <Link href="/portail/espace" className="text-sm text-primary">← Mon dossier</Link>
      <h1 className="text-xl font-bold">Qui a consulté mon dossier</h1>
      <p className="text-sm text-muted">
        Chaque ouverture de votre dossier par un membre du personnel est enregistrée. Si un accès vous semble injustifié (une personne qui ne vous soigne pas,
        par exemple), signalez-le : la direction de l’établissement vérifie et vous répond ici.
      </p>
      {sp.ok && <p className={`${card} text-sm`} data-signale>Votre signalement a été transmis à la direction. La réponse apparaîtra sous l’accès concerné.</p>}
      {sp.erreur && <p className={`${card} text-sm text-danger`}>{ERR[sp.erreur] ?? "Action impossible."}</p>}
      <p className="text-sm"><b>{list.length}</b> consultation(s) sur les 12 derniers mois, par <b>{people}</b> personne(s) ou service(s).</p>
      <ul className="flex flex-col gap-2">
        {list.map((r) => {
          const rp = rep.get(String(r.id));
          return (
            <li key={r.id} className={card} data-access={r.user?.full_name ?? "api"}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <b>{r.user ? `${r.user.full_name} · ${ROLE_LABEL[r.user.role as keyof typeof ROLE_LABEL] ?? r.user.role}` : "Système d’échange sécurisé"}</b>
                <span className="text-xs text-muted">{dateTimeFr(r.at)}</span>
              </div>
              <p className="text-sm">{accessLabel(r.resource)}{r.n > 1 ? ` (${r.n} fois dans l’heure)` : ""}</p>
              {r.emergency && <p className="text-sm text-warning">Accès d’urgence (« bris de glace »){r.reason ? ` — motif déclaré : ${r.reason}` : ""}. Ces accès sont contrôlés systématiquement par la direction.</p>}
              {rp ? (
                <div className="mt-2 rounded-lg bg-bg p-3 text-sm" data-report={rp.status}>
                  {rp.status === "ouvert" ? "Signalé : la direction vérifie cet accès." : <>Réponse de la direction ({rp.status === "justifie" ? "accès justifié" : "accès injustifié, mesures prises"}) : {rp.response}</>}
                </div>
              ) : r.user && (
                <details className="mt-2 text-sm">
                  <summary className="cursor-pointer text-primary">Je ne reconnais pas cet accès</summary>
                  <form action={reportAccess.bind(null, String(r.id))} className="mt-2 flex flex-col gap-2">
                    <textarea name="note" rows={2} maxLength={500} placeholder="Facultatif : pourquoi cet accès vous surprend" className="rounded-lg border border-line p-2" />
                    <button className="self-start rounded-lg bg-primary px-3 py-1.5 font-semibold text-white" data-report-btn>Signaler à la direction</button>
                  </form>
                </details>)}
            </li>);
        })}
      </ul>
      <PortalNav active="" />
    </main>
  );
}
