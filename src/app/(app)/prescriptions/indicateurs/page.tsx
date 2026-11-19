import Link from "next/link";
import { Badge, Button, Card, Field, Input, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { AWARE, aware, type Aware } from "@/lib/antibiotics";

export const metadata = { title: "Indicateurs de prescription" };

type Abx = { dci: string; atc: string | null; ordonnances: number; quantite: number; delivre: number; duree_moyenne: number; avec_indication: number };
type S = { ordonnances: number; ambulatoires: number; lignes: number; moyenne: number | null; pct_antibiotique: number | null; pct_injectable: number | null;
  pct_essentiels: number | null; pct_dci: number | null; pct_indication: number | null; antibiotiques: Abx[]; indications: { indication: string; n: number }[];
  prescripteurs: { nom: string; ordonnances: number; moyenne: number; pct_antibiotique: number }[] };

/** Indicateurs OMS/INRUD de prescription, avec leur valeur de référence. */
const REF = {
  moyenne: { label: "Médicaments par ordonnance", ref: "1,6 à 1,8", ok: (v: number) => v <= 2 },
  pct_antibiotique: { label: "Ordonnances avec antibiotique", ref: "≤ 30 %", ok: (v: number) => v <= 30 },
  pct_injectable: { label: "Ordonnances avec injectable", ref: "≤ 20 %", ok: (v: number) => v <= 20 },
  pct_dci: { label: "Prescrits en DCI (générique)", ref: "100 %", ok: (v: number) => v >= 95 },
  pct_essentiels: { label: "Sur la liste des médicaments essentiels", ref: "100 %", ok: (v: number) => v >= 95 },
  pct_indication: { label: "Antibiotiques avec indication renseignée", ref: "100 %", ok: (v: number) => v >= 95 },
} as const;
const fmt = (v: number | null, pct: boolean) => (v === null ? "—" : `${String(v).replace(".", ",")}${pct ? " %" : ""}`);

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "direction", "medecin", "pharmacie"]);
  const sp = await searchParams;
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Dakar" });
  const to = /^\d{4}-\d{2}-\d{2}$/.test(sp.au ?? "") ? sp.au : today;
  const from = /^\d{4}-\d{2}-\d{2}$/.test(sp.du ?? "") ? sp.du : new Date(new Date(to).getTime() - 89 * 86_400_000).toISOString().slice(0, 10);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("prescribing_indicators", { p_from: from, p_to: to });
  const s = data as S | null;
  const awareCount: Record<Aware, number> = { acces: 0, surveillance: 0, reserve: 0 };
  for (const a of s?.antibiotiques ?? []) awareCount[aware(a.atc)!] += a.ordonnances;
  const abxTotal = awareCount.acces + awareCount.surveillance + awareCount.reserve;
  const pctAccess = abxTotal ? Math.round((awareCount.acces / abxTotal) * 1000) / 10 : null;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Indicateurs de prescription" subtitle={`Méthode OMS/INRUD · du ${new Date(from).toLocaleDateString("fr-FR")} au ${new Date(to).toLocaleDateString("fr-FR")}`}
        actions={<Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/pharmacie">Pharmacie</Link>} />
      <form className="flex flex-wrap items-end gap-2">
        <Field label="Du"><Input type="date" name="du" defaultValue={from} /></Field>
        <Field label="Au"><Input type="date" name="au" defaultValue={to} /></Field>
        <Button variant="secondary">Afficher</Button>
      </form>
      {error && <p className="text-danger">{error.message}</p>}
      {s && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Ordonnances" value={<span data-ordonnances={s.ordonnances}>{s.ordonnances}</span>} hint={`${s.ambulatoires} en ambulatoire · ${s.lignes} lignes`} />
            <Stat label="Antibiotiques du groupe Accès" value={<span data-acces={pctAccess ?? ""}>{fmt(pctAccess, true)}</span>} hint="Objectif OMS : au moins 60 %" />
          </div>
          <Card title="Indicateurs de l'OMS">
            <Table head={["Indicateur", "Valeur", "Référence", ""]}>
              {(Object.keys(REF) as (keyof typeof REF)[]).map((k) => {
                const v = s[k];
                const pct = k !== "moyenne";
                return (
                  <tr key={k} data-indicateur={k} data-valeur={v ?? ""}>
                    <Td>{REF[k].label}</Td><Td className="font-semibold tabular-nums">{fmt(v, pct)}</Td><Td className="text-muted">{REF[k].ref}</Td>
                    <Td>{v === null ? null : REF[k].ok(Number(v)) ? <Badge tone="ok">Conforme</Badge> : <Badge tone="warn">À améliorer</Badge>}</Td>
                  </tr>
                );
              })}
            </Table>
          </Card>
          <div className="grid gap-4 lg:grid-cols-3">
            <Card title="Classification AWaRe" className="lg:col-span-1">
              <div className="flex flex-col gap-3">
                {(["acces", "surveillance", "reserve"] as Aware[]).map((g) => (
                  <div key={g} data-aware={g} data-n={awareCount[g]}>
                    <div className="mb-1 flex justify-between text-sm"><span><Badge tone={AWARE[g].tone}>{AWARE[g].label}</Badge></span><span className="tabular-nums">{awareCount[g]} · {abxTotal ? Math.round((awareCount[g] / abxTotal) * 100) : 0} %</span></div>
                    <div className="h-2 rounded bg-line"><div className={`h-2 rounded ${g === "acces" ? "bg-ok" : g === "surveillance" ? "bg-warn" : "bg-danger"}`} style={{ width: `${abxTotal ? (awareCount[g] / abxTotal) * 100 : 0}%` }} /></div>
                  </div>
                ))}
                <p className="text-xs text-muted">Part des ordonnances d&apos;antibiotiques par groupe. Le groupe Accès regroupe les antibiotiques de premier choix, à moindre risque de résistance.</p>
              </div>
            </Card>
            <Card title="Antibiotiques prescrits" className="lg:col-span-2">
              <Table head={["Antibiotique", "Groupe", "Ordonnances", "Quantité", "Durée moy.", "Lignes avec indication"]} empty="Aucun antibiotique prescrit sur la période.">
                {s.antibiotiques.map((a) => {
                  const g = aware(a.atc)!;
                  return (
                    <tr key={a.dci} data-antibiotique={a.dci}>
                      <Td className="font-semibold">{a.dci}</Td><Td><Badge tone={AWARE[g].tone}>{AWARE[g].label}</Badge></Td><Td className="tabular-nums">{a.ordonnances}</Td>
                      <Td className="tabular-nums">{a.quantite}</Td><Td className="tabular-nums">{String(a.duree_moyenne).replace(".", ",")} j</Td>
                      <Td className="tabular-nums">{a.avec_indication}</Td>
                    </tr>
                  );
                })}
              </Table>
            </Card>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Indications des antibiotiques">
              <Table head={["Indication", "Lignes"]} empty="—">
                {s.indications.map((x) => <tr key={x.indication}><Td>{x.indication}</Td><Td>{x.n}</Td></tr>)}
              </Table>
            </Card>
            <Card title="Par prescripteur">
              <Table head={["Prescripteur", "Ordonnances", "Médicaments / ord.", "Avec antibiotique"]}>
                {s.prescripteurs.map((x) => (
                  <tr key={x.nom}><Td>{x.nom}</Td><Td>{x.ordonnances}</Td><Td>{String(x.moyenne).replace(".", ",")}</Td>
                    <Td className={x.pct_antibiotique > 30 ? "font-semibold text-warn" : ""}>{String(x.pct_antibiotique).replace(".", ",")} %</Td></tr>
                ))}
              </Table>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
