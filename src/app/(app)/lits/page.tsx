import Link from "next/link";
import { Badge, Input, LinkButton, Notice, PageHeader, Stat } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { days, fullName } from "@/lib/format";
const OK: Record<string, string> = { demande: "Demande de lit enregistrée.", annulee: "Demande annulée." };
const ORIGIN: Record<string, string> = { urgences: "Urgences", consultation: "Consultation", bloc: "Bloc", transfert: "Transfert", reference: "Référence", autre: "Autre" };
const dur = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`);
import { BED_STATUS } from "@/lib/labels";
import { WARD_ROLES } from "@/lib/types";
import { cancelBedRequest, setBedStatus } from "../admissions/actions";
import { dateFr, minutesSince } from "@/lib/format";

export const metadata = { title: "Lits" };
const CELL: Record<string, string> = {
  libre: "border-ok/40 bg-ok-soft",
  occupe: "border-primary/40 bg-primary-soft",
  nettoyage: "border-warn/40 bg-warn-soft",
  bloque: "border-danger/40 bg-danger-soft",
};

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole([...WARD_ROLES, "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: wards }, { data: beds }, { data: stays }, { data: mgmt }, { data: requests }, { data: reservations }] = await Promise.all([
    supabase.from("wards").select("id, name, kind").eq("active", true).order("name"),
    supabase.from("beds").select("id, ward_id, number, room, status, status_since").order("number"),
    supabase.from("admissions").select("id, patient_id, bed_id, admitted_at, expected_discharge, patient:patients(first_name, last_name, allergies)").eq("status", "en_cours").order("admitted_at"),
    supabase.rpc("bed_management"),
    supabase.from("bed_requests").select("id, origin, priority, reason, requested_at, patient:patients(id, first_name, last_name, file_number), ward:wards(name), by:profiles!bed_requests_requested_by_fkey(full_name)")
      .eq("status", "en_attente").order("priority", { ascending: false }).order("requested_at"),
    supabase.from("ward_transfers").select("bed_id").eq("status", "acceptee").not("bed_id", "is", null),
  ]);
  type S = { id: string; patient_id: string; bed_id: string | null; admitted_at: string; expected_discharge: string | null; patient: { first_name: string; last_name: string; allergies: string[] } | null };
  type R = { id: string; origin: string; priority: string; reason: string; requested_at: string; patient: { id: string; first_name: string; last_name: string; file_number: string } | null; ward: { name: string } | null; by: { full_name: string } | null };
  const m = (mgmt ?? {}) as { demandes: number; attente_mediane: number | null; sorties_aujourdhui: number; sorties_demain: number; sans_prevision: number; nettoyage_long: number; nettoyage_moyen: number | null };
  const today = new Date().toISOString().slice(0, 10);
  const activeStays = (stays ?? []) as unknown as S[];
  const stayByPatient = new Map(activeStays.map((stay) => [stay.patient_id, stay]));
  const stayByBed = new Map(activeStays.flatMap((stay) => stay.bed_id ? [[stay.bed_id, stay] as const] : []));
  const all = beds ?? [];
  const count = (st: string) => all.filter((b) => b.status === st).length;
  const writable = can(staff, WARD_ROLES);
  const reserved = new Set((reservations ?? []).map((row) => row.bed_id));

  return (
    <>
      <PageHeader title="Tableau des lits" subtitle="Occupation en temps réel, par unité"
        actions={<><LinkButton variant="secondary" href="/lits/sorties">Sorties prévues</LinkButton><LinkButton variant="secondary" href="/lits/transferts">Transferts</LinkButton><LinkButton variant="secondary" href="/lits/transferts-externes">Vers un autre hôpital</LinkButton><LinkButton variant="secondary" href="/lits/tension">Tension</LinkButton><LinkButton variant="secondary" href="/secours">Fiche de secours</LinkButton><LinkButton variant="secondary" href="/admissions">Hospitalisations</LinkButton>{writable && <LinkButton href="/admissions/nouvelle">+ Admission</LinkButton>}</>} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {sp.ok && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      <div className="mb-4 grid gap-4 sm:grid-cols-4" data-gestion>
        <Stat label="Demandes de lit en attente" value={<span data-demandes={m.demandes}>{m.demandes ?? 0}</span>} hint={m.attente_mediane !== null && m.attente_mediane !== undefined ? `attente médiane ${dur(m.attente_mediane)} (30 j)` : undefined} />
        <Stat label="Sorties prévues aujourd'hui" value={<span data-sorties={m.sorties_aujourdhui}>{m.sorties_aujourdhui ?? 0}</span>} hint={`${m.sorties_demain ?? 0} demain · ${m.sans_prevision ?? 0} séjours sans date prévue`} />
        <Stat label="Nettoyage de plus de 2 h" value={<span data-nettoyage-long={m.nettoyage_long}>{m.nettoyage_long ?? 0}</span>} hint={m.nettoyage_moyen !== null && m.nettoyage_moyen !== undefined ? `durée moyenne ${dur(m.nettoyage_moyen)} (30 j)` : undefined} />
      </div>
      {(requests ?? []).length > 0 && (
        <section className="mb-6 rounded-[var(--radius-card)] border border-line bg-surface p-5" data-demandes-liste>
          <h2 className="mb-3 font-semibold">Demandes de lit en attente</h2>
          <div className="flex flex-col divide-y divide-line">
            {((requests ?? []) as unknown as R[]).map((r) => {
              const patientId = r.patient?.id;
              const stay = patientId ? stayByPatient.get(patientId) : null;
              return (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2" data-demande={r.patient?.file_number}>
                  <div className="text-sm">
                    {r.priority === "urgente" && <Badge tone="danger">Urgente</Badge>} <b>{fullName(r.patient)}</b> <span className="text-muted">{r.patient?.file_number}</span>
                    <div className="text-xs text-muted">{ORIGIN[r.origin]} · {r.ward?.name ?? "unité indifférente"} · {r.reason} · depuis {dur(minutesSince(r.requested_at))}{r.by ? ` · ${r.by.full_name}` : ""}</div>
                  </div>
                  {writable && (
                    <div className="flex gap-2">
                      {patientId && (
                        <LinkButton href={stay ? `/admissions/${stay.id}` : `/admissions/nouvelle?patient=${patientId}`} className="px-3 py-1 text-xs">
                          {stay ? "Ouvrir le séjour" : "Attribuer un lit"}
                        </LinkButton>
                      )}
                      <form action={cancelBedRequest.bind(null, r.id)}><Submit variant="ghost" className="px-2 py-1 text-xs">Annuler</Submit></form>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="Occupés" value={count("occupe")} hint={all.length ? `${Math.round((count("occupe") * 100) / all.length)} % d'occupation` : undefined} />
        <Stat label="Libres" value={count("libre")} />
        <Stat label="En nettoyage" value={count("nettoyage")} hint="à remettre en service" />
        <Stat label="Bloqués ou réservés" value={count("bloque")} hint={`${all.filter((bed) => reserved.has(bed.id)).length} réservé(s) pour un transfert`} />
      </div>
      <div className="flex flex-col gap-6">
        {(wards ?? []).map((w) => {
          const list = all.filter((b) => b.ward_id === w.id);
          const occ = list.filter((b) => b.status === "occupe").length;
          return (
            <section key={w.id} className="rounded-[var(--radius-card)] border border-line bg-surface p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-semibold">{w.name}</h2>
                <span className="text-sm text-muted">{occ} / {list.length} occupés</span>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {list.map((b) => {
                  const s = stayByBed.get(b.id);
                  return (
                    <div key={b.id} data-bed={b.number} className={`flex min-h-24 flex-col rounded-lg border p-2 text-xs ${CELL[b.status]} ${s?.expected_discharge && s.expected_discharge <= today ? "ring-2 ring-info" : ""}`}>
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold">{b.number}</span>
                        {reserved.has(b.id) ? <Badge tone="info">Réservé</Badge> : <Badge tone={BED_STATUS[b.status]?.tone}>{BED_STATUS[b.status]?.label}</Badge>}
                      </div>
                      {s ? (
                        <Link href={`/admissions/${s.id}`} className="mt-1 font-semibold text-primary">
                          {fullName(s.patient)}
                          <span className="block font-normal text-muted">J{days(s.admitted_at)}{s.expected_discharge ? ` · sortie ${s.expected_discharge <= today ? "prévue aujourd'hui" : `le ${dateFr(s.expected_discharge)}`}` : ""}</span>
                          {(s.patient?.allergies ?? []).length > 0 && <span className="block text-danger">⚠ allergie</span>}
                        </Link>
                      ) : <span className="mt-1 text-muted">{b.room ?? ""}{b.status === "nettoyage" && <span className={`block ${minutesSince(b.status_since) > 120 ? "font-semibold text-danger" : ""}`} data-nettoyage={b.number}>depuis {dur(minutesSince(b.status_since))}</span>}</span>}
                      {writable && b.status !== "occupe" && !reserved.has(b.id) && (
                        <div className="mt-auto flex flex-wrap gap-1 pt-2">
                          {b.status === "nettoyage" && <form action={setBedStatus.bind(null, b.id, "libre")} className="space-y-1">
                            <Input name="note" aria-label="Résultat du contrôle du nettoyage" placeholder="Contrôle du nettoyage" required minLength={3} maxLength={300} className="h-8 text-xs" />
                            <Submit variant="secondary" className="px-2 py-0.5 text-xs" pendingText="…">Valider et libérer</Submit>
                          </form>}
                          {b.status === "bloque" && <form action={setBedStatus.bind(null, b.id, "libre")}><Submit variant="secondary" className="px-2 py-0.5 text-xs" pendingText="…">Débloquer</Submit></form>}
                          {b.status === "libre" && <form action={setBedStatus.bind(null, b.id, "bloque")}><Submit variant="ghost" className="px-2 py-0.5 text-xs" pendingText="…">Bloquer</Submit></form>}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
