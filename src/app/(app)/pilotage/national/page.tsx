import Link from "next/link";
import { Badge, Card, Field, Input, LinkButton, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr } from "@/lib/format";
import { monthTitle } from "@/lib/management";
import {
  FACILITY_LEVEL, GAMBIA_LABEL, INDICATORS, MAP, REGIONS, REGION_CENTER, alertsOf, byDistrict, byRegion, outlinePath, positionOf, project,
  type Facility, type IndicatorKey, type Overview,
} from "@/lib/national-view";
import { saveFacilityProfile } from "./actions";

export const metadata = { title: "Vue nationale" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction"]);
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.mois ?? "") ? sp.mois! : new Date().toISOString().slice(0, 7);
  const ind = (INDICATORS.find(([k]) => k === sp.ind)?.[0] ?? "consultations") as IndicatorKey;
  const supabase = await createClient();
  const [{ data: me }, { data: grant }] = await Promise.all([
    supabase.from("clinics").select("name, region, district, facility_level, latitude, longitude, share_indicators, share_indicators_at").eq("id", staff.clinic_id).single(),
    supabase.from("authority_grants").select("scope, region, district, label").maybeSingle(),
  ]);
  const ov = grant ? ((await supabase.rpc("national_overview", { p_month: `${month}-01` })).data as Overview | null) : null;
  const list = ov?.etablissements ?? [];

  return (
    <>
      <PageHeader title="Vue nationale" subtitle={grant ? `${grant.label} — ${monthTitle(month)}` : "Partage des indicateurs de l'établissement"}
        actions={grant ? <LinkButton variant="secondary" href={`/pilotage/national/csv?mois=${month}`}>Exporter (CSV)</LinkButton> : null} />
      {sp.erreur && <div className="mb-4"><Notice tone="danger">{sp.erreur}</Notice></div>}
      {sp.ok && <div className="mb-4"><Notice tone="ok">Profil de l&apos;établissement enregistré.</Notice></div>}

      {grant && ov && <Authority ov={ov} list={list} month={month} ind={ind} />}

      <Card title="Profil de l'établissement et partage des indicateurs" className="mt-6">
        <p className="mb-3 text-sm text-muted">
          Seuls des <b>indicateurs agrégés</b> (nombres de consultations, d&apos;hospitalisations, de cas, ruptures de stock…) sont partagés avec
          l&apos;autorité sanitaire de votre région et le ministère : aucun nom ni dossier patient.
          {me?.share_indicators ? <> Partage actif depuis le {dateTimeFr(me.share_indicators_at!)}.</> : " Le partage est désactivé."}
        </p>
        {staff.role === "admin" ? (
          <form action={saveFacilityProfile} className="grid gap-3 sm:grid-cols-3">
            <Field label="Région"><Select name="region" defaultValue={me?.region ?? ""}><option value="">—</option>{REGIONS.map((r) => <option key={r}>{r}</option>)}</Select></Field>
            <Field label="District sanitaire"><Input name="district" defaultValue={me?.district ?? ""} placeholder="ex. Kédougou" /></Field>
            <Field label="Niveau"><Select name="level" defaultValue={me?.facility_level ?? ""}><option value="">—</option>{Object.entries(FACILITY_LEVEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>
            <Field label="Latitude" hint="ex. 12.5583"><Input name="lat" inputMode="decimal" defaultValue={me?.latitude ?? ""} /></Field>
            <Field label="Longitude" hint="ex. -12.1747"><Input name="lng" inputMode="decimal" defaultValue={me?.longitude ?? ""} /></Field>
            <label className="flex items-center gap-2 self-end pb-2 text-sm font-medium">
              <input type="checkbox" name="share" defaultChecked={!!me?.share_indicators} className="h-4 w-4" /> Partager les indicateurs agrégés
            </label>
            <div className="sm:col-span-3"><Submit>Enregistrer</Submit></div>
          </form>
        ) : (
          <p className="text-sm">{me?.region ?? "Région non renseignée"}{me?.district ? ` · district ${me.district}` : ""}{me?.facility_level ? ` · ${FACILITY_LEVEL[me.facility_level]}` : ""}</p>
        )}
        {!grant && (
          <p className="mt-4 text-xs text-muted">
            La vue multi-établissements est réservée aux autorités sanitaires (ministère, région médicale, district). Le périmètre est attribué par
            l&apos;exploitant de la plateforme sur demande officielle.
          </p>
        )}
      </Card>
    </>
  );
}

function Authority({ ov, list, month, ind }: { ov: Overview; list: Facility[]; month: string; ind: IndicatorKey }) {
  const now = Date.now();
  const tot = (k: IndicatorKey) => list.reduce((s, f) => s + Number(f[k] ?? 0), 0);
  const withAlerts = list.map((f) => ({ f, a: alertsOf(f, now) })).filter((x) => x.a.length);
  const max = Math.max(1, ...list.map((f) => Number(f[ind] ?? 0)));
  const label = INDICATORS.find(([k]) => k === ind)![1];
  const lits = list.reduce((s, f) => s + f.lits, 0), occ = list.reduce((s, f) => s + f.lits_occupes, 0);
  const q = (o: Record<string, string>) => `/pilotage/national?${new URLSearchParams({ mois: month, ind, ...o })}`;
  return (
    <>
      <form className="mb-4 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm font-medium">Mois<input type="month" name="mois" defaultValue={month} className="rounded-lg border border-line px-3 py-2" /></label>
        <label className="flex flex-col gap-1 text-sm font-medium">Indicateur sur la carte
          <select name="ind" defaultValue={ind} className="rounded-lg border border-line px-3 py-2">{INDICATORS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </label>
        <button className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white">Afficher</button>
      </form>
      <div className="mb-6 grid gap-3 sm:grid-cols-3 lg:grid-cols-6" data-totaux>
        <Stat label="Établissements" value={list.length} hint="ayant accepté le partage" />
        <Stat label="Consultations" value={tot("consultations").toLocaleString("fr-FR")} />
        <Stat label="Hospitalisations" value={tot("admissions").toLocaleString("fr-FR")} />
        <Stat label="Paludisme" value={tot("paludisme").toLocaleString("fr-FR")} />
        <Stat label="Occupation des lits" value={lits ? `${Math.round((100 * occ) / lits)} %` : "—"} hint={`${occ} / ${lits} lits, ce jour`} />
        <Stat label="En alerte" value={withAlerts.length} />
      </div>
      {list.length === 0 && <Notice tone="info">Aucun établissement de votre périmètre ne partage encore ses indicateurs.</Notice>}
      <div className="grid gap-6 xl:grid-cols-5">
        <Card title={`Carte — ${label.toLowerCase()}`} className="xl:col-span-3">
          <svg viewBox={`0 0 ${MAP.w} ${MAP.h}`} className="w-full" role="img" aria-label={`Carte schématique : ${label}`} data-carte>
            <path d={outlinePath()} className="fill-primary/5 stroke-primary/40" strokeWidth={1.5} />
            {(() => { const [x, y] = project(...GAMBIA_LABEL); return <text x={x} y={y} className="fill-muted" fontSize={10} textAnchor="middle">Gambie</text>; })()}
            {Object.entries(REGION_CENTER).map(([r, [la, lo]]) => { const [x, y] = project(la, lo); return <text key={r} x={x} y={y - 9} fontSize={9} textAnchor="middle" className="fill-muted">{r}</text>; })}
            {list.map((f, i) => {
              const p = positionOf(f, i);
              if (!p) return null;
              const v = Number(f[ind] ?? 0), a = alertsOf(f, now);
              const r = 4 + 18 * Math.sqrt(v / max);
              return (
                <g key={f.id} data-point={f.id}>
                  <circle cx={p[0]} cy={p[1]} r={r} className={a.length ? "fill-danger/60 stroke-danger" : "fill-primary/60 stroke-primary"} strokeWidth={1} />
                  <title>{`${f.nom} — ${label} : ${v}${a.length ? ` — ${a.join(", ")}` : ""}`}</title>
                </g>
              );
            })}
          </svg>
          <p className="mt-2 text-xs text-muted">Carte schématique. Taille du cercle proportionnelle à l&apos;indicateur ; en rouge, un établissement en alerte. Sans coordonnées, l&apos;établissement est placé près du chef-lieu de sa région.</p>
        </Card>
        <Card title={`Alertes (${withAlerts.length})`} className="xl:col-span-2">
          {withAlerts.length === 0 ? <p className="text-sm text-ok">Aucune alerte.</p> : (
            <ul className="space-y-2 text-sm" data-alertes>
              {withAlerts.map(({ f, a }) => <li key={f.id}><b>{f.nom}</b> <span className="text-muted">({f.region ?? "région ?"})</span> — {a.join(" ; ")}</li>)}
            </ul>
          )}
        </Card>
      </div>
      <Card title="Par région" className="mt-6">
        <Table head={["Région", "Établissements", ...INDICATORS.slice(0, 7).map(([, l]) => l), "Occupation"]}>
          {byRegion(list).map((r) => (
            <tr key={r.region} data-region={r.region}>
              <Td className="font-semibold">{r.region}</Td><Td>{r.n}</Td>
              {INDICATORS.slice(0, 7).map(([k]) => <Td key={k} className="tabular-nums">{r.sum[k]}</Td>)}
              <Td>{r.lits ? `${Math.round((100 * r.lits_occupes) / r.lits)} %` : "—"}</Td>
            </tr>
          ))}
        </Table>
      </Card>
      <Card title="Par district sanitaire" className="mt-6">
        <Table head={["Région", "District", "Établissements", ...INDICATORS.slice(0, 6).map(([, l]) => l), "Occupation"]}>
          {byDistrict(list).map((r) => (
            <tr key={`${r.region}|${r.district}`} data-district={r.district}>
              <Td className="text-sm">{r.region}</Td><Td className="font-semibold">{r.district}</Td><Td>{r.n}</Td>
              {INDICATORS.slice(0, 6).map(([k]) => <Td key={k} className="tabular-nums">{r.sum[k]}</Td>)}
              <Td>{r.lits ? `${Math.round((100 * r.lits_occupes) / r.lits)} %` : "—"}</Td>
            </tr>
          ))}
        </Table>
      </Card>
      <Card title="Par établissement" className="mt-6">
        <Table head={["Établissement", "Région / district", label, "Consultations", "Hospitalisations", "Ruptures", "Dernière saisie"]} empty="Aucun établissement.">
          {[...list].sort((a, b) => Number(b[ind]) - Number(a[ind])).map((f) => (
            <tr key={f.id} data-etab={f.nom}>
              <Td><div className="font-semibold">{f.nom}</div><div className="text-xs text-muted">{FACILITY_LEVEL[f.niveau ?? ""] ?? ""}</div></Td>
              <Td className="text-sm">{f.region ?? "—"}{f.district ? ` / ${f.district}` : ""}</Td>
              <Td className="font-semibold tabular-nums">{f[ind]}</Td><Td className="tabular-nums">{f.consultations}</Td><Td className="tabular-nums">{f.admissions}</Td>
              <Td>{f.ruptures ? <Badge tone="danger">{f.ruptures}</Badge> : "0"}</Td>
              <Td className="text-xs">{f.derniere_activite ? dateFr(f.derniere_activite) : "—"}</Td>
            </tr>
          ))}
        </Table>
        <p className="mt-2 text-xs text-muted"><Link className="underline" href={q({ ind: "paludisme" })}>Voir le paludisme sur la carte</Link> · périmètre : {ov.perimetre.scope === "national" ? "national" : ov.perimetre.scope === "region" ? `région de ${ov.perimetre.region}` : `district de ${ov.perimetre.district}`}</p>
      </Card>
    </>
  );
}
