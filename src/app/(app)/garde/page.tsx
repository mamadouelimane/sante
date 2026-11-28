import { Badge, Card, Notice, PageHeader } from "@/components/ui";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { hhmm } from "@/lib/roster";

export const metadata = { title: "Qui est de garde ?" };
export const dynamic = "force-dynamic";
type R = { id: string; starts_at: string; ends_at: string; department: string | null; code: string; label: string; on_call: boolean; color: string;
  first_name: string; last_name: string; job_title: string; phone: string | null };

export default async function Page() {
  await getStaff();
  const supabase = await createClient();
  const now = new Date().toISOString(), soon = new Date(Date.now() + 12 * 3600e3).toISOString();
  const { data } = await supabase.rpc("on_duty", { p_from: now, p_to: soon });
  const rows = (data ?? []) as R[];
  const cur = rows.filter((r) => r.starts_at <= now), next = rows.filter((r) => r.starts_at > now);
  const group = (rows: R[]) => {
    const m = new Map<string, R[]>();
    for (const r of rows) { const k = r.department ?? "Sans service"; m.set(k, [...(m.get(k) ?? []), r]); }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  };
  const line = (r: R) => (
    <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-2 last:border-0" data-garde>
      <span><b>{r.last_name.toUpperCase()} {r.first_name}</b> <span className="text-muted">· {r.job_title}</span></span>
      <span className="flex items-center gap-2">
        <span className="tint-chip rounded px-1 text-xs" style={{ background: r.color }}>{r.label}{r.on_call ? " (astreinte)" : ""} · {hhmm(r.starts_at)}–{hhmm(r.ends_at)}</span>
        {r.phone && <a className="text-primary" href={`tel:${r.phone.replace(/\s/g, "")}`}>{r.phone}</a>}
      </span>
    </li>
  );
  return (
    <>
      <PageHeader title="Qui est de garde ?" subtitle="Agents en poste en ce moment et prises de poste des 12 prochaines heures, d'après le planning." />
      {cur.length === 0 && <Notice tone="warn">Aucun agent planifié en ce moment. Le planning se remplit dans Ressources humaines, Planning et gardes.</Notice>}
      <div className="grid gap-4 lg:grid-cols-2" data-en-poste>
        {group(cur).map(([dept, rows]) => (
          <Card key={dept} title={dept}><ul>{rows.map(line)}</ul></Card>
        ))}
      </div>
      {next.length > 0 && (
        <div className="mt-6">
          <h2 className="mb-2 font-semibold">Prochaines prises de poste <Badge>12 h</Badge></h2>
          <div className="grid gap-4 lg:grid-cols-2" data-a-venir>{group(next).map(([dept, rows]) => <Card key={dept} title={dept}><ul>{rows.map(line)}</ul></Card>)}</div>
        </div>
      )}
    </>
  );
}
