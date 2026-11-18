import Link from "next/link";
import { Badge, Card, Input, LinkButton, PageHeader, Stat, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr } from "@/lib/format";
import { period } from "@/lib/reports";
import { AGE_BANDS, morbidity } from "@/lib/morbidity";
import { ICD_CHAPTERS } from "@/lib/icd";

export const metadata = { title: "Morbidité CIM-10" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin", "direction", "medecin"]);
  const p = period(await searchParams);
  const supabase = await createClient();
  const { rows, chapters, total } = await morbidity(supabase, p);
  return (
    <>
      <PageHeader title="Morbidité (CIM-10)" subtitle={`Nouveaux diagnostics codés du ${dateFr(p.du)} au ${dateFr(p.au)} · un patient compte une fois par maladie`}
        actions={<>
          <LinkButton prefetch={false} variant="secondary" href={`/rapports/morbidite/export?du=${p.du}&au=${p.au}`}>Export CSV</LinkButton>
          <LinkButton variant="secondary" href={`/rapports/surveillance?du=${p.du}&au=${p.au}`}>Maladies à déclaration obligatoire</LinkButton>
        </>} />
      <form className="mb-6 flex flex-wrap items-end gap-2">
        <label className="text-sm">Du <Input type="date" name="du" defaultValue={p.du} /></label>
        <label className="text-sm">Au <Input type="date" name="au" defaultValue={p.au} /></label>
        <button className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold">Afficher</button>
      </form>
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Diagnostics" value={total} />
        <Stat label="Maladies différentes" value={rows.length} />
        <Stat label="Déclaration obligatoire" value={rows.filter((r) => r.notifiable).reduce((s, r) => s + r.total, 0)} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Table head={["Code", "Maladie", "Total", "F", "M", ...AGE_BANDS.slice(0, 6)]} empty="Aucun diagnostic codé sur la période.">
            {rows.map((r) => (
              <tr key={r.code} data-morb={r.code}>
                <Td className="font-mono">{r.code}</Td>
                <Td>{r.label} {r.notifiable && <Badge tone="danger">MDO</Badge>}</Td>
                <Td className="tabular-nums font-semibold">{r.total}</Td>
                <Td className="tabular-nums">{r.F}</Td><Td className="tabular-nums">{r.M}</Td>
                {AGE_BANDS.slice(0, 6).map((b) => <Td key={b} className="tabular-nums text-muted">{r.bands[b] || ""}</Td>)}
              </tr>
            ))}
          </Table>
        </div>
        <Card title="Par grand chapitre">
          <ul className="flex flex-col gap-1 text-sm">
            {chapters.map(([c, n]) => <li key={c} className="flex justify-between gap-2"><span>{ICD_CHAPTERS[c] ?? c}</span><b className="tabular-nums">{n}</b></li>)}
          </ul>
          <p className="mt-4 text-xs text-muted"><Link className="text-primary" href="/rapports">← Rapports d&apos;activité</Link></p>
        </Card>
      </div>
    </>
  );
}
