import Link from "next/link";
import { Badge, Notice, PageHeader } from "@/components/ui";
import { AutoRefresh } from "@/components/auto-refresh";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fullName } from "@/lib/format";

export const dynamic = "force-dynamic";
type A = { id: string; admitted_at: string; ward: { name: string } | null; bed: { room: string | null; number: string | null } | null;
  patient: { id: string; first_name: string; last_name: string; file_number: string; birth_date: string } | null };
type V = { admission_id: string; taken_at: string; weight: number | null; pews: number | null; pews_behaviour: number | null; pews_cardio: number | null; pews_resp: number | null; temp: number | null; spo2: number | null };
type F = { admission_id: string; direction: string; kind: string; volume_ml: number };
const ago = (d: string) => { const m = Math.round((Date.now() - +new Date(d)) / 60_000); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h`; };
const ageLabel = (b: string) => { const m = Math.floor((Date.now() - +new Date(`${b}T00:00:00Z`)) / (30.44 * 86_400_000)); return m < 1 ? `${Math.floor((Date.now() - +new Date(`${b}T00:00:00Z`)) / 86_400_000)} j` : m < 24 ? `${m} mois` : `${Math.floor(m / 12)} ans`; };

/**
 * Tableau des enfants hospitalisés : un enfant par carte, PEWS (alerte selon la règle déjà appliquée par l'établissement :
 * score ≥ 5 ou un item à 3), poids et variation depuis l'admission, entrées-sorties des 24 h (hydratation, alimentation, diurèse en ml/kg/h).
 */
export default async function Page() {
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction"]);
  const supabase = await createClient();
  const born15 = new Date(Date.now() - 15 * 365.25 * 86_400_000).toISOString().slice(0, 10), since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { data: raw } = await supabase.from("admissions").select("id, admitted_at, ward:wards(name), bed:beds(room, number), patient:patients!inner(id, first_name, last_name, file_number, birth_date)")
    .eq("status", "en_cours").gte("patient.birth_date", born15).order("admitted_at");
  const adms = (raw ?? []) as unknown as A[], ids = adms.map((a) => a.id);
  const [{ data: vs }, { data: fl }] = ids.length ? await Promise.all([
    supabase.from("vitals").select("admission_id, taken_at, weight, pews, pews_behaviour, pews_cardio, pews_resp, temp, spo2").in("admission_id", ids).order("taken_at"),
    supabase.from("fluid_entries").select("admission_id, direction, kind, volume_ml").in("admission_id", ids).gte("at", since),
  ]) : [{ data: [] }, { data: [] }];
  const V = (vs ?? []) as V[], Fl = (fl ?? []) as F[];
  const cards = adms.map((a) => {
    const v = V.filter((x) => x.admission_id === a.id), w = v.filter((x) => x.weight != null);
    const lastP = [...v].reverse().find((x) => x.pews != null);
    const alert = !!lastP && ((lastP.pews ?? 0) >= 5 || Math.max(lastP.pews_behaviour ?? 0, lastP.pews_cardio ?? 0, lastP.pews_resp ?? 0) === 3);
    const w0 = w[0]?.weight ?? null, w1 = w.at(-1)?.weight ?? null;
    const f = Fl.filter((x) => x.admission_id === a.id), sum = (dir: string, kinds?: string[]) => f.filter((x) => x.direction === dir && (!kinds || kinds.includes(x.kind))).reduce((s, x) => s + x.volume_ml, 0);
    const urine = sum("sortie", ["diurese"]);
    return { a, lastP, alert, w0, w1, last: v.at(-1), inn: sum("entree"), out: sum("sortie"), feed: sum("entree", ["alimentation", "boisson"]), iv: sum("entree", ["perfusion"]), urine,
      uo: w1 && urine ? Math.round((urine / Number(w1) / 24) * 10) / 10 : null };
  }).sort((x, y) => Number(y.alert) - Number(x.alert));
  return (
    <>
      <AutoRefresh seconds={60} />
      <PageHeader title="Enfants hospitalisés" subtitle={`${adms.length} enfant(s) · ${cards.filter((c) => c.alert).length} en alerte PEWS`} actions={<Link className="text-sm text-primary" href="/pediatrie/vaccination">Rattrapage vaccinal</Link>} />
      {!adms.length ? <Notice tone="info">Aucun enfant hospitalisé.</Notice> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" data-pediatrie>
          {cards.map(({ a, lastP, alert, w0, w1, last, inn, out, feed, iv, urine, uo }) => (
            <article key={a.id} className={`rounded-[var(--radius-card)] border-2 bg-surface p-4 ${alert ? "border-danger" : "border-line"}`} data-enfant={a.patient?.file_number}>
              <header className="flex items-start justify-between gap-2">
                <div><Link className="font-semibold" href={`/admissions/${a.id}`}>{a.bed ? `Lit ${[a.bed.room, a.bed.number].filter(Boolean).join("-")} · ` : ""}{a.patient ? fullName(a.patient) : ""}</Link>
                  <p className="text-xs text-muted">{a.patient ? ageLabel(a.patient.birth_date) : ""} · {a.ward?.name}</p></div>
                {lastP ? <Badge tone={alert ? "danger" : (lastP.pews ?? 0) >= 3 ? "warn" : "ok"}>PEWS {lastP.pews}</Badge> : <Badge tone="warn">PEWS non coté</Badge>}
              </header>
              <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-0.5 text-sm">
                <dt className="text-muted">Poids</dt><dd data-poids>{w1 ? `${String(w1).replace(".", ",")} kg` : "—"}{w0 && w1 && w0 !== w1 ? ` (${w1 > w0 ? "+" : ""}${Math.round(((w1 - w0) / w0) * 1000) / 10} % depuis l'admission)` : ""}</dd>
                <dt className="text-muted">Entrées 24 h</dt><dd data-entrees>{inn} ml{feed || iv ? ` (alimentation ${feed}, perfusion ${iv})` : ""}</dd>
                <dt className="text-muted">Sorties 24 h</dt><dd>{out} ml · bilan {inn - out > 0 ? "+" : ""}{inn - out} ml</dd>
                <dt className="text-muted">Diurèse</dt><dd data-diurese>{urine ? `${urine} ml${uo !== null ? ` · ${String(uo).replace(".", ",")} ml/kg/h` : ""}` : "non mesurée"}</dd>
                <dt className="text-muted">Dernières constantes</dt><dd>{last ? `il y a ${ago(last.taken_at)}${last.temp ? ` · ${String(last.temp).replace(".", ",")} °C` : ""}${last.spo2 ? ` · SpO₂ ${last.spo2} %` : ""}` : "aucune"}</dd>
              </dl>
              {alert && <p className="mt-2 text-sm font-semibold text-danger" data-alerte>PEWS en alerte : avis médical</p>}
              {a.patient && can(staff, ["admin", "medecin", "infirmier"]) && (
                <Link className="mt-3 inline-block text-sm font-semibold text-primary underline" href={`/patients/${a.patient.id}/vaccination`}>Carnet de vaccination</Link>
              )}
            </article>))}
        </div>)}
    </>
  );
}
