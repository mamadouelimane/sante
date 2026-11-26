import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, Input, Notice, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ITEM_KIND, PAYER_KIND } from "@/lib/labels";
import { savePayerRules } from "../../actions";

export const metadata = { title: "Convention de l'organisme" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  await requireRole(["admin"]);
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: p }, { data: rules }] = await Promise.all([
    supabase.from("payers").select("*").eq("id", id).maybeSingle(),
    supabase.from("payer_rules").select("kind, covered, rate").eq("payer_id", id),
  ]);
  if (!p) notFound();
  const rule = new Map((rules ?? []).map((r) => [r.kind, r]));
  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm"><Link className="text-primary" href="/parametres/payeurs">← Organismes payeurs</Link></p>
      {sp.ok !== undefined && <Notice tone="ok">Convention enregistrée : {sp.ok} facture(s) en attente d&apos;envoi recalculée(s).</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Card title={`Convention : ${p.name}`}>
        <p className="mb-4 text-sm text-muted">
          {PAYER_KIND[p.kind]} · taux général {p.rate} %{p.annual_ceiling ? ` · plafond annuel ${p.annual_ceiling.toLocaleString("fr-FR")} F CFA par bénéficiaire` : " · sans plafond annuel"}
          {p.voucher_required ? " · bon de prise en charge exigé" : ""}. Pour chaque type de prestation, appliquez le taux général, un taux propre, ou excluez-la
          de la prise en charge (elle reste alors entièrement à la charge du patient). Les gratuités de l&apos;État ne sont pas concernées.
        </p>
        <form action={savePayerRules.bind(null, id)} data-convention-form>
          <Table head={["Prestation", "Prise en charge", "Taux propre (%)"]}>
            {Object.entries(ITEM_KIND).map(([k, label]) => {
              const r = rule.get(k);
              const mode = !r ? "general" : !r.covered ? "exclu" : r.rate === null ? "general" : "taux";
              return (
                <tr key={k}>
                  <Td>{label}</Td>
                  <Td><Select name={`mode_${k}`} defaultValue={mode}><option value="general">Taux général ({p.rate} %)</option><option value="taux">Taux propre</option><option value="exclu">Exclue de la convention</option></Select></Td>
                  <Td><Input name={`rate_${k}`} type="number" min={0} max={100} defaultValue={r?.rate ?? ""} className="w-28" /></Td>
                </tr>
              );
            })}
          </Table>
          <div className="mt-4"><Submit>Enregistrer la convention</Submit></div>
        </form>
      </Card>
    </div>
  );
}
