import Link from "next/link";
import { Badge, Card, Input, LinkButton, Notice, PageHeader } from "@/components/ui";
import { PrintButton } from "@/components/print-button";
import { can, requireRole } from "@/lib/session";
import { CLINICAL } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName, timeFr } from "@/lib/format";

export const metadata = { title: "Préparation du bloc" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction", "pharmacie", "achats", "technique"]);
  const sp = await searchParams;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(sp.jour ?? "") ? sp.jour : new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  const next = new Date(`${day}T00:00:00Z`); next.setUTCDate(next.getUTCDate() + 1);
  const supabase = await createClient();
  const [{ data: list, error: listError }, { data: cards, error: cardsError }, { data: sets, error: setsError }] = await Promise.all([
    supabase.from("surgeries").select("id, number, procedure, scheduled_at, surgeon_id, status, theatre:theatres(name), patient:patients(first_name, last_name, file_number, allergies), surgeon:profiles!surgeries_surgeon_id_fkey(full_name)")
      .gte("scheduled_at", `${day}T00:00:00Z`).lt("scheduled_at", next.toISOString()).neq("status", "annulee").order("scheduled_at"),
    supabase.from("preference_cards").select("surgeon_id, procedure, positioning, sets, instruments, consumables, implants"),
    supabase.from("steril_sets").select("id, code, name, status"),
  ]);
  const ids = (list ?? []).filter((surgery) => surgery.status === "programmee").map((surgery) => surgery.id);
  const [consults, consents] = can(staff, CLINICAL) && ids.length ? await Promise.all([
    supabase.from("anesthesia_consults").select("surgery_id, fit_for_surgery").in("surgery_id", ids),
    supabase.from("surgical_consents").select("surgery_id").in("surgery_id", ids),
  ]) : [null, null];
  const consultBySurgery = new Map((consults?.data ?? []).map((row) => [row.surgery_id, row.fit_for_surgery]));
  const consentBySurgery = new Set((consents?.data ?? []).map((row) => row.surgery_id));
  const setOf = new Map((sets ?? []).map((s) => [s.id, s]));
  type S = { id: string; number: number; procedure: string; scheduled_at: string; surgeon_id: string | null; status: string; theatre: { name: string } | null; patient: { first_name: string; last_name: string; file_number: string; allergies: string[] } | null; surgeon: { full_name: string } | null };
  return (
    <>
      <PageHeader title={`Préparation du bloc — ${dateFr(day)}`} subtitle="Plateaux, consommables et implants à préparer d'après les fiches de préférences" actions={<><PrintButton /><LinkButton variant="secondary" href="/bloc/preferences">Fiches</LinkButton></>} />
      <form className="mb-4 flex gap-2 print:hidden"><Input type="date" name="jour" defaultValue={day} className="w-auto" aria-label="Jour" /><button className="h-10 rounded-[10px] border border-line-strong bg-surface px-3 text-sm font-semibold">Afficher</button></form>
      {listError && <Notice tone="danger">Programme indisponible.</Notice>}
      {(cardsError || setsError) && <Notice tone="danger">Les fiches ou les plateaux ne peuvent pas être vérifiés.</Notice>}
      {(consults?.error || consents?.error) && <Notice tone="danger">Contrôles préopératoires partiellement indisponibles.</Notice>}
      <div className="flex flex-col gap-3">
        {((list ?? []) as unknown as S[]).map((s) => {
          const c = (cards ?? []).find((x) => x.surgeon_id === s.surgeon_id && s.procedure.toLowerCase().includes(x.procedure.toLowerCase().split(" ")[0]));
          const unavailableSets = ((c?.sets ?? []) as string[]).filter((id) => setOf.get(id)?.status !== "sterile");
          const fit = consultBySurgery.get(s.id);
          return (
            <Card key={s.id} title={`${timeFr(s.scheduled_at)} · ${s.theatre?.name ?? ""} · ${s.procedure}`}>
              <p className="text-sm" data-prep={s.procedure}><Link className="text-primary" href={`/bloc/${s.id}`}>n° {s.number}</Link> · {s.patient ? fullName(s.patient) : ""} · {s.surgeon?.full_name}{(s.patient?.allergies ?? []).length ? <b className="text-danger"> · Allergies : {s.patient!.allergies.join(", ")}</b> : null}</p>
              {s.status === "programmee" && <div className="mt-3 flex flex-wrap gap-2 text-sm">
                {!s.theatre && <Badge tone="warn">Salle non renseignée</Badge>}
                {!s.surgeon_id && <Badge tone="warn">Chirurgien non renseigné</Badge>}
                {!setsError && unavailableSets.length > 0 && <Badge tone="warn">{unavailableSets.length} plateau(x) à vérifier</Badge>}
                {consults && !consults.error && (fit === undefined || fit === false) && (
                  <Link href={`/bloc/${s.id}/anesthesie`} className="underline">
                    <Badge tone="warn">{fit === false ? "Avis anesthésique défavorable" : "Consultation anesthésique non enregistrée"}</Badge>
                  </Link>
                )}
                {consents && !consents.error && !consentBySurgery.has(s.id) && (
                  <Link href={`/bloc/${s.id}`} className="underline"><Badge tone="warn">Consentement non enregistré</Badge></Link>
                )}
              </div>}
              {c ? (
                <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
                  {c.positioning && <li><span className="text-muted">Installation : </span>{c.positioning}</li>}
                  {(c.sets as string[]).length > 0 && <li><span className="text-muted">Plateaux : </span>{(c.sets as string[]).map((id) => { const st = setOf.get(id); return st ? `${st.code} ${st.name}${st.status !== "sterile" ? " (NON STÉRILE)" : ""}` : ""; }).join(", ")}</li>}
                  {c.instruments && <li><span className="text-muted">Instruments : </span>{c.instruments}</li>}
                  {c.consumables && <li className="whitespace-pre-line"><span className="text-muted">Consommables : </span>{c.consumables}</li>}
                  {c.implants && <li><span className="text-muted">Implants : </span>{c.implants}</li>}
                </ul>) : <p className="mt-1 text-xs text-warn">Pas de fiche de préférences pour ce chirurgien et cette intervention.</p>}
            </Card>);
        })}
        {!listError && (list ?? []).length === 0 && <p className="text-sm text-muted">Aucune intervention ce jour-là.</p>}
      </div>
    </>
  );
}
