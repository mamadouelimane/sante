import { Card, Field, Input, Notice, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { fcfa } from "@/lib/format";
import { deleteTariffPrice, saveFreeCareScheme, saveTariffCategory, saveTariffPrice } from "../actions";

export const metadata = { title: "Tarifs et gratuités" };

const RULE: Record<string, string> = { age_min: "Automatique : âge minimum", age_max: "Automatique : âge maximum", manuel: "À la caisse, sur justificatif" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: cats }, { data: prices }, { data: schemes }, { data: payers }, { data: doctors }, { data: services }, { data: packages }, { data: tests }, { data: imaging }] = await Promise.all([
    supabase.from("tariff_categories").select("*").order("coefficient", { ascending: false }),
    supabase.from("tariff_prices").select("id, category_id, kind, label, price").order("label"),
    supabase.from("free_care_schemes").select("*").order("name"),
    supabase.from("payers").select("id, name").eq("active", true).order("name"),
    supabase.from("profiles").select("id, full_name, consultation_fee").eq("role", "medecin").eq("active", true).order("full_name"),
    supabase.from("services").select("id, name, price").eq("active", true).order("name"),
    supabase.from("packages").select("id, name, price").eq("active", true).order("name"),
    supabase.from("lab_tests").select("id, name, price").eq("active", true).order("name"),
    supabase.from("imaging_exams").select("id, name, price").eq("active", true).order("name"),
  ]);
  const catalog = [
    ...(doctors ?? []).map((d) => ({ v: `consultation:${d.id}`, label: `Consultation — ${d.full_name}`, price: d.consultation_fee })),
    ...(services ?? []).map((x) => ({ v: `service:${x.id}`, label: x.name, price: x.price })),
    ...(packages ?? []).map((x) => ({ v: `forfait:${x.id}`, label: `Forfait — ${x.name}`, price: x.price })),
    ...(tests ?? []).map((x) => ({ v: `examen:${x.id}`, label: `Laboratoire — ${x.name}`, price: x.price })),
    ...(imaging ?? []).map((x) => ({ v: `examen:${x.id}`, label: `Imagerie — ${x.name}`, price: x.price })),
  ];
  const catName = new Map((cats ?? []).map((c) => [c.id, c.name]));

  return (
    <div className="flex flex-col gap-6">
      {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Catégories de patients" className="lg:col-span-2">
          <p className="mb-3 text-sm text-muted">Chaque facture applique la catégorie du patient : prix de base du catalogue × coefficient, sauf prix particulier ci-dessous. Les lignes saisies à la main (« autre ») ne sont pas ajustées.</p>
          <Table head={["Catégorie", "Coefficient", "Par défaut", ""]} empty="Aucune catégorie.">
            {(cats ?? []).map((c) => (
              <tr key={c.id} className={c.active ? "" : "opacity-50"}>
                <Td className="font-medium">{c.name}</Td>
                <Td className="tabular-nums">{c.coefficient} %</Td>
                <Td>{c.is_default ? "Oui" : ""}</Td>
                <Td>
                  <details>
                    <summary className="cursor-pointer text-sm text-primary">Modifier</summary>
                    <form action={saveTariffCategory} className="mt-2 flex flex-col gap-2">
                      <input type="hidden" name="id" value={c.id} />
                      <Input name="name" defaultValue={c.name} required />
                      <Input name="coefficient" type="number" min={0} max={500} defaultValue={c.coefficient} />
                      <Select name="is_default" defaultValue={c.is_default ? "1" : "0"}><option value="0">Catégorie ordinaire</option><option value="1">Catégorie par défaut</option></Select>
                      <Select name="active" defaultValue={c.active ? "1" : "0"}><option value="1">Active</option><option value="0">Inactive</option></Select>
                      <Submit className="py-1">OK</Submit>
                    </form>
                  </details>
                </Td>
              </tr>
            ))}
          </Table>
        </Card>
        <Card title="Nouvelle catégorie" className="h-fit">
          <form action={saveTariffCategory} className="flex flex-col gap-3">
            <Field label="Nom"><Input name="name" required placeholder="Convention entreprise" /></Field>
            <Field label="Coefficient (% du prix de base)" hint="100 = prix normal, 50 = demi-tarif, 0 = gratuit."><Input name="coefficient" type="number" min={0} max={500} defaultValue={100} /></Field>
            <Submit>Ajouter</Submit>
          </form>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Prix particuliers" className="lg:col-span-2">
          <Table head={["Catégorie", "Élément", "Prix", ""]} empty="Aucun prix particulier : le coefficient s'applique partout.">
            {(prices ?? []).map((x) => (
              <tr key={x.id}>
                <Td>{catName.get(x.category_id) ?? "—"}</Td>
                <Td>{x.label}</Td>
                <Td className="tabular-nums">{fcfa(x.price)}</Td>
                <Td><form action={deleteTariffPrice.bind(null, x.id)}><button className="text-sm text-danger">Retirer</button></form></Td>
              </tr>
            ))}
          </Table>
        </Card>
        <Card title="Ajouter un prix particulier" className="h-fit">
          <form action={saveTariffPrice} className="flex flex-col gap-3">
            <Field label="Catégorie"><Select name="category_id" required defaultValue="">
              <option value="" disabled>Choisir…</option>
              {(cats ?? []).filter((c) => c.active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select></Field>
            <Field label="Élément du catalogue"><Select name="item" required defaultValue="">
              <option value="" disabled>Choisir…</option>
              {catalog.map((c) => <option key={c.v} value={c.v}>{c.label} — {fcfa(c.price)}</option>)}
            </Select></Field>
            <Field label="Libellé" hint="Repris dans la liste ci-contre."><Input name="label" required placeholder="Consultation de médecine générale" /></Field>
            <Field label="Prix (FCFA)"><Input name="price" type="number" min={0} required /></Field>
            <Submit>Enregistrer</Submit>
          </form>
        </Card>
      </div>

      <Card title="Gratuités de l'État">
        <p className="mb-3 text-sm text-muted">Une gratuité fait payer 100 % de la facture par l&apos;organisme de l&apos;État associé ; la facture part ensuite dans ses bordereaux. La couverture propre du patient (IPM, mutuelle) reste prioritaire.</p>
        <Table head={["Dispositif", "Application", "Organisme payeur", "Justificatif demandé", ""]}>
          {(schemes ?? []).map((s) => (
            <tr key={s.id} className={s.active ? "" : "opacity-50"}>
              <Td className="font-medium">{s.name}</Td>
              <Td>{RULE[s.rule]}{s.rule !== "manuel" && ` (${s.rule === "age_min" ? `${s.age_limit} ans et plus` : `jusqu'à ${s.age_limit} ans révolus`})`}</Td>
              <Td>{(payers ?? []).find((p) => p.id === s.payer_id)?.name ?? <span className="text-danger">Aucun</span>}</Td>
              <Td>{s.proof_label}{s.requires_referral && <div className="text-xs text-muted">Référence exigée</div>}{s.use_convention && <div className="text-xs text-muted">Selon convention</div>}</Td>
              <Td>
                <details>
                  <summary className="cursor-pointer text-sm text-primary">Modifier</summary>
                  <form action={saveFreeCareScheme} className="mt-2 flex flex-col gap-2">
                    <input type="hidden" name="id" value={s.id} />
                    <Select name="payer_id" defaultValue={s.payer_id ?? ""}>{(payers ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
                    {s.rule !== "manuel" && <Input name="age_limit" type="number" min={0} max={120} defaultValue={s.age_limit ?? 0} />}
                    <Input name="proof_label" defaultValue={s.proof_label} />
                    <Select name="requires_referral" defaultValue={s.requires_referral ? "1" : "0"}><option value="0">Sans exigence de référence</option><option value="1">Référence exigée (parcours de soins, sauf urgences)</option></Select>
                    <Select name="use_convention" defaultValue={s.use_convention ? "1" : "0"}><option value="0">Gratuité totale</option><option value="1">Selon la convention de l&apos;organisme</option></Select>
                    <Select name="active" defaultValue={s.active ? "1" : "0"}><option value="1">Actif</option><option value="0">Inactif</option></Select>
                    <Submit className="py-1">OK</Submit>
                  </form>
                </details>
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
    </div>
  );
}
