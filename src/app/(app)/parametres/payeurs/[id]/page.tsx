import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, Field, Input, Notice, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { ITEM_KIND, PAYER_KIND } from "@/lib/labels";
import { createPayerLink, revokePayerLink, runMonthlyBatches, savePayerProfile, savePayerRules } from "../../actions";
import { cookies } from "next/headers";
import { dateFr, dateTimeFr } from "@/lib/format";

export const metadata = { title: "Convention de l'organisme" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "comptable"]);
  const { id } = await params; const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: p }, { data: rules }] = await Promise.all([
    supabase.from("payers").select("*").eq("id", id).maybeSingle(),
    supabase.from("payer_rules").select("kind, covered, rate").eq("payer_id", id),
  ]);
  const { data: links } = await supabase.from("payer_portal_links").select("id, label, expires_at, revoked_at, last_used_at, created_at").eq("payer_id", id).order("created_at", { ascending: false });
  const fresh = sp.lien ? (await cookies()).get("payer_link")?.value : undefined;
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  if (!p) notFound();
  const rule = new Map((rules ?? []).map((r) => [r.kind, r]));
  return (
    <div className="flex flex-col gap-6">
      <p className="text-sm"><Link className="text-primary" href="/parametres/payeurs">← Organismes payeurs</Link></p>
      {sp.ok !== undefined && <Notice tone="ok">Convention enregistrée : {sp.ok} facture(s) en attente d&apos;envoi recalculée(s).</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {sp.fiche && <Notice tone="ok">Fiche enregistrée.</Notice>}
      {sp.revoque && <Notice tone="ok">Lien révoqué : il ne donne plus accès à l’espace employeur.</Notice>}
      {sp.bordereaux !== undefined && <Notice tone="ok">{sp.bordereaux} bordereau(x) mensuel(s) préparé(s).</Notice>}
      {fresh && <Notice tone="warn"><span data-portal-link>Lien de l’espace employeur (affiché une seule fois, à transmettre au responsable) : <b className="break-all font-mono">{site}/entreprise/{fresh}</b></span></Notice>}
      <Card title="Fiche de l’organisme">
        <form action={savePayerProfile.bind(null, id)} className="grid gap-3 sm:grid-cols-3" data-payer-profile>
          <Field label="Facturation"><Select name="billing_cycle" defaultValue={p.billing_cycle}><option value="fil_eau">Au fil de l’eau (bordereaux manuels)</option><option value="mensuel">Mensuelle (bordereau récapitulatif le 1er du mois)</option></Select></Field>
          <Field label="NINEA"><Input name="ninea" defaultValue={p.ninea ?? ""} /></Field>
          <Field label="Adresse"><Input name="address" defaultValue={p.address ?? ""} /></Field>
          <Field label="Contact (nom)"><Input name="contact_name" defaultValue={p.contact_name ?? ""} /></Field>
          <Field label="Téléphone"><Input name="contact_phone" defaultValue={p.contact_phone ?? ""} /></Field>
          <Field label="E-mail"><Input name="contact_email" type="email" defaultValue={p.contact_email ?? ""} /></Field>
          {staff.role === "admin" && <div className="sm:col-span-3"><Submit variant="secondary">Enregistrer la fiche</Submit></div>}
        </form>
        {p.billing_cycle === "mensuel" && <form action={runMonthlyBatches.bind(null, id)} className="mt-3"><Submit variant="ghost" className="px-2 py-1 text-sm">Préparer maintenant le bordereau du mois écoulé</Submit></form>}
      </Card>
      <Card title="Espace employeur">
        <p className="mb-3 text-sm text-muted">Un lien secret donne au responsable (RH, mutuelle d’entreprise) la consommation mensuelle de ses agents, les bordereaux et la liste des ayants droit — sans aucune information médicale. Le lien expire et peut être révoqué à tout moment.</p>
        <form action={createPayerLink.bind(null, id)} className="mb-4 flex flex-wrap items-end gap-3" data-new-link>
          <Field label="Destinataire"><Input name="label" required placeholder="DRH — Mme Ndiaye" /></Field>
          <Field label="Valable (jours)"><Input name="days" type="number" min={1} max={366} defaultValue={90} className="w-28" /></Field>
          <Submit variant="secondary">Créer un lien</Submit>
        </form>
        <Table head={["Destinataire", "Créé le", "Expire le", "Dernier accès", ""]} empty="Aucun lien.">
          {(links ?? []).map((l) => (
            <tr key={l.id} data-link={l.revoked_at ? "revoque" : new Date(l.expires_at) < new Date() ? "expire" : "actif"}>
              <Td>{l.label}</Td><Td>{dateFr(l.created_at)}</Td><Td>{dateFr(l.expires_at)}</Td><Td>{l.last_used_at ? dateTimeFr(l.last_used_at) : "—"}</Td>
              <Td>{l.revoked_at ? <span className="text-xs text-muted">révoqué</span> : <form action={revokePayerLink.bind(null, id, l.id)}><Submit variant="ghost" className="px-2 py-0.5 text-xs">Révoquer</Submit></form>}</Td>
            </tr>))}
        </Table>
      </Card>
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
              const mode = !r ? (k === "supplement" ? "exclu" : "general") : !r.covered ? "exclu" : r.rate === null ? "general" : "taux";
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
