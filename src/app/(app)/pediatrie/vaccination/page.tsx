import Link from "next/link";
import { Badge, Card, Input, LinkButton, Notice, PageHeader, Select, Stat } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { dateFr, fullName, todayISO } from "@/lib/format";
import { VACCINES, vaccineStatus, type Given } from "@/lib/vaccines";
import { catchUp, remind, remindAll } from "./actions";

export const dynamic = "force-dynamic";
type K = { id: string; first_name: string; last_name: string; file_number: string; birth_date: string; sex: string | null; phone: string | null };
const months = (b: string) => Math.floor((Date.now() - +new Date(`${b}T00:00:00Z`)) / (30.44 * 86_400_000));

/**
 * Rattrapage vaccinal (PEV) : enfants de moins de 5 ans (et filles de 9 à 14 ans pour le HPV) en retard selon le calendrier,
 * couverture des 12-23 mois (Penta 3, RR 1, complètement vaccinés), relance SMS individuelle ou groupée, rattrapage en consultation.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "accueil", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const born5 = new Date(Date.now() - 5 * 365.25 * 86_400_000).toISOString().slice(0, 10);
  const born14 = new Date(Date.now() - 15 * 365.25 * 86_400_000).toISOString().slice(0, 10), born9 = new Date(Date.now() - 9 * 365.25 * 86_400_000).toISOString().slice(0, 10);
  const { data: kidsRaw } = await supabase.from("patients").select("id, first_name, last_name, file_number, birth_date, sex, phone")
    .is("deceased_at", null).or(`birth_date.gte.${born5},and(sex.eq.F,birth_date.gte.${born14},birth_date.lte.${born9})`).limit(3000);
  const kids = (kidsRaw ?? []) as K[];
  // lots de 150 enfants lus en parallèle (et non l'un après l'autre)
  const chunks = Array.from({ length: Math.ceil(kids.length / 150) }, (_, i) => kids.slice(i * 150, i * 150 + 150).map((k) => k.id));
  const given = (await Promise.all(chunks.map((ids) => supabase.from("vaccinations").select("patient_id, vaccine, dose, given_on").in("patient_id", ids))))
    .flatMap((r) => (r.data ?? []) as (Given & { patient_id: string })[]);
  // date de la dernière relance seulement (le contenu des messages reste réservé à l'accueil et à la direction)
  const { data: sent } = await createServiceClient().from("outbound_messages").select("patient_id, created_at").eq("clinic_id", staff.clinic_id).eq("kind", "rappel_vaccin").gte("created_at", new Date(Date.now() - 30 * 86_400_000).toISOString()).order("created_at", { ascending: false });
  const lastSent = new Map<string, string>(); for (const s of sent ?? []) if (!lastSent.has(s.patient_id as string)) lastSent.set(s.patient_id as string, s.created_at as string);
  const rows = kids.map((k) => { const st = vaccineStatus(k.birth_date, k.sex, given.filter((g) => g.patient_id === k.id)); return { k, st, late: st.filter((d) => d.status === "en_retard" || d.status === "a_faire") }; });
  const antigen = sp.antigene && VACCINES[sp.antigene] ? sp.antigene : "";
  const late = rows.filter((r) => r.late.some((d) => d.status === "en_retard") && (!antigen || r.late.some((d) => d.vaccine === antigen))).sort((a, b) => b.late.length - a.late.length);
  const c1223 = rows.filter((r) => { const m = months(r.k.birth_date); return m >= 12 && m < 24; });
  const pct = (f: (r: (typeof rows)[number]) => boolean) => (c1223.length ? `${Math.round((100 * c1223.filter(f).length) / c1223.length)} %` : "—");
  const has = (r: (typeof rows)[number], v: string, d: number) => r.st.some((x) => x.vaccine === v && x.dose === d && x.status === "fait");
  const full = (r: (typeof rows)[number]) => r.st.filter((x) => x.age <= 270).every((x) => x.status === "fait" || x.status === "non_concerne");
  const today = todayISO();
  const toRemind = late.filter((r) => r.k.phone && (lastSent.get(r.k.id) ?? "").slice(0, 10) !== today).map((r) => ({ id: r.k.id, doses: r.late.filter((d) => d.status === "en_retard").map((d) => d.label).join(", ") }));
  const nurse = can(staff, ["admin", "medecin", "infirmier"]);
  const OK: Record<string, string> = { relance: "Relance SMS mise en file d'envoi.", relances: `${sp.n ?? 0} relance(s) mise(s) en file d'envoi.`, rattrape: `${sp.n ?? 0} dose(s) de rattrapage enregistrée(s).` };
  return (
    <>
      <PageHeader title="Rattrapage vaccinal" subtitle="Enfants en retard selon le calendrier du PEV et couverture vaccinale"
        actions={<LinkButton variant="secondary" href="/suivi-communautaire?vue=pediatrie">Rendez-vous manqués</LinkButton>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-4 grid gap-3 sm:grid-cols-5" data-kpi>
        <Stat label="Enfants suivis" value={rows.length} />
        <Stat label="En retard" value={rows.filter((r) => r.late.some((d) => d.status === "en_retard")).length} />
        <Stat label="Penta 3 (12-23 mois)" value={pct((r) => has(r, "PENTA", 3))} />
        <Stat label="RR 1 (12-23 mois)" value={pct((r) => has(r, "RR", 1))} />
        <Stat label="Complètement vaccinés (12-23 mois)" value={pct(full)} />
      </div>
      <Card title={`Enfants en retard (${late.length})`} actions={toRemind.length > 0 ? <form action={remindAll.bind(null, toRemind)}><Submit variant="secondary" className="px-2 py-1" pendingText="…">Relancer les {toRemind.length} non relancés aujourd&apos;hui</Submit></form> : undefined}>
        <form className="mb-3 flex gap-2"><Select name="antigene" defaultValue={antigen} className="w-64"><option value="">Tous les vaccins</option>{Object.entries(VACCINES).filter(([k]) => k !== "AUTRE" && k !== "TD").map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select><Submit variant="ghost">Filtrer</Submit></form>
        {!late.length ? <p className="text-sm text-muted">Aucun enfant en retard.</p> : (
          <ul className="divide-y divide-line text-sm" data-retards>{late.map(({ k, late: ds }) => {
            const ls = lastSent.get(k.id), m = months(k.birth_date);
            return (
              <li key={k.id} className="py-2" data-enfant={k.id}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span><Link className="font-medium text-primary" href={`/patients/${k.id}/vaccination`}>{fullName(k)}</Link> · {k.file_number} · {m < 24 ? `${m} mois` : `${Math.floor(m / 12)} ans`}{k.phone ? ` · ${k.phone}` : ""}
                    {ls && <span className="ml-2"><Badge tone="info">relancé le {dateFr(ls)}</Badge></span>}</span>
                  <span className="flex gap-2">
                    {k.phone && ls?.slice(0, 10) !== today && <form action={remind.bind(null, k.id, ds.filter((d) => d.status === "en_retard").map((d) => d.label).join(", "))}><Submit variant="ghost" className="px-2 py-1" pendingText="…">Relancer</Submit></form>}
                    <LinkButton variant="ghost" href={`/rendez-vous?nouveau=1&patient=${k.id}`}>Convoquer</LinkButton>
                  </span>
                </div>
                {nurse ? (
                  <form action={catchUp.bind(null, k.id)} className="mt-1 flex flex-wrap items-center gap-2" data-rattrapage>
                    {ds.map((d) => <label key={`${d.vaccine}${d.dose}`} className={`flex items-center gap-1 text-xs ${d.status === "en_retard" ? "text-danger" : ""}`}><input type="checkbox" name="dose" value={`${d.vaccine}:${d.dose}`} />{d.label}</label>)}
                    <Input name="lot_number" placeholder="Lot" className="w-24 py-0.5 text-xs" /><Submit variant="secondary" className="px-2 py-0.5 text-xs" pendingText="…">Administrées aujourd&apos;hui</Submit>
                  </form>
                ) : <p className="text-xs text-danger">{ds.map((d) => d.label).join(", ")}</p>}
              </li>);
          })}</ul>)}
      </Card>
    </>
  );
}
