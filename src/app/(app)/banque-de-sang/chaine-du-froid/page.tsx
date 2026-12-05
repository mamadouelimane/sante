import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { STORAGE_KIND } from "@/lib/echo-blood-eye";
import { addStorageDevice, addStorageReading } from "../qualite-actions";

export const metadata = { title: "Chaîne du froid des produits sanguins" };
export const dynamic = "force-dynamic";
const OK: Record<string, string> = { enceinte: "Enceinte ajoutée.", releve: "Relevé enregistré." };
const c = (v: number) => `${String(v).replace(".", ",")} °C`;

/** Enceintes de stockage, relevés de température et écarts, avec la mesure prise. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "labo", "medecin", "direction"]);
  const sp = await searchParams;
  const lab = can(staff, ["admin", "labo"]);
  const supabase = await createClient();
  const since = new Date(Date.now() - 14 * 864e5).toISOString();
  const [{ data: devices }, { data: reads }] = await Promise.all([
    supabase.from("blood_storage_devices").select("*").eq("active", true).order("name"),
    supabase.from("blood_storage_readings").select("*, by:profiles!blood_storage_readings_read_by_fkey(full_name)").gte("read_at", since).order("read_at", { ascending: false }),
  ]);
  const last = (d: string) => (reads ?? []).find((r) => r.device_id === d);
  const noon = new Date(); noon.setHours(0, 0, 0, 0);
  return (
    <>
      <PageHeader title="Chaîne du froid" subtitle="Températures des enceintes de la banque de sang, relevées au moins deux fois par jour"
        actions={<Link className="text-sm font-semibold text-primary" href="/banque-de-sang/stock">Stock</Link>} />
      {sp.ok && OK[sp.ok] && <Notice tone="ok">{OK[sp.ok]}</Notice>}
      {sp.erreur && <Notice tone="danger"><span data-erreur>{sp.erreur}</span></Notice>}
      <div className="mb-6 grid gap-4 md:grid-cols-3">
        {(devices ?? []).map((d) => { const l = last(d.id); return (
          <div key={d.id} className="rounded-[var(--radius-card)] border border-line bg-surface p-4 text-sm" data-enceinte={d.name}>
            <p className="font-semibold">{d.name}</p>
            <p className="text-xs text-muted">Plage {c(d.min_c)} à {c(d.max_c)}{d.location ? ` · ${d.location}` : ""}</p>
            {l ? <p className="mt-2">Dernier relevé <b className={l.out_of_range ? "text-danger" : ""}>{c(l.temp_c)}</b> · {dateTimeFr(l.read_at)}</p> : <p className="mt-2 text-muted">Aucun relevé.</p>}
            {l?.out_of_range && <Badge tone="danger">Hors plage</Badge>}
            {(!l || new Date(l.read_at) < noon) && <p className="mt-1 text-xs text-warn">Pas de relevé aujourd&apos;hui.</p>}
          </div>
        ); })}
        {(devices ?? []).length === 0 && <p className="text-sm text-muted">Aucune enceinte déclarée.</p>}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card title="Relevés des 14 derniers jours">
            <Table head={["Date", "Enceinte", "Température", "Mesure prise", "Par"]} empty="Aucun relevé.">
              {(reads ?? []).slice(0, 80).map((r) => (
                <tr key={r.id} data-releve={r.out_of_range ? "hors" : "ok"}>
                  <Td>{dateTimeFr(r.read_at)}</Td><Td>{(devices ?? []).find((d) => d.id === r.device_id)?.name ?? "—"}</Td>
                  <Td>{r.out_of_range ? <Badge tone="danger">{c(r.temp_c)}</Badge> : c(r.temp_c)}</Td><Td>{r.action_taken ?? "—"}</Td><Td>{(r.by as { full_name: string } | null)?.full_name ?? "—"}</Td>
                </tr>
              ))}
            </Table>
          </Card>
        </div>
        {lab && (
          <div className="flex flex-col gap-6">
            {(devices ?? []).length > 0 && (
              <Card title="Nouveau relevé">
                <form action={addStorageReading} className="flex flex-col gap-2" data-releve-froid>
                  <Field label="Enceinte"><Select name="device_id">{(devices ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
                  <Field label="Température lue (°C) *"><Input name="temp_c" inputMode="decimal" required /></Field>
                  <Field label="Mesure prise (obligatoire si hors plage)"><Input name="action_taken" placeholder="Poches transférées dans le réfrigérateur n° 2" /></Field>
                  <Submit>Enregistrer</Submit>
                </form>
              </Card>
            )}
            <Card title="Ajouter une enceinte">
              <form action={addStorageDevice} className="flex flex-col gap-2" data-enceinte-form>
                <Field label="Nom *"><Input name="name" required /></Field>
                <Field label="Type"><Select name="kind">{Object.entries(STORAGE_KIND).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></Field>
                <div className="grid grid-cols-2 gap-2"><Field label="Minimum (°C)"><Input name="min_c" inputMode="decimal" required /></Field><Field label="Maximum (°C)"><Input name="max_c" inputMode="decimal" required /></Field></div>
                <Field label="Emplacement"><Input name="location" /></Field>
                <Submit variant="secondary">Ajouter</Submit>
              </form>
              <ul className="mt-2 text-xs text-muted">{Object.values(STORAGE_KIND).slice(0, 3).map((k) => <li key={k.label}>{k.label.split(" (")[0]} : {k.hint.replace("Usuel : ", "")}</li>)}</ul>
              <p className="mt-1 text-xs text-muted">Plages usuelles à vérifier selon les consignes du fournisseur et du centre national de transfusion.</p>
            </Card>
          </div>
        )}
      </div>
    </>
  );
}
