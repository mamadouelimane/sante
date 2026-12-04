import { Badge, Button, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa, todayISO } from "@/lib/format";
import { ACCOUNTING } from "@/lib/types";
import { loadJournals } from "@/lib/accounting";
import { AccountingNav } from "../nav";
import { createTemplate, generateRecurring, toggleTemplate, applyTemplate } from "../modeles-actions";

export const metadata = { title: "Modèles et abonnements" };
const FREQ: Record<string, string> = { aucune: "Modèle simple", mensuelle: "Chaque mois", trimestrielle: "Chaque trimestre", semestrielle: "Chaque semestre", annuelle: "Chaque année" };
type T = { id: string; name: string; journal: string; label: string; frequency: string; next_date: string | null; end_date: string | null; active: boolean; entry_template_lines: { account: string; debit: number; credit: number }[] };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireRole(ACCOUNTING);
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data }, journals, { data: accs }, { data: deps }, { data: tiers }] = await Promise.all([
    supabase.from("entry_templates").select("id, name, journal, label, frequency, next_date, end_date, active, entry_template_lines(account, debit, credit)").order("active", { ascending: false }).order("name"),
    loadJournals(supabase),
    supabase.from("accounts").select("number, label").eq("active", true).order("number"),
    supabase.from("departments").select("id, code, name").order("sort").order("name"),
    supabase.from("third_parties").select("code, name").eq("active", true).neq("kind", "patient").order("name").limit(2000),
  ]);
  const ts = (data ?? []) as unknown as T[];
  const today = todayISO();
  const due = ts.filter((t) => t.active && t.frequency !== "aucune" && t.next_date && t.next_date <= today).length;
  return (
    <>
      <PageHeader title="Modèles et abonnements" subtitle="Écritures types réutilisables et écritures répétitives (loyer, maintenance, assurances, salaires) générées au brouillard à chaque échéance" />
      <AccountingNav current="/comptabilite/modeles" />
      {sp.ok && <Notice tone="ok">Modèle enregistré.</Notice>}
      {sp.generees && <Notice tone="ok">{sp.generees} écriture(s) d&apos;abonnement générée(s) au brouillard : vérifiez-les puis validez-les dans la saisie par journal.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <form action={generateRecurring} className="mb-4 flex flex-wrap items-end gap-3" data-form-generer>
        <Field label="Générer les abonnements échus jusqu'au"><Input type="date" name="until" defaultValue={today} /></Field>
        <Button variant={due ? "primary" : "secondary"}>Générer{due ? ` (${due} échu${due > 1 ? "s" : ""})` : ""}</Button>
      </form>
      <Table head={["Modèle", "Journal", "Montant", "Périodicité", "Prochaine échéance", "", ""]} empty="Aucun modèle pour l'instant.">
        {ts.map((t) => (
          <tr key={t.id} data-modele={t.name}>
            <Td><div className="font-semibold">{t.name}</div><div className="text-xs text-muted">{t.label} · {t.entry_template_lines.map((l) => l.account).join(", ")}</div></Td>
            <Td>{t.journal}</Td><Td className="tabular-nums">{fcfa(t.entry_template_lines.reduce((s, l) => s + Number(l.debit), 0))}</Td>
            <Td>{FREQ[t.frequency]}{t.end_date ? ` jusqu'au ${dateFr(t.end_date)}` : ""}</Td>
            <Td>{t.active ? (t.next_date ? <Badge tone={t.next_date <= today ? "warn" : "info"}>{dateFr(t.next_date)}</Badge> : "—") : <Badge>Arrêté</Badge>}</Td>
            <Td><form action={applyTemplate.bind(null, t.id)} className="flex gap-1"><Input type="date" name="date" defaultValue={today} className="w-36" aria-label="Date de l'écriture" /><Button variant="secondary">Utiliser</Button></form></Td>
            <Td><form action={toggleTemplate.bind(null, t.id, !t.active)}><button className="text-sm text-primary underline">{t.active ? "Arrêter" : "Reprendre"}</button></form></Td>
          </tr>))}
      </Table>
      <Card title="Nouveau modèle" className="mt-6">
        <span id="nouveau" />
        <datalist id="accounts">{(accs ?? []).map((a) => <option key={a.number} value={`${a.number} ${a.label}`} />)}</datalist>
        <datalist id="tiers">{(tiers ?? []).map((t) => <option key={t.code} value={`${t.code} ${t.name}`} />)}</datalist>
        <form action={createTemplate} data-form-modele>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Nom du modèle"><Input name="name" required placeholder="Loyer du bâtiment B" /></Field>
            <Field label="Journal"><Select name="journal" defaultValue="OD">{journals.map((j) => <option key={j.code} value={j.code}>{j.code} — {j.label}</option>)}</Select></Field>
            <Field label="Libellé des écritures" hint="{periode} est remplacé par le mois (ex. 12/2026)"><Input name="label" required placeholder="Loyer {periode}" /></Field>
            <Field label="Périodicité"><Select name="frequency" defaultValue="mensuelle">{Object.entries(FREQ).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Première échéance"><Input type="date" name="next_date" /></Field>
            <Field label="Dernière échéance (facultatif)"><Input type="date" name="end_date" /></Field>
          </div>
          <div className="mt-3 hidden gap-2 text-xs font-semibold text-muted sm:grid sm:grid-cols-[2fr_2fr_2fr_2fr_1fr_1fr]"><span>Compte</span><span>Tiers</span><span>Libellé</span><span>Service</span><span>Débit</span><span>Crédit</span></div>
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="mt-2 grid gap-2 sm:grid-cols-[2fr_2fr_2fr_2fr_1fr_1fr]">
              <Input name={`account_${i}`} list="accounts" placeholder="Compte" aria-label={`Compte ligne ${i + 1}`} />
              <Input name={`tiers_${i}`} list="tiers" placeholder="Tiers" aria-label={`Tiers ligne ${i + 1}`} />
              <Input name={`line_label_${i}`} aria-label={`Libellé ligne ${i + 1}`} />
              <Select name={`department_${i}`} aria-label={`Service ligne ${i + 1}`} defaultValue=""><option value="">—</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.code ? `${d.code} — ` : ""}{d.name}</option>)}</Select>
              <Input name={`debit_${i}`} inputMode="numeric" placeholder="0" aria-label={`Débit ligne ${i + 1}`} />
              <Input name={`credit_${i}`} inputMode="numeric" placeholder="0" aria-label={`Crédit ligne ${i + 1}`} />
            </div>))}
          <Button className="mt-3">Enregistrer le modèle</Button>
        </form>
      </Card>
    </>
  );
}
