import Link from "next/link";
import { Button, Card, Field, Input, Notice, PageHeader, Select, Table, Td } from "@/components/ui";
import { can, requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa } from "@/lib/format";
import { ACCOUNTING_VIEW } from "@/lib/types";
import { balanceSheet, incomeStatement, type Bal } from "@/lib/financial-statements";
import { AccountingNav } from "../nav";
import { yearParam } from "../etats/data";
import { createGroup, joinGroup, leaveGroup, setViewer } from "./actions";

export const metadata = { title: "Groupe d'établissements" };
type G = { id: string; name: string; join_code: string; members: { clinic_id: string; clinic: { name: string } | null }[]; viewers: { profile_id: string }[] };
type R = { scope: "bs" | "pl"; clinic_id: string; clinic: string; account: string; label: string | null; solde: number };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(ACCOUNTING_VIEW);
  const sp = await searchParams;
  const admin = can(staff, ["admin"]);
  const year = yearParam(sp.annee);
  const supabase = await createClient();
  const [{ data: gs }, { data: team }] = await Promise.all([
    supabase.from("clinic_groups").select("id, name, join_code, members:clinic_group_members(clinic_id, clinic:clinics(name)), viewers:clinic_group_viewers(profile_id)").order("name"),
    admin ? supabase.from("profiles").select("id, full_name, role").in("role", ["admin", "direction", "comptable"]).order("full_name") : Promise.resolve({ data: [] }),
  ]);
  const groups = (gs ?? []) as unknown as G[];
  const g = groups.find((x) => x.id === sp.groupe) ?? groups[0];
  const viewer = !!g?.viewers.some((v) => v.profile_id === staff.id);
  const today = new Date().toISOString().slice(0, 10);
  const end = `${year}-12-31` < today ? `${year}-12-31` : today;
  const { data: rows, error } = g && viewer ? await supabase.rpc("group_balance", { p_group: g.id, p_from: `${year}-01-01`, p_to: end }) : { data: null, error: null };
  const bal = (rows ?? []) as R[];
  const clinics = [...new Map(bal.map((r) => [r.clinic_id, r.clinic])).entries()];
  const toBal = (rs: R[]): Bal[] => Object.values(rs.reduce<Record<string, Bal>>((m, r) => {
    m[r.account] ??= { account: r.account, label: r.label ?? r.account, debit: 0, credit: 0, solde: 0 }; m[r.account].solde += Number(r.solde); return m;
  }, {}));
  const per = clinics.map(([id, name]) => {
    const b = toBal(bal.filter((r) => r.clinic_id === id && r.scope === "bs"));
    const is = incomeStatement(toBal(bal.filter((r) => r.clinic_id === id && r.scope === "pl"))), bs = balanceSheet(b);
    const cash = b.filter((x) => x.account.startsWith("5")).reduce((s, x) => s + x.solde, 0);
    const recv = bs.actif.find((l) => l.ref === "BH")?.net ?? 0;
    return { id, name, ca: is.XB, ebe: is.XD, res: is.XI, total: bs.totalActif, cash, recv };
  });
  const all = toBal(bal.filter((r) => r.scope === "bs"));
  const cis = incomeStatement(toBal(bal.filter((r) => r.scope === "pl"))), cbs = balanceSheet(all);
  return (
    <>
      <PageHeader title="Groupe d’établissements" subtitle="Comptes agrégés des établissements d’un même groupe — données comptables uniquement, aucune donnée patient" />
      <AccountingNav current="/comptabilite/consolidation" />
      {sp.code && <Notice tone="ok">Groupe créé. Code d’adhésion à transmettre aux administrateurs des autres établissements : <b className="font-mono" data-join-code>{sp.code}</b></Notice>}
      {sp.ok && <Notice tone="ok">{sp.ok === "rejoint" ? "Votre établissement a rejoint le groupe." : sp.ok === "quitte" ? "Votre établissement a quitté le groupe." : "Lecteurs mis à jour."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {groups.length > 1 && <div className="mb-4 flex gap-2 text-sm">{groups.map((x) => <Link key={x.id} href={`?groupe=${x.id}&annee=${year}`} className={x.id === g?.id ? "font-bold text-primary" : "text-muted"}>{x.name}</Link>)}</div>}
      {!g && <Notice tone="info">Votre établissement n’appartient à aucun groupe. Un administrateur peut en créer un ou en rejoindre un avec son code.</Notice>}
      {g && !viewer && <Notice tone="info">Vous n’êtes pas lecteur du groupe « {g.name} ». L’administrateur de votre établissement peut vous désigner.</Notice>}
      {g && viewer && (
        <>
          <div className="mb-4 flex items-center gap-3 text-sm"><span className="font-semibold">{g.name}</span><span className="text-muted">· exercice</span>
            {[0, 1, 2].map((i) => new Date().getUTCFullYear() - i).map((y) => <Link key={y} href={`?groupe=${g.id}&annee=${y}`} className={y === year ? "font-bold text-primary" : "text-muted"}>{y}</Link>)}</div>
          {error && <Notice tone="danger">{error.message}</Notice>}
          <Card title="Par établissement" className="mb-6">
            <Table head={["Établissement", "Chiffre d’affaires", "EBE", "Résultat net", "Créances clients", "Trésorerie", "Total bilan"]} empty="Aucune écriture validée sur l’exercice.">
              {per.map((c) => <tr key={c.id} data-group-clinic={c.name}><Td className="font-semibold">{c.name}</Td><Td className="tabular-nums">{fcfa(c.ca)}</Td><Td className="tabular-nums">{fcfa(c.ebe)}</Td><Td className={`tabular-nums font-semibold ${c.res < 0 ? "text-danger" : ""}`}>{fcfa(c.res)}</Td><Td className="tabular-nums">{fcfa(c.recv)}</Td><Td className="tabular-nums">{fcfa(c.cash)}</Td><Td className="tabular-nums">{fcfa(c.total)}</Td></tr>)}
              {per.length > 1 && <tr className="bg-bg font-bold" data-group-total><Td>Total du groupe</Td><Td className="tabular-nums" data-ca={cis.XB}>{fcfa(cis.XB)}</Td><Td className="tabular-nums">{fcfa(cis.XD)}</Td><Td className="tabular-nums" data-res={cis.XI}>{fcfa(cis.XI)}</Td><Td className="tabular-nums">{fcfa(cbs.actif.find((l) => l.ref === "BH")?.net ?? 0)}</Td><Td className="tabular-nums">{fcfa(all.filter((x) => x.account.startsWith("5")).reduce((s, x) => s + x.solde, 0))}</Td><Td className="tabular-nums">{fcfa(cbs.totalActif)}</Td></tr>}
            </Table>
            <p className="mt-2 text-xs text-muted">Agrégation des comptes (combinaison). Les opérations réciproques entre établissements du groupe (refacturations, prêts) ne sont pas éliminées automatiquement : à retraiter avant publication de comptes consolidés.</p>
          </Card>
          <div className="mb-6 grid gap-6 lg:grid-cols-2">
            <Card title="Compte de résultat agrégé">
              <table className="w-full text-sm"><tbody>{cis.lines.filter((l) => l.total).map((l) => <tr key={l.ref} className="border-t border-line"><td className="py-1.5 font-mono text-xs">{l.ref}</td><td>{l.label}</td><td className="text-right font-semibold tabular-nums">{fcfa(l.value)}</td></tr>)}</tbody></table>
            </Card>
            <Card title="Bilan agrégé">
              <table className="w-full text-sm"><tbody>
                {cbs.actif.map((l) => <tr key={l.ref} className="border-t border-line"><td className="py-1.5 font-mono text-xs">{l.ref}</td><td>{l.label}</td><td className="text-right tabular-nums">{fcfa(l.net)}</td></tr>)}
                <tr className="border-t-2 border-ink font-bold"><td /><td className="py-1.5">Total actif = total passif</td><td className="text-right tabular-nums">{fcfa(cbs.totalActif)}{cbs.balanced ? "" : ` / ${fcfa(cbs.totalPassif)}`}</td></tr>
              </tbody></table>
            </Card>
          </div>
        </>)}
      {admin && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card title="Créer un groupe"><form action={createGroup} className="flex flex-col gap-3" data-new-group><Field label="Nom du groupe"><Input name="name" required placeholder="Groupe Santé Plus" /></Field><Button variant="secondary">Créer</Button></form></Card>
          <Card title="Rejoindre un groupe"><form action={joinGroup} className="flex flex-col gap-3" data-join-group><Field label="Code d’adhésion" hint="transmis par l’administrateur du groupe"><Input name="code" required className="font-mono uppercase" /></Field><Button variant="secondary">Rejoindre</Button></form></Card>
          {g && (
            <Card title={`Membres et lecteurs — ${g.name}`}>
              <ul className="mb-3 text-sm" data-members>{g.members.map((m) => <li key={m.clinic_id}>{m.clinic?.name ?? "Établissement"}</li>)}</ul>
              <p className="mb-2 text-xs text-muted">Code d’adhésion : <span className="font-mono">{g.join_code}</span></p>
              <form action={setViewer.bind(null, g.id)} className="mb-3 flex flex-wrap items-end gap-2" data-viewer-form>
                <Field label="Lecteur de votre établissement"><Select name="profile_id">{(team ?? []).map((t) => <option key={t.id} value={t.id}>{t.full_name} ({t.role}){g.viewers.some((v) => v.profile_id === t.id) ? " ✓" : ""}</option>)}</Select></Field>
                <Select name="on" defaultValue="1"><option value="1">Désigner</option><option value="0">Retirer</option></Select>
                <Button variant="secondary">Appliquer</Button>
              </form>
              <form action={leaveGroup.bind(null, g.id)}><Button variant="ghost" className="text-danger">Quitter le groupe</Button></form>
            </Card>)}
        </div>)}
    </>
  );
}
