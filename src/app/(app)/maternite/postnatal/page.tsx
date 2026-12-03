import Link from "next/link";
import { Badge, Card, Notice, PageHeader } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { remindPostnatal } from "./actions";

export const dynamic = "force-dynamic";
/** Contacts postnatals recommandés par l'OMS (premières 24 h, J3, J7 à 14, 6 semaines) et leur fenêtre (jours après l'accouchement). */
const CONTACTS = [["h24", "24 h", 0, 1], ["j3", "J3", 2, 4], ["j7_14", "J7–14", 7, 14], ["s6", "6 semaines", 35, 49]] as const;
type D = { id: string; delivered_at: string; pregnancy_id: string; pregnancy: { patient: { first_name: string; last_name: string; file_number: string; phone: string | null } | null } | null };
type State = "fait" | "du" | "retard" | "a_venir";
const TONE: Record<State, "ok" | "warn" | "danger" | "neutral"> = { fait: "ok", du: "warn", retard: "danger", a_venir: "neutral" };
const LABEL: Record<State, string> = { fait: "fait", du: "à faire", retard: "manqué", a_venir: "à venir" };

/** Suivi postnatal : contacts attendus de chaque accouchée (60 derniers jours), contacts manqués, relance par SMS. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const since = new Date(Date.now() - 60 * 86_400_000).toISOString();
  const { data: raw } = await supabase.from("deliveries").select("id, delivered_at, pregnancy_id, pregnancy:pregnancies(patient:patients(first_name, last_name, file_number, phone))").gte("delivered_at", since).order("delivered_at", { ascending: false });
  const dels = (raw ?? []) as unknown as D[];
  const { data: visits } = dels.length ? await supabase.from("postnatal_visits").select("pregnancy_id, contact").in("pregnancy_id", dels.map((d) => d.pregnancy_id)) : { data: [] };
  const done = new Set((visits ?? []).map((v) => `${v.pregnancy_id}:${v.contact}`));
  const rows = dels.map((d) => {
    const day = (Date.now() - +new Date(d.delivered_at)) / 86_400_000;
    const states = CONTACTS.map(([k, l, from, to]) => ({ k, l, s: (done.has(`${d.pregnancy_id}:${k}`) ? "fait" : day > to + 1 ? "retard" : day >= from ? "du" : "a_venir") as State }));
    return { d, day: Math.floor(day), states };
  });
  const missed = rows.filter((r) => r.states.some((s) => s.s === "retard"));
  const lost = missed.filter((r) => r.states.filter((s) => s.s === "retard").length >= 2);
  const dueNow = rows.filter((r) => r.states.some((s) => s.s === "du"));
  const row = (r: (typeof rows)[number]) => {
    const p = r.d.pregnancy?.patient;
    const relance = r.states.find((s) => s.s === "retard" || s.s === "du");
    return (
      <li key={r.d.id} id={`g-${r.d.pregnancy_id}`} className="flex flex-wrap items-center gap-2 py-2 text-sm" data-accouchee={p?.file_number} data-grossesse={r.d.pregnancy_id}>
        <Link href={`/maternite/${r.d.pregnancy_id}/suites`} className="min-w-48 font-medium">{p ? fullName(p) : "Patiente"}</Link>
        <span className="text-xs text-muted">accouchée le {dateFr(r.d.delivered_at)} (J{r.day})</span>
        <span className="flex flex-1 flex-wrap gap-1">{r.states.map((s) => <Badge key={s.k} tone={TONE[s.s]}>{s.l} : {LABEL[s.s]}</Badge>)}</span>
        {relance && (p?.phone ? <form action={remindPostnatal.bind(null, r.d.pregnancy_id, relance.k)}><Submit variant="secondary" className="h-8 px-2 py-0 text-xs" pendingText="…">Relancer par SMS</Submit></form> : <span className="text-xs text-muted">pas de téléphone</span>)}
      </li>);
  };
  return (
    <>
      <PageHeader title="Suivi postnatal" subtitle={`${dels.length} accouchement(s) en 60 jours · ${dueNow.length} visite(s) à faire · ${missed.length} avec une visite manquée · ${lost.length} perdue(s) de vue`}
        actions={<Link className="text-sm text-primary" href="/maternite/salle-naissance">Salle de naissance</Link>} />
      {sp.ok && <Notice tone="ok">Relance SMS mise en file d&apos;envoi.</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <Card title={`Perdues de vue (au moins deux visites manquées) · ${lost.length}`}><ul className="divide-y divide-line" data-perdues>{lost.length ? lost.map(row) : <li className="py-2 text-sm text-muted">Aucune.</li>}</ul></Card>
      <Card title={`Visites à faire · ${dueNow.length}`}><ul className="divide-y divide-line" data-dues>{dueNow.length ? dueNow.map(row) : <li className="py-2 text-sm text-muted">Aucune.</li>}</ul></Card>
      <Card title={`Visite manquée · ${missed.length - lost.length}`}><ul className="divide-y divide-line" data-manquees>{missed.filter((r) => !lost.includes(r)).map(row)}</ul></Card>
      <p className="text-xs text-muted">Contacts recommandés par l&apos;OMS après l&apos;accouchement : dans les 24 heures, au 3e jour, entre le 7e et le 14e jour, à 6 semaines. La visite s&apos;enregistre dans « Suites de couches ».</p>
    </>
  );
}
