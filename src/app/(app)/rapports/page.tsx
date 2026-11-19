import { Button, Card, Input, LinkButton, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { PAY_METHOD, PAY_METHOD_ALL } from "@/lib/labels";
import { buildReports, period } from "@/lib/reports";

export const metadata = { title: "Rapports" };

function RowsTable({ rows, money = true, unit = "Nombre" }: { rows: { label: string; count: number; amount: number }[]; money?: boolean; unit?: string }) {
  return (
    <Table head={money ? ["Libellé", unit, "Montant"] : ["Libellé", unit]} empty="Rien sur la période.">
      {rows.map((r) => (
        <tr key={r.label}><Td>{r.label}</Td><Td className="tabular-nums">{r.count}</Td>{money && <Td className="tabular-nums text-right">{fcfa(r.amount)}</Td>}</tr>
      ))}
    </Table>
  );
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "direction"]);
  const p = period(await searchParams);
  const supabase = await createClient();
  const r = await buildReports(supabase, p);
  const exp = (t: string) => `/rapports/export?type=${t}&du=${p.du}&au=${p.au}`;

  return (
    <>
      <PageHeader title="Rapports" subtitle={`Du ${dateFr(p.du)} au ${dateFr(p.au)}`} actions={<>
        <LinkButton variant="secondary" href={`/rapports/services?du=${p.du}&au=${p.au}`}>Recettes par service</LinkButton>
        <LinkButton variant="secondary" href={`/rapports/morbidite?du=${p.du}&au=${p.au}`}>Morbidité CIM-10</LinkButton>
        <LinkButton variant="secondary" href="/rapports/surveillance">Déclaration obligatoire</LinkButton>
        <LinkButton prefetch={false} variant="secondary" href={`/rapports/dhis2?mois=${p.au.slice(0, 7)}`}>Rapport mensuel DHIS2</LinkButton>
      </>} />
      <form className="mb-6 flex flex-wrap items-end gap-2">
        <Input type="date" name="du" defaultValue={p.du} className="w-auto" aria-label="Du" />
        <Input type="date" name="au" defaultValue={p.au} className="w-auto" aria-label="Au" />
        <Button variant="secondary" type="submit">Afficher</Button>
      </form>
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Facturé" value={fcfa(r.totals.invoiced)} hint={`${r.totals.invoices} facture(s), ${r.totals.cancelled} annulée(s)`} />
        <Stat label="Encaissé" value={fcfa(r.totals.collected)} />
        <Stat label="Reste à encaisser" value={fcfa(r.totals.outstanding)} />
        <Stat label="Consultations" value={r.totals.visits} hint={`${r.totals.labTests} examen(s) de labo`} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Encaissements par mode" actions={<LinkButton variant="ghost" href={exp("encaissements")}>CSV</LinkButton>}>
          <RowsTable rows={r.byMethod.map((x) => ({ ...x, label: PAY_METHOD_ALL[x.label] ?? x.label }))} unit="Paiements" />
        </Card>
        <Card title="Consultations par médecin (OPD)" actions={<LinkButton variant="ghost" href={exp("opd")}>CSV</LinkButton>}>
          <RowsTable rows={r.opdByDoctor} money={false} unit="Patients vus" />
        </Card>
        <Card title="Rapport des services" actions={<LinkButton variant="ghost" href={exp("services")}>CSV</LinkButton>}>
          <RowsTable rows={r.services} unit="Quantité" />
        </Card>
        <Card title="Rapport des forfaits" actions={<LinkButton variant="ghost" href={exp("forfaits")}>CSV</LinkButton>}>
          <RowsTable rows={r.packages} unit="Quantité" />
        </Card>
        <Card title="Consultations facturées" actions={<LinkButton variant="ghost" href={exp("consultations")}>CSV</LinkButton>}>
          <RowsTable rows={r.consultations} unit="Quantité" />
        </Card>
        <Card title="Examens de laboratoire" actions={<LinkButton variant="ghost" href={exp("labo")}>CSV</LinkButton>}>
          <RowsTable rows={r.lab} unit="Demandes" />
        </Card>
        <Card title="Fréquentation par jour" className="lg:col-span-2">
          <div className="flex h-40 items-end gap-1">
            {r.opdByDay.length === 0 && <p className="text-sm text-muted">Aucune consultation sur la période.</p>}
            {r.opdByDay.map((d) => {
              const max = Math.max(...r.opdByDay.map((x) => x.count));
              return (
                <div key={d.label} className="group flex flex-1 flex-col items-center justify-end" title={`${dateFr(d.label)} : ${d.count}`}>
                  <span className="text-[10px] text-muted opacity-0 group-hover:opacity-100">{d.count}</span>
                  <div className="w-full max-w-8 rounded-t bg-primary" style={{ height: `${(d.count / max) * 100}%`, minHeight: 2 }} />
                </div>
              );
            })}
          </div>
        </Card>
      </div>
    </>
  );
}
