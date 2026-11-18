import { Badge, Card, Field, Input, Notice, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { LEVEL } from "@/lib/referrals";
import { saveFacility } from "../../references/actions";

export const metadata = { title: "Établissements partenaires" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: list }, { data: found }] = await Promise.all([
    supabase.from("partner_facilities").select("*").order("name"),
    sp.q ? supabase.rpc("platform_facilities", { p_query: sp.q }) : Promise.resolve({ data: [] as { id: string; name: string; address: string | null }[] }),
  ]);
  const levelSelect = (v?: string) => <Select name="level" defaultValue={v ?? "hopital_regional"}>{Object.entries(LEVEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>;

  return (
    <div className="flex flex-col gap-6">
      {sp.ok && <Notice tone="ok">Annuaire mis à jour.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Établissements partenaires" className="lg:col-span-2">
          <p className="mb-3 text-sm text-muted">Établissements vers lesquels vous référez des patients, ou qui vous en adressent. Un établissement « relié à la plateforme » reçoit directement la référence et vous renvoie la contre-référence.</p>
          <Table head={["Établissement", "Niveau", "Localisation", "Contact", ""]} empty="Annuaire vide.">
            {(list ?? []).map((f) => (
              <tr key={f.id} className={f.active ? "" : "opacity-50"} data-facility={f.name}>
                <Td className="font-medium">{f.name}{f.linked_clinic_id && <div><Badge tone="ok">Relié à la plateforme</Badge></div>}</Td>
                <Td>{LEVEL[f.level]}</Td>
                <Td>{[f.district, f.region].filter(Boolean).join(", ") || "—"}</Td>
                <Td>{f.phone ?? "—"}<div className="text-xs text-muted">{f.email}</div></Td>
                <Td>
                  <details>
                    <summary className="cursor-pointer text-sm text-primary">Modifier</summary>
                    <form action={saveFacility} className="mt-2 flex flex-col gap-2">
                      <input type="hidden" name="id" value={f.id} /><input type="hidden" name="linked_clinic_id" value={f.linked_clinic_id ?? ""} />
                      <Input name="name" defaultValue={f.name} required />{levelSelect(f.level)}
                      <Input name="district" defaultValue={f.district ?? ""} placeholder="District" /><Input name="region" defaultValue={f.region ?? ""} placeholder="Région" />
                      <Input name="phone" defaultValue={f.phone ?? ""} placeholder="Téléphone" /><Input name="email" defaultValue={f.email ?? ""} placeholder="Courriel" />
                      <Select name="active" defaultValue={f.active ? "1" : "0"}><option value="1">Actif</option><option value="0">Inactif</option></Select>
                      <Submit className="py-1">OK</Submit>
                    </form>
                  </details>
                </Td>
              </tr>
            ))}
          </Table>
        </Card>
        <Card title="Ajouter un établissement" className="h-fit">
          <form className="mb-4 flex gap-2">
            <Input name="q" defaultValue={sp.q ?? ""} placeholder="Chercher sur la plateforme…" />
            <button className="rounded-lg border border-line bg-white px-3 py-2 text-sm font-semibold">Chercher</button>
          </form>
          {sp.q && (found ?? []).length === 0 && <p className="mb-3 text-sm text-muted">Aucun établissement de la plateforme ne correspond : ajoutez-le simplement à l&apos;annuaire.</p>}
          <form action={saveFacility} className="flex flex-col gap-3">
            {(found ?? []).length > 0 && (
              <Field label="Relier à un établissement de la plateforme"><Select name="linked_clinic_id" defaultValue={(found ?? [])[0]?.id}>
                <option value="">Ne pas relier</option>
                {((found ?? []) as { id: string; name: string; address: string | null }[]).map((c) => <option key={c.id} value={c.id}>{c.name}{c.address ? ` — ${c.address}` : ""}</option>)}
              </Select></Field>
            )}
            <Field label="Nom"><Input name="name" required defaultValue={(found ?? [])[0]?.name ?? ""} placeholder="Hôpital régional de Ziguinchor" /></Field>
            <Field label="Niveau">{levelSelect()}</Field>
            <Field label="District"><Input name="district" /></Field>
            <Field label="Région"><Input name="region" /></Field>
            <Field label="Téléphone"><Input name="phone" /></Field>
            <Field label="Courriel"><Input name="email" type="email" /></Field>
            <Submit>Ajouter</Submit>
          </form>
        </Card>
      </div>
    </div>
  );
}
