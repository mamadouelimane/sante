import Link from "next/link";
import { Badge, Card, LinkButton, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { bhutani, weightLoss } from "@/lib/maternity-safety";

export const metadata = { title: "Néonatologie" };
export const dynamic = "force-dynamic";
type N = { id: string; rank: number; sex: string | null; weight_g: number | null; neonatal_unit: boolean; unit_reason: string | null;
  delivery: { delivered_at: string; ga_weeks: number | null; pregnancy: { patient: { first_name: string; last_name: string } } };
  checks: { checked_at: string; weight_g: number | null; bilirubin: number | null; kangaroo_hours: number | null; danger_signs: string[] }[] };

export default async function Page() {
  await requireRole(["admin", "medecin", "infirmier", "direction", "qualite"]);
  const supabase = await createClient();
  const since = new Date(Date.now() - 28 * 864e5).toISOString();
  const { data } = await supabase.from("newborns").select("id, rank, sex, weight_g, neonatal_unit, unit_reason, delivery:deliveries!inner(delivered_at, ga_weeks, pregnancy:pregnancies(patient:patients(first_name, last_name))), checks:newborn_checks(checked_at, weight_g, bilirubin, kangaroo_hours, danger_signs)")
    .eq("alive", true).gte("delivery.delivered_at", since).limit(300);
  const rows = ((data ?? []) as unknown as N[]).map((n) => {
    const cs = [...n.checks].sort((a, b) => a.checked_at.localeCompare(b.checked_at));
    const lastW = [...cs].reverse().find((c) => c.weight_g)?.weight_g ?? null;
    const lastB = [...cs].reverse().find((c) => c.bilirubin !== null);
    const born = +new Date(n.delivery.delivered_at);
    const bz = lastB ? bhutani((+new Date(lastB.checked_at) - born) / 36e5, lastB.bilirubin!) : null;
    const danger = cs.at(-1)?.danger_signs ?? [];
    const risk = n.neonatal_unit || (n.weight_g ?? 9999) < 2500 || (n.delivery.ga_weeks ?? 40) < 37 || danger.length > 0 || bz?.zone === "haut";
    return { n, last: cs.at(-1), loss: weightLoss(n.weight_g, lastW), bz, danger, risk };
  }).sort((a, b) => Number(b.n.neonatal_unit) - Number(a.n.neonatal_unit) || Number(b.risk) - Number(a.risk) || b.n.delivery.delivered_at.localeCompare(a.n.delivery.delivered_at));
  return (
    <>
      <PageHeader title="Néonatologie" subtitle="Nouveau-nés des 28 derniers jours : unité de néonatologie, petits poids, ictère, signes de danger" actions={<><LinkButton href="/maternite/kangourou">Méthode kangourou</LinkButton><LinkButton variant="secondary" href="/maternite">Mère et enfant</LinkButton></>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        <Stat label="En néonatologie" value={rows.filter((r) => r.n.neonatal_unit).length} />
        <Stat label="Faible poids (< 2 500 g)" value={rows.filter((r) => (r.n.weight_g ?? 9999) < 2500).length} />
        <Stat label="Ictère en zone à haut risque" value={rows.filter((r) => r.bz?.zone === "haut").length} />
        <Stat label="Sans examen depuis la naissance" value={rows.filter((r) => !r.last).length} />
      </div>
      <Card>
        <Table head={["Nouveau-né", "Naissance", "Poids naissance", "Dernier examen", "Variation", "Bilirubine", "Alertes"]} empty="Aucun nouveau-né sur la période.">
          {rows.map(({ n, last, loss, bz, danger }) => (
            <tr key={n.id} data-nb={n.id}>
              <Td><Link className="font-semibold text-primary" href={`/maternite/nouveau-ne/${n.id}`}>Bébé {n.rank > 1 ? `${n.rank} ` : ""}de {n.delivery.pregnancy.patient.first_name} {n.delivery.pregnancy.patient.last_name}</Link>{n.neonatal_unit && <div><Badge tone="warn">Néonatologie{n.unit_reason ? ` · ${n.unit_reason}` : ""}</Badge></div>}</Td>
              <Td className="text-sm">{dateTimeFr(n.delivery.delivered_at)}<div className="text-xs text-muted">{n.delivery.ga_weeks ?? "?"} SA</div></Td>
              <Td>{n.weight_g ? `${n.weight_g} g` : "—"}</Td>
              <Td className="text-sm">{last ? dateTimeFr(last.checked_at) : <Badge tone="warn">Aucun</Badge>}</Td>
              <Td>{loss !== null ? <Badge tone={loss > 10 ? "danger" : loss > 7 ? "warn" : "ok"}>{loss > 0 ? "-" : "+"}{Math.abs(loss).toString().replace(".", ",")} %</Badge> : "—"}</Td>
              <Td>{bz ? <Badge tone={bz.tone}>{bz.zone === "haut" ? "Haut risque" : bz.zone === "intermediaire_haut" ? "Interm. haut" : bz.zone === "intermediaire_bas" ? "Interm. bas" : "Bas"}</Badge> : "—"}</Td>
              <Td className="text-xs text-danger">{danger.join(", ")}</Td>
            </tr>))}
        </Table>
      </Card>
    </>
  );
}
