import Link from "next/link";
import { Input, LinkButton, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { monthRange } from "@/lib/departments";
import { financeByDepartment } from "@/lib/dept-finance";

export const metadata = { title: "Recettes par service" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "direction", "caisse"]);
  const sp = await searchParams;
  const m = monthRange();
  const du = sp.du || m.du, au = sp.au || m.au;
  const supabase = await createClient();
  const { rows, total } = await financeByDepartment(supabase, du, au);
  const shown = rows.filter((r) => r.billed > 0 || sp.tous);
  const pct = (n: number) => (total.billed ? `${((100 * n) / total.billed).toFixed(1)} %` : "—");
  return (
    <>
      <PageHeader title="Recettes par service" subtitle={`Comptabilité analytique du ${dateFr(du)} au ${dateFr(au)} · tous les encaissements passent par la caisse centrale`}
        actions={<>
          <LinkButton prefetch={false} variant="secondary" href={`/rapports/services/export?du=${du}&au=${au}`}>Export CSV</LinkButton>
          <LinkButton variant="secondary" href="/services">Services</LinkButton>
        </>} />
      <form className="mb-6 flex flex-wrap items-end gap-2">
        <label className="text-sm">Du <Input type="date" name="du" defaultValue={du} /></label>
        <label className="text-sm">Au <Input type="date" name="au" defaultValue={au} /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="tous" value="1" defaultChecked={!!sp.tous} />Afficher les services sans recette</label>
        <button className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold">Afficher</button>
      </form>
      <div className="mb-6 grid gap-4 sm:grid-cols-4" data-fin-total>
        <Stat label="Facturé" value={fcfa(total.billed)} />
        <Stat label="Part des organismes (CSU, IPM, assurances, État)" value={fcfa(total.payer_part)} />
        <Stat label="Part des patients" value={fcfa(total.patient_part)} />
        <Stat label="Encaissé par la caisse" value={fcfa(total.collected)} hint={total.billed ? `${Math.round((100 * total.collected) / total.billed)} % du facturé` : undefined} />
      </div>
      <Table head={["Service", "Pôle", "Facturé", "Part", "Organismes", "Patients", "Encaissé", "Maintenance"]} empty="Aucune recette sur la période.">
        {shown.map((r) => (
          <tr key={r.department_id ?? "none"} data-fin={r.code ?? "NA"}>
            <Td>{r.department_id ? <Link className="font-semibold text-primary" href={`/services/${r.department_id}`}>{r.name}</Link> : <span className="text-danger">{r.name}</span>}</Td>
            <Td className="text-muted">{r.pole ?? "—"}</Td>
            <Td className="tabular-nums font-semibold">{fcfa(r.billed)}</Td>
            <Td className="tabular-nums text-muted">{pct(r.billed)}</Td>
            <Td className="tabular-nums">{fcfa(r.payer_part)}</Td>
            <Td className="tabular-nums">{fcfa(r.patient_part)}</Td>
            <Td className="tabular-nums">{fcfa(r.collected)}</Td>
            <Td className="tabular-nums text-muted">{r.maintenance_cost ? fcfa(r.maintenance_cost) : "—"}</Td>
          </tr>
        ))}
      </Table>
      <p className="mt-3 text-xs text-muted">Affectation automatique : actes au service de l&apos;acte, consultations au service du médecin, journées d&apos;hospitalisation à l&apos;unité, médicaments à la pharmacie, examens au laboratoire ou à l&apos;imagerie. L&apos;encaissé et la part des organismes sont répartis au prorata des lignes de chaque facture.</p>
    </>
  );
}
