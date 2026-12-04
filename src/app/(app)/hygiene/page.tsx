import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr, timeFr } from "@/lib/format";
import { RISK } from "@/lib/logistics";
import { addZone, logCleaning } from "./actions";

export const metadata = { title: "Hygiène des locaux" };
const OK: Record<string, string> = { zone: "Zone ajoutée.", bionettoyage: "Bionettoyage tracé.", desinfection: "Désinfection tracée.", controle: "Contrôle enregistré." };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const me = await requireRole(["admin", "qualite", "technique", "infirmier", "medecin", "direction"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const start = new Date(); start.setUTCHours(0, 0, 0, 0);
  const since30 = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [{ data: zones }, { data: logs }, { data: ctrl }] = await Promise.all([
    supabase.from("hygiene_zones").select("id, name, risk, per_day").eq("active", true).order("risk", { ascending: false }).order("name"),
    supabase.from("cleaning_logs").select("zone_id, kind, done_at").gte("done_at", start.toISOString()),
    supabase.from("cleaning_logs").select("id, done_at, compliant, note, zone:hygiene_zones(name), by:profiles(full_name)").eq("kind", "controle").gte("done_at", since30).order("done_at", { ascending: false }),
  ]);
  const hour = new Date().getUTCHours();
  const rows = (zones ?? []).map((z) => {
    const done = (logs ?? []).filter((l) => l.zone_id === z.id && l.kind !== "controle");
    const expectedNow = Math.min(z.per_day, Math.floor(((hour + 1) / 24) * z.per_day + 0.5));
    return { z, done, late: done.length < expectedNow };
  });
  type C = { id: string; done_at: string; compliant: boolean; note: string | null; zone: { name: string } | null; by: { full_name: string } | null };
  const controls = (ctrl ?? []) as unknown as C[];
  const rate = controls.length ? Math.round((100 * controls.filter((c) => c.compliant).length) / controls.length) : null;
  const ctl = can(me, ["admin", "qualite", "infirmier"]);
  return (
    <>
      <PageHeader title="Hygiène des locaux" subtitle="Plan de bionettoyage par zone à risque, traçabilité et contrôles" actions={<><Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/hygiene/dechets">Déchets de soins</Link><Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/hygiene/mains">Hygiène des mains</Link><Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/hygiene/precautions">Prévention des infections (BMR, IAS)</Link><Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/hygiene/aes">Accidents d&apos;exposition au sang</Link><Link className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold" href="/hygiene/environnement">Surveillance de l&apos;environnement</Link></>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Zones suivies" value={rows.length} />
        <Stat label="Zones en retard aujourd'hui" value={rows.filter((r) => r.late).length} />
        <Stat label="Contrôles conformes (30 j)" value={rate === null ? "—" : `${rate} %`} hint={`${controls.length} contrôle(s)`} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Table head={["Zone", "Niveau de risque", "Aujourd'hui", "Tracer"]} empty="Aucune zone : ajoutez les zones de l'établissement.">
            {rows.map(({ z, done, late }) => (
              <tr key={z.id} data-zone={z.name}>
                <Td className="font-semibold">{z.name}</Td>
                <Td><Badge tone={RISK[z.risk].tone}>{RISK[z.risk].label}</Badge></Td>
                <Td>{late ? <Badge tone="danger">{done.length} / {z.per_day} — en retard</Badge> : <Badge tone="ok">{done.length} / {z.per_day}</Badge>}{done.length > 0 && <div className="text-xs text-muted">dernier à {timeFr(done[done.length - 1].done_at)}</div>}</Td>
                <Td>
                  <form action={logCleaning.bind(null, z.id, "bionettoyage")} className="flex gap-1" data-nettoyer>
                    <input name="product" placeholder="Produit" className="w-28 rounded-lg border border-line px-2 text-sm" aria-label="Produit" />
                    <Submit variant="secondary">Bionettoyage fait</Submit>
                  </form>
                  {ctl && (
                    <details className="mt-1 text-sm"><summary className="cursor-pointer text-muted">Contrôle</summary>
                      <form action={logCleaning.bind(null, z.id, "controle")} className="mt-1 flex flex-wrap gap-1" data-controle>
                        <Select name="compliant" defaultValue="1" aria-label="Résultat" className="w-36"><option value="1">Conforme</option><option value="0">Non conforme</option></Select>
                        <input name="note" placeholder="Constat" className="w-40 rounded-lg border border-line px-2 text-sm" aria-label="Constat" />
                        <Submit variant="secondary">Enregistrer</Submit>
                      </form>
                    </details>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
          <h2 className="mb-2 mt-8 font-semibold">Contrôles des 30 derniers jours</h2>
          <Table head={["Date", "Zone", "Résultat", "Constat", "Par"]} empty="Aucun contrôle.">
            {controls.map((c) => (
              <tr key={c.id}><Td className="text-xs">{dateTimeFr(c.done_at)}</Td><Td>{c.zone?.name}</Td><Td>{c.compliant ? <Badge tone="ok">Conforme</Badge> : <Badge tone="danger">Non conforme</Badge>}</Td><Td className="text-sm">{c.note ?? ""}</Td><Td className="text-xs">{c.by?.full_name}</Td></tr>
            ))}
          </Table>
        </div>
        {can(me, ["admin", "qualite", "technique", "infirmier"]) && (
          <Card title="Nouvelle zone">
            <form action={addZone} className="flex flex-col gap-3" data-nouvelle-zone>
              <Field label="Zone"><Input name="name" required placeholder="Bloc opératoire, salle 1" /></Field>
              <Field label="Niveau de risque"><Select name="risk" defaultValue="2">{[4, 3, 2, 1].map((r) => <option key={r} value={r}>{RISK[r].label}</option>)}</Select></Field>
              <Field label="Bionettoyages par jour"><Input name="per_day" inputMode="numeric" defaultValue="2" /></Field>
              <Submit>Ajouter</Submit>
            </form>
          </Card>
        )}
      </div>
    </>
  );
}
