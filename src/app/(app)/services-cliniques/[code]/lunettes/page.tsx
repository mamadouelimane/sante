import Link from "next/link";
import { notFound } from "next/navigation";
import { Button, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fullName } from "@/lib/format";
import { createGlasses } from "./actions";
import { GLASS_OPTIONS, rx } from "@/lib/optics";

export const metadata = { title: "Ordonnances de lunettes" };

export default async function Page({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "medecin", "infirmier"]);
  if ((await params).code !== "OPH") notFound();
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("optical_prescriptions").select("id, created_at, od_sphere, od_cylinder, od_axis, og_sphere, og_cylinder, og_axis, addition, lens_type, patient:patients(id, first_name, last_name, file_number), prescriber:profiles(full_name)").order("created_at", { ascending: false }).limit(50);
  type R = { id: string; created_at: string; od_sphere: number | null; od_cylinder: number | null; od_axis: number | null; og_sphere: number | null; og_cylinder: number | null; og_axis: number | null; addition: number | null; lens_type: string; patient: { id: string; first_name: string; last_name: string; file_number: string } | null; prescriber: { full_name: string } | null };
  const rows = (data ?? []) as unknown as R[];
  const n = (name: string, ph: string) => <Input name={name} inputMode="decimal" placeholder={ph} className="w-24" aria-label={name} />;
  return (
    <>
      <PageHeader title="Ordonnances de lunettes" subtitle="Ophtalmologie : réfraction de chaque œil, addition, écart pupillaire et type de verres ; ordonnance imprimable" actions={<Link className="text-sm text-primary" href="/services-cliniques/OPH">← Ophtalmologie</Link>} />
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      {can(staff, ["admin", "medecin"]) && (
        <Card title="Nouvelle ordonnance" className="mb-6">
          <form action={createGlasses} data-form-lunettes>
            <Field label="N° de dossier du patient" className="mb-3 max-w-xs"><Input name="file_number" required placeholder="P26-00123" /></Field>
            <table className="text-sm">
              <thead><tr className="text-left text-xs text-muted"><th className="pr-3" /><th className="pr-3">Sphère (D)</th><th className="pr-3">Cylindre (D)</th><th className="pr-3">Axe (°)</th></tr></thead>
              <tbody>
                <tr><td className="pr-3 font-semibold">Œil droit</td><td className="pr-3 py-1">{n("od_sphere", "-1,25")}</td><td className="pr-3">{n("od_cylinder", "-0,50")}</td><td>{n("od_axis", "90")}</td></tr>
                <tr><td className="pr-3 font-semibold">Œil gauche</td><td className="pr-3 py-1">{n("og_sphere", "-1,00")}</td><td className="pr-3">{n("og_cylinder", "")}</td><td>{n("og_axis", "")}</td></tr>
              </tbody>
            </table>
            <div className="mt-3 grid gap-3 sm:grid-cols-4">
              <Field label="Addition (D)"><Input name="addition" inputMode="decimal" placeholder="2,00" /></Field>
              <Field label="Écart pupillaire (mm)"><Input name="pupillary_distance" inputMode="decimal" placeholder="63" /></Field>
              <Field label="Verres"><Select name="lens_type" defaultValue="unifocal"><option value="unifocal">Unifocaux</option><option value="progressif">Progressifs</option><option value="double_foyer">Double foyer</option></Select></Field>
              <Field label="Port"><Select name="usage" defaultValue="permanent"><option value="permanent">Permanent</option><option value="loin">Vision de loin</option><option value="pres">Vision de près</option></Select></Field>
            </div>
            <div className="mt-3 flex flex-wrap gap-4 text-sm">{Object.entries(GLASS_OPTIONS).map(([k, v]) => <label key={k} className="flex items-center gap-2"><input type="checkbox" name={`opt_${k}`} /> {v}</label>)}</div>
            <Field label="Remarques" className="mt-3"><Input name="notes" /></Field>
            <Button className="mt-3">Établir l&apos;ordonnance</Button>
          </form>
        </Card>)}
      <Table head={["Date", "Patient", "Œil droit", "Œil gauche", "Add.", "Prescripteur", ""]} empty="Aucune ordonnance de lunettes.">
        {rows.map((r) => (
          <tr key={r.id} data-ordonnance={r.patient?.file_number}>
            <Td>{dateFr(r.created_at)}</Td><Td>{r.patient ? <Link className="text-primary" href={`/patients/${r.patient.id}`}>{fullName(r.patient)}</Link> : "—"}</Td>
            <Td className="tabular-nums">{rx(r.od_sphere, r.od_cylinder, r.od_axis)}</Td><Td className="tabular-nums">{rx(r.og_sphere, r.og_cylinder, r.og_axis)}</Td>
            <Td>{r.addition ? `+${Number(r.addition).toFixed(2).replace(".", ",")}` : ""}</Td><Td className="text-sm">{r.prescriber?.full_name}</Td>
            <Td><Link className="text-primary underline" href={`/services-cliniques/OPH/lunettes/${r.id}`}>Imprimer</Link></Td>
          </tr>))}
      </Table>
    </>
  );
}
