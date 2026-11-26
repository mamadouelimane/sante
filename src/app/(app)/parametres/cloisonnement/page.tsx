import Link from "next/link";
import { Badge, Button, Card, Notice, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, dateTimeFr } from "@/lib/format";
import { ROLE_LABEL } from "@/lib/labels";
import { UI_STYLES, WORKSPACES, workspacesFor } from "@/lib/workspaces";
import type { Role } from "@/lib/types";
import { saveClinicStyle, saveScopeMode, saveWorkspaces } from "./actions";

export const metadata = { title: "Cloisonnement et espaces" };
type R = { user_id: string; full_name: string; role: string; department: string | null; wards: number; out_of_scope: number; patients: number; last_at: string | null };
const MODES = { aucun: "Aucun : tout soignant voit tous les patients", avertir: "Avertir : les accès hors périmètre sont signalés, sans blocage", bloquer: "Bloquer : médecins et infirmiers ne voient que les patients de leur service (bris de glace pour le reste)" } as const;
const OK: Record<string, string> = { mode: "Mode de cloisonnement enregistré.", style: "Style d'interface par défaut enregistré.", espaces: "Espaces de travail enregistrés." };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin", "direction", "qualite"]);
  const sp = await searchParams;
  const admin = staff.role === "admin";
  const supabase = await createClient();
  const [{ data: rep }, { data: users }] = await Promise.all([
    supabase.rpc("scope_report", { p_days: 14 }),
    supabase.from("profiles").select("id, full_name, role, workspaces").eq("active", true).order("role").order("full_name"),
  ]);
  const report = (rep ?? []) as R[];
  const unassigned = report.filter((r) => !r.wards && !r.department);
  const mode = staff.clinic.scope_mode ?? "avertir";
  const days = Math.floor((Date.now() - new Date(staff.clinic.scope_since ?? Date.now()).getTime()) / 864e5);
  return (
    <div className="flex flex-col gap-6">
      {sp.ok && <Notice tone="ok">{OK[sp.ok] ?? "Enregistré."}</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Card title="Cloisonnement par service">
        <p className="mb-3 text-sm">Mode actuel : <Badge tone={mode === "bloquer" ? "ok" : mode === "avertir" ? "info" : "warn"}>{mode}</Badge> depuis le {dateFr(staff.clinic.scope_since ?? new Date().toISOString())} ({days} jour(s)).</p>
        {mode === "avertir" && days >= 14 && unassigned.length === 0 && <Notice tone="info">Deux semaines d’observation écoulées et tous les soignants sont rattachés : vous pouvez passer en mode « bloquer ».</Notice>}
        {unassigned.length > 0 && <Notice tone="warn">{unassigned.length} soignant(s) sans service ni unité : en mode « bloquer », ils ne verraient que les urgences et leurs propres patients. Rattachez-les dans <Link className="underline" href="/parametres/personnel">Personnel</Link>.</Notice>}
        {admin && (
          <form action={saveScopeMode} className="mt-3 flex flex-col gap-2" data-scope-form>
            {Object.entries(MODES).map(([k, l]) => <label key={k} className="flex items-start gap-2 text-sm"><input type="radio" name="mode" value={k} defaultChecked={mode === k} className="mt-1" /> {l}</label>)}
            <div><Button>Enregistrer le mode</Button></div>
          </form>)}
        <p className="mt-3 text-xs text-muted">Le contrôle est appliqué par la base de données sur la fiche patient et tout ce qui en dépend. Administration et direction ne sont pas cloisonnées ; leurs consultations restent journalisées.</p>
      </Card>
      <Card title="Accès hors périmètre — 14 derniers jours">
        <Table head={["Soignant", "Rôle", "Service", "Unités", "Accès hors périmètre", "Patients", "Dernier"]} empty="Aucun soignant.">
          {report.map((r) => (
            <tr key={r.user_id} data-scope-user={r.full_name}>
              <Td className="font-semibold">{r.full_name}</Td><Td className="text-sm">{ROLE_LABEL[r.role as Role]}</Td><Td>{r.department ?? <span className="text-warn">non rattaché</span>}</Td><Td>{r.wards}</Td>
              <Td className={Number(r.out_of_scope) ? "font-semibold text-danger" : ""} data-out={r.out_of_scope}>{r.out_of_scope}</Td><Td>{r.patients}</Td><Td className="text-sm">{r.last_at ? dateTimeFr(r.last_at) : "—"}</Td>
            </tr>))}
        </Table>
      </Card>
      {admin && (
        <Card title="Style d’interface par défaut">
          <form action={saveClinicStyle} className="flex flex-col gap-2" data-clinic-style>
            {Object.entries(UI_STYLES).map(([k, l]) => <label key={k} className="flex items-center gap-2 text-sm"><input type="radio" name="style" value={k} defaultChecked={(staff.clinic.ui_style ?? "gravity") === k} /> {l}</label>)}
            <div><Button variant="secondary">Enregistrer</Button></div>
          </form>
          <p className="mt-2 text-xs text-muted">Chaque agent peut essayer un autre style sur son poste (menu « Interface ») ; ce choix ne change que la présentation, jamais les droits.</p>
        </Card>)}
      {admin && (
        <Card title="Espaces de travail des agents">
          <form action={saveWorkspaces} data-ws-form>
            <Table head={["Agent", "Rôle", "Espaces (vide = espaces par défaut du rôle)"]}>
              {(users ?? []).map((u) => {
                const def = workspacesFor(u.role as Role, []).map((w) => w.key);
                return (
                  <tr key={u.id} data-ws-user={u.full_name}><Td className="font-semibold">{u.full_name}<input type="hidden" name="user" value={u.id} /></Td><Td className="text-sm">{ROLE_LABEL[u.role as Role]}</Td>
                    <Td><div className="flex flex-wrap gap-1.5">{WORKSPACES.filter((w) => w.roles.includes(u.role as Role)).map((w) => (
                      <label key={w.key} className={`flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs ${def.includes(w.key) && !(u.workspaces ?? []).length ? "border-primary/40" : "border-line"}`}>
                        <input type="checkbox" name={`ws_${u.id}`} value={w.key} defaultChecked={(u.workspaces ?? []).includes(w.key)} /> {w.short}</label>))}</div></Td></tr>);
              })}
            </Table>
            <div className="mt-3"><Button>Enregistrer les espaces</Button></div>
          </form>
        </Card>)}
    </div>
  );
}
