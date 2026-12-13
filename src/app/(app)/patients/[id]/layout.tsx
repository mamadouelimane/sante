import Link from "next/link";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { WARD_ROLES } from "@/lib/types";
import { age, dateFr, fcfa } from "@/lib/format";
import { TrackPatientTab } from "@/components/shell/epic-tabs";
import { PatientFrame } from "@/components/shell/patient-frame";

const CLIN = ["admin", "medecin", "infirmier", "pharmacie", "labo", "imagerie"] as const;
const MONEY = ["admin", "caisse", "comptable", "accueil", "direction"] as const;

/**
 * Colonne patient permanente (inspirée du Storyboard) : identité, alertes, séjour, couverture, constantes, résultats.
 * Son contenu dépend du rôle : la caisse voit la couverture et le reste dû, pas le contenu médical.
 * Un dossier hors du périmètre de l'agent n'est pas lu (la base le refuse) : la colonne disparaît alors.
 */
export default async function PatientLayout({ children, panneau, params }: { children: React.ReactNode; panneau: React.ReactNode; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const staff = await getStaff();
  const supabase = await createClient();
  const { data: p } = await supabase.from("patients").select("id, first_name, last_name, sex, birth_date, file_number, phone, allergies, conditions, blood_group, coverage_rate, rights_until, deceased_at, payer:payers(name)").eq("id", id).maybeSingle();
  if (!p) return <>{children}{panneau}</>;
  const clinical = can(staff, [...CLIN]), money = can(staff, [...MONEY]);
  const [adm, vit, labs, rx, due] = await Promise.all([
    supabase.from("admissions").select("id, admitted_at, ward:wards(name), bed:beds(number), doctor:profiles!admissions_doctor_id_fkey(full_name)").eq("patient_id", id).eq("status", "en_cours").maybeSingle(),
    clinical ? supabase.from("vitals").select("taken_at, sys, dia, hr, spo2, temp, news2").eq("patient_id", id).order("taken_at", { ascending: false }).limit(1).maybeSingle() : Promise.resolve({ data: null }),
    clinical ? supabase.from("lab_orders").select("id, updated_at, items:lab_order_items(test_name)").eq("patient_id", id).eq("status", "validee").order("updated_at", { ascending: false }).limit(3) : Promise.resolve({ data: [] }),
    clinical ? supabase.from("prescriptions").select("id", { count: "exact", head: true }).eq("patient_id", id).in("status", ["a_dispenser", "partielle"]) : Promise.resolve({ count: 0 }),
    money ? supabase.from("invoices").select("patient_amount, paid").eq("patient_id", id).in("status", ["impayee", "partielle"]) : Promise.resolve({ data: [] }),
  ]);
  const a = adm.data as unknown as { id: string; admitted_at: string; ward: { name: string } | null; bed: { number: string } | null; doctor: { full_name: string } | null } | null;
  const v = vit.data as { taken_at: string; sys: number | null; dia: number | null; hr: number | null; spo2: number | null; temp: number | null; news2: number | null } | null;
  const balance = ((due.data ?? []) as { patient_amount: number; paid: number }[]).reduce((s, x) => s + x.patient_amount - x.paid, 0);
  const payer = p.payer as unknown as { name: string } | null;
  const stayLabel = a ? `${a.ward?.name ?? ""} · lit ${a.bed?.number ?? "—"}` : "";
  const canOpenAdmission = can(staff, [...WARD_ROLES, "direction"]);
  const name = `${p.last_name.toUpperCase()} ${p.first_name}`;
  const rightsOk = !p.rights_until || p.rights_until >= new Date().toISOString().slice(0, 10);
  const list = (x: unknown) => (Array.isArray(x) ? x.filter(Boolean).join(", ") : String(x ?? "").trim());
  const allergies = list(p.allergies), conditions = list(p.conditions);
  const years = age(p.birth_date);
  const row = (k: string, val: React.ReactNode) => <div className="flex justify-between gap-2 py-1"><dt className="text-muted">{k}</dt><dd className="text-right font-medium">{val}</dd></div>;
  const column = (
      <aside className="no-print mb-6 lg:sticky lg:top-24 lg:mb-0 lg:max-h-[calc(100vh-7rem)] lg:self-start lg:overflow-y-auto" data-patient-column aria-label="Résumé du patient">
        <div className="rounded-2xl border border-line bg-surface p-4 text-sm">
          <Link href={`/patients/${id}`} className="block">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-soft font-semibold text-primary">{p.first_name[0]}{p.last_name[0]}</span>
              <span className="min-w-0"><span className="block truncate font-[family-name:var(--font-display)] text-base font-bold" data-patient-name>{name}</span>
                <span className="block text-xs text-muted">{p.sex === "F" ? "Femme" : "Homme"}{years !== null ? ` · ${years} an${years > 1 ? "s" : ""}` : ""} · {p.file_number}</span></span>
            </div>
          </Link>
          {p.deceased_at && <p className="mt-3 rounded-lg bg-bg px-2 py-1 text-xs font-semibold">Décédé le {dateFr(p.deceased_at)}</p>}
          {clinical && (
            <div className="mt-3 flex flex-col gap-1.5" data-patient-alerts>
              <p className={`rounded-lg px-2 py-1.5 text-xs font-semibold ${allergies ? "bg-danger-soft text-danger" : "bg-bg text-muted"}`}>{allergies ? `Allergies : ${allergies}` : "Allergies : aucune connue"}</p>
              {conditions && <p className="rounded-lg bg-warn-soft px-2 py-1.5 text-xs text-warn">{conditions}</p>}
            </div>)}
          <dl className="mt-3 divide-y divide-line border-t border-line">
            {a ? row("Hospitalisé", canOpenAdmission ? <Link className="text-primary" href={`/admissions/${a.id}`}>{stayLabel}</Link> : stayLabel) : row("Séjour", "—")}
            {a?.doctor && row("Médecin", a.doctor.full_name)}
            {clinical && p.blood_group && row("Groupe", p.blood_group)}
            {row("Couverture", payer ? <span className={rightsOk ? "" : "text-danger"}>{payer.name} {p.coverage_rate} %{!rightsOk && " (droits échus)"}</span> : "Aucune")}
            {money && row("Reste dû", <span className={balance ? "text-danger" : "text-ok"} data-balance={balance}>{fcfa(balance)}</span>)}
            {p.phone && row("Téléphone", p.phone)}
          </dl>
          {clinical && v && (
            <div className="mt-3 rounded-lg bg-bg p-2 text-xs" data-patient-vitals>
              <p className="mb-1 font-semibold">Constantes · {new Date(v.taken_at).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Dakar" })}</p>
              <p className="tabular-nums">{v.sys && v.dia ? `TA ${v.sys}/${v.dia}` : ""}{v.hr ? ` · FC ${v.hr}` : ""}{v.spo2 ? ` · SpO₂ ${v.spo2} %` : ""}{v.temp ? ` · ${String(v.temp).replace(".", ",")} °C` : ""}</p>
              {v.news2 !== null && <p className={v.news2 >= 5 ? "font-semibold text-danger" : "text-muted"}>NEWS2 {v.news2}</p>}
            </div>)}
          {clinical && ((labs.data ?? []).length > 0 || (rx.count ?? 0) > 0) && (
            <div className="mt-3 text-xs">
              {(labs.data ?? []).map((l) => <Link key={l.id} href={`/labo/${l.id}`} className="block truncate py-0.5 text-primary" title={(l.items as { test_name: string }[]).map((i) => i.test_name).join(", ")}>Résultats du {dateFr(l.updated_at)} — {(l.items as { test_name: string }[]).map((i) => i.test_name).join(", ")}</Link>)}
              {(rx.count ?? 0) > 0 && <p className="py-0.5 text-muted">{rx.count} ordonnance(s) en cours</p>}
            </div>)}
        </div>
      </aside>
  );
  return <><TrackPatientTab id={id} name={name} /><PatientFrame id={id} column={column}>{children}</PatientFrame>{panneau}</>;
}
