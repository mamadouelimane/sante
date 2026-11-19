import Link from "next/link";
import { Badge, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr, todayISO } from "@/lib/format";
import { makePreparation, preparationAction } from "../externe-actions";

export const metadata = { title: "Préparations magistrales" };
const ST: Record<string, { l: string; t: "info" | "ok" | "neutral" | "warn" }> = { preparee: { l: "À vérifier", t: "warn" }, verifiee: { l: "Vérifiée", t: "info" }, delivree: { l: "Délivrée", t: "ok" }, detruite: { l: "Détruite", t: "neutral" } };
const OK: Record<string, string> = { preparee: "Préparation enregistrée : composants sortis du stock. Elle doit être vérifiée par un autre pharmacien.", verifier: "Préparation vérifiée.", delivrer: "Préparation délivrée.", detruire: "Préparation détruite." };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "pharmacie", "medecin", "infirmier"]);
  const sp = await searchParams;
  const supabase = await createClient();
  const write = can(staff, ["admin", "pharmacie"]);
  const [{ data: list }, { data: drugs }] = await Promise.all([
    supabase.from("preparations").select("*, patient:patients(first_name, last_name, file_number), preparer:profiles!preparations_prepared_by_fkey(full_name), verifier:profiles!preparations_verified_by_fkey(full_name)").order("prepared_at", { ascending: false }).limit(100),
    write ? supabase.from("drugs").select("id, dci, strength, form").eq("active", true).order("dci") : Promise.resolve({ data: [] }),
  ]);
  const today = todayISO();
  return (
    <>
      <PageHeader title="Préparations magistrales" subtitle="Formule, composants sortis du stock, numéro de lot, double vérification avant délivrance"
        actions={<Link className="text-sm text-primary underline" href="/pharmacie">Retour à la pharmacie</Link>} />
      {sp.erreur && <div className="mb-4"><Notice tone="danger">{sp.erreur}</Notice></div>}
      {sp.ok && OK[sp.ok] && <div className="mb-4"><Notice tone="ok">{OK[sp.ok]}</Notice></div>}
      {write && (
        <Card title="Nouvelle préparation" className="mb-6">
          <form action={makePreparation} className="grid gap-3 sm:grid-cols-2">
            <Field label="Nom de la préparation"><Input name="name" required placeholder="Sirop de paracétamol 2,4 % pédiatrique" /></Field>
            <Field label="Patient (n° de dossier, facultatif)"><Input name="patient_id" placeholder="identifiant du dossier" /></Field>
            <Field label="Formule et mode opératoire" className="sm:col-span-2"><textarea name="formula" required rows={3} className="rounded-lg border border-line px-3 py-2 text-sm" /></Field>
            {[0, 1, 2].map((i) => (
              <div key={i} className="grid grid-cols-[1fr_6rem] gap-2 sm:col-span-2">
                <Select name="drug_id" aria-label={`Composant ${i + 1}`} defaultValue=""><option value="">{i === 0 ? "Composant pris en stock…" : "—"}</option>{(drugs ?? []).map((d) => <option key={d.id} value={d.id}>{d.dci} {d.strength ?? ""} {d.form}</option>)}</Select>
                <Input name="qty" type="number" min={0} defaultValue={0} aria-label={`Quantité ${i + 1}`} />
              </div>
            ))}
            <Field label="Quantité préparée"><Input name="quantity" type="number" step="any" min={0.01} defaultValue={1} /></Field>
            <Field label="Unité"><Input name="unit" defaultValue="flacon" /></Field>
            <Field label="Conservation (jours)"><Input name="days" type="number" min={1} max={365} defaultValue={30} /></Field>
            <div className="self-end"><Submit>Enregistrer la préparation</Submit></div>
          </form>
        </Card>
      )}
      <Table head={["Lot", "Préparation", "Patient", "Préparée par", "Vérifiée par", "Péremption", "Statut", ""]} empty="Aucune préparation.">
        {(list ?? []).map((p) => (
          <tr key={p.id} data-preparation={p.lot_number}>
            <Td className="font-mono text-xs">{p.lot_number}</Td>
            <Td><b>{p.name}</b><div className="text-xs text-muted">{(p.components as { label: string; qty: number }[]).map((c) => `${c.label} × ${c.qty}`).join(", ")}</div></Td>
            <Td className="text-sm">{p.patient ? `${p.patient.first_name} ${p.patient.last_name}` : "—"}</Td>
            <Td className="text-xs">{p.preparer?.full_name}<br />{dateTimeFr(p.prepared_at)}</Td>
            <Td className="text-xs">{p.verifier?.full_name ?? "—"}</Td>
            <Td className={p.expiry < today ? "text-danger" : ""}>{dateFr(p.expiry)}</Td>
            <Td><Badge tone={ST[p.status].t}>{ST[p.status].l}</Badge></Td>
            <Td>{write && <form className="flex gap-1">
              {p.status === "preparee" && <Submit variant="secondary" className="px-2 py-1 text-xs" formAction={preparationAction.bind(null, p.id, "verifier")}>Vérifier</Submit>}
              {p.status === "verifiee" && <Submit variant="secondary" className="px-2 py-1 text-xs" formAction={preparationAction.bind(null, p.id, "delivrer")}>Délivrer</Submit>}
              {["preparee", "verifiee"].includes(p.status) && <Submit variant="ghost" className="px-2 py-1 text-xs" formAction={preparationAction.bind(null, p.id, "detruire")}>Détruire</Submit>}
            </form>}</Td>
          </tr>
        ))}
      </Table>
    </>
  );
}
