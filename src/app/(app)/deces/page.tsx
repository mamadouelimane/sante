import Link from "next/link";
import { Badge, Button, Card, Field, Input, LinkButton, PageHeader, Stat, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, fullName } from "@/lib/format";
import { MANNER, PLACE } from "@/lib/deaths";

export const metadata = { title: "Décès" };
type S = { deces: number; hospitaliers: number; sorties: number; avant_48h: number; maternels: number; enfants_moins5: number; causes: { code: string; label: string; n: number }[]; par_mode: Record<string, number> };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier", "direction", "accueil"]);
  const sp = await searchParams;
  const today = new Date().toISOString().slice(0, 10);
  const to = /^\d{4}-\d{2}-\d{2}$/.test(sp.au ?? "") ? sp.au : today;
  const from = /^\d{4}-\d{2}-\d{2}$/.test(sp.du ?? "") ? sp.du : `${today.slice(0, 4)}-01-01`;
  const supabase = await createClient();
  const medical = can(staff, ["admin", "medecin", "direction"]);
  const [{ data }, { data: st }] = await Promise.all([
    supabase.from("death_certificates").select("id, number, died_at, place, manner, status, underlying_icd, patient:patients(first_name, last_name, file_number)").order("died_at", { ascending: false }).limit(100),
    medical ? supabase.rpc("mortality_stats", { p_from: from, p_to: to }) : Promise.resolve({ data: null }),
  ]);
  const s = st as S | null;
  type R = { id: string; number: number; died_at: string; place: string; manner: string; status: string; underlying_icd: string | null; patient: { first_name: string; last_name: string; file_number: string } | null };
  return (
    <>
      <PageHeader title="Décès" subtitle="Certificats médicaux de décès (modèle de l'OMS, causes codées CIM-10) et statistiques de mortalité"
        actions={<LinkButton variant="secondary" href="/morgue">Morgue</LinkButton>} />
      {s && (
        <>
          <form className="mb-3 flex flex-wrap items-end gap-2">
            <Field label="Du"><Input type="date" name="du" defaultValue={from} /></Field>
            <Field label="Au"><Input type="date" name="au" defaultValue={to} /></Field>
            <Button variant="secondary">Afficher</Button>
          </form>
          <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4" data-mortalite>
            <Stat label="Décès certifiés" value={<span data-deces={s.deces}>{s.deces}</span>} hint={`${s.hospitaliers} en hospitalisation`} />
            <Stat label="Mortalité hospitalière" value={s.sorties ? `${Math.round((1000 * s.hospitaliers) / s.sorties) / 10} %` : "—"} hint={`pour ${s.sorties} sorties · ${s.avant_48h} avant 48 h`} />
            <Stat label="Décès maternels" value={<span data-maternels={s.maternels}>{s.maternels}</span>} hint="enceinte ou dans les 42 jours" />
            <Stat label="Enfants de moins de 5 ans" value={s.enfants_moins5} />
          </div>
          {s.causes.length > 0 && (
            <Card title="Principales causes initiales" className="mb-4">
              <Table head={["Code", "Cause initiale", "Décès"]}>
                {s.causes.map((c) => <tr key={c.code ?? "x"} data-cause-initiale={c.code}><Td className="font-mono">{c.code}</Td><Td>{c.label ?? "—"}</Td><Td>{c.n}</Td></tr>)}
              </Table>
            </Card>
          )}
        </>
      )}
      <Table head={["N°", "Défunt", "Décès", "Lieu", ...(medical ? ["Cause initiale"] : []), "Statut"]} empty="Aucun décès déclaré.">
        {((data ?? []) as unknown as R[]).map((r) => (
          <tr key={r.id}>
            <Td><Link className="font-semibold text-primary" href={`/deces/${r.id}`}>{r.number}</Link></Td>
            <Td>{fullName(r.patient)}<div className="text-xs text-muted">{r.patient?.file_number}</div></Td>
            <Td className="text-sm">{dateTimeFr(r.died_at)}</Td>
            <Td className="text-sm">{PLACE[r.place]}{r.manner !== "naturelle" && medical ? <div className="text-xs text-warn">{MANNER[r.manner]}</div> : null}</Td>
            {medical && <Td className="font-mono text-sm">{r.underlying_icd ?? "—"}</Td>}
            <Td>{r.status === "certifie" ? <Badge tone="ok">Signé</Badge> : <Badge tone="warn">Brouillon</Badge>}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
