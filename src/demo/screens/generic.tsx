"use client";
import { useState, type ReactNode } from "react";
import { MONTHS } from "../data";
import { ModuleHead } from "../shell";
import { useDemo } from "../store";
import { Bars, Btn, Drawer, Field, HBars, Input, KV, Kpi, Lines, Panel, Select, Status, Table, Tabs, cx } from "../ui";

type Row = Record<string, string> & { id: string };
type SubTable = { id: string; label: string; cols: [string, string][]; rows: string[][]; status?: string; note?: string };
export type GenConfig = {
  kpis: [string, string, string?, ("ok" | "warn" | "danger" | "neutral")?][];
  chart?: { title: string; kind: "bars" | "lines" | "hbars"; values?: number[]; labels?: string[]; series?: { name: string; values: number[] }[]; items?: [string, number][]; unit?: string; ref?: { value: number; label: string } };
  table: { title: string; cols: [string, string][]; rows: string[][]; status?: string; flow?: string[]; search?: boolean; filter?: string };
  form?: { title: string; fields: [string, string, string[]?][]; toast: string; initialStatus?: string };
  side?: { title: string; items: string[]; tone?: "info" | "warn" | "ok" | "danger" };
  tabs?: SubTable[];
  extra?: ReactNode;
};
type Ev = { t: string; who: string; what: string };

function SubTableView({ t }: { t: SubTable }) {
  const rows = t.rows.map((r, i) => ({ id: String(i), ...Object.fromEntries(t.cols.map(([k], j) => [k, r[j] ?? ""])) }) as Row);
  return (
    <Panel title={t.label} sub={t.note} pad={false}>
      <Table rows={rows} pageSize={12} search={(r) => Object.values(r).join(" ")} cols={t.cols.map(([k, l]) => ({ key: k, label: l, render: k === t.status ? (r: Row) => <Status s={r[k]} /> : k === t.cols[0][0] ? (r: Row) => <b>{r[k]}</b> : undefined }))} />
    </Panel>
  );
}

export function Generic({ id, cfg }: { id: string; cfg: GenConfig }) {
  const { toast } = useDemo();
  const [rows, setRows] = useState<Row[]>(() => cfg.table.rows.map((r, i) => ({ id: String(i), ...Object.fromEntries(cfg.table.cols.map(([k], j) => [k, r[j] ?? ""])) }) as Row));
  const [sel, setSel] = useState<Row | null>(null);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<Record<string, string>>({});
  const [tab, setTab] = useState("main");
  const [chip, setChip] = useState("");
  const [hist, setHist] = useState<Record<string, Ev[]>>({});
  const [note, setNote] = useState("");
  const st = cfg.table.status;
  const flow = cfg.table.flow;
  const nextOf = (s: string) => (flow ? flow[flow.indexOf(s) + 1] : undefined);
  const cur = sel ? rows.find((r) => r.id === sel.id) : undefined;
  const filterKey = cfg.table.filter;
  const opts = filterKey ? Array.from(new Set(rows.map((r) => r[filterKey]))) : [];
  const counts = st ? Array.from(new Set(rows.map((r) => r[st]))).map((v) => [v, rows.filter((r) => r[st] === v).length] as const) : [];
  const shown = chip && st ? rows.filter((r) => r[st] === chip) : rows;
  const log = (rid: string, what: string) => setHist((h) => ({ ...h, [rid]: [{ t: "à l'instant", who: "Mme Aïssatou SOW", what }, ...(h[rid] ?? [])] }));
  const advance = (r: Row) => { if (!st) return; const n = nextOf(r[st]); if (!n) return; setRows((rs) => rs.map((x) => (x.id === r.id ? { ...x, [st]: n } : x))); log(r.id, `Statut : ${r[st]} → ${n}`); toast(`Statut mis à jour : ${n}`); };
  const baseHist = (r: Row): Ev[] => [{ t: "il y a 2 j", who: "Création", what: `Enregistrement de « ${r[cfg.table.cols[0][0]]} »` }, ...(st ? [{ t: "il y a 1 j", who: "Responsable du service", what: `Statut : ${r[st]}` }] : [])];
  const main = (
    <>
      {counts.length > 1 && <div className="mb-4 flex flex-wrap gap-2">
        <button onClick={() => setChip("")} className={cx("rounded-full border px-3 py-1 text-xs font-semibold", !chip ? "border-primary bg-primary text-white" : "border-line bg-surface")}>Tous · {rows.length}</button>
        {counts.map(([v, n]) => <button key={v} onClick={() => setChip(chip === v ? "" : v)} className={cx("rounded-full border px-3 py-1 text-xs font-semibold", chip === v ? "border-primary bg-primary text-white" : "border-line bg-surface")}>{v} · {n}</button>)}
      </div>}
      <div className={cfg.side || cfg.chart ? "grid gap-6 xl:grid-cols-[1fr_380px]" : ""}>
        <Panel title={cfg.table.title} pad={false} actions={<Btn sm v="ghost" onClick={() => toast("Export Excel généré")}>⇩ Exporter</Btn>}>
          <Table rows={shown} onRow={setSel} pageSize={10}
            search={cfg.table.search === false ? undefined : (r) => Object.values(r).join(" ")}
            filters={filterKey ? [{ label: cfg.table.cols.find(([k]) => k === filterKey)?.[1] ?? "", options: opts, get: (r) => r[filterKey] }] : undefined}
            cols={[...cfg.table.cols.map(([k, l]) => ({ key: k, label: l, render: k === st ? (r: Row) => <Status s={r[k]} /> : k === cfg.table.cols[0][0] ? (r: Row) => <b>{r[k]}</b> : undefined })),
              ...(flow && st ? [{ key: "_next", label: "", render: (r: Row) => nextOf(r[st]) ? <Btn sm v="soft" onClick={(e) => { e.stopPropagation(); advance(r); }}>→ {nextOf(r[st])}</Btn> : null }] : [])]} />
        </Panel>
        {(cfg.chart || cfg.side) && (
          <div className="flex flex-col gap-6">
            {cfg.chart && <Panel title={cfg.chart.title}>
              {cfg.chart.kind === "bars" && <Bars values={cfg.chart.values!} labels={cfg.chart.labels ?? MONTHS} unit={cfg.chart.unit} highlightLast height={170} />}
              {cfg.chart.kind === "lines" && <Lines series={cfg.chart.series!} labels={cfg.chart.labels ?? MONTHS} refLine={cfg.chart.ref} height={170} />}
              {cfg.chart.kind === "hbars" && <HBars items={cfg.chart.items!.map(([label, value]) => ({ label, value }))} unit={cfg.chart.unit} />}
            </Panel>}
            {cfg.side && <Panel title={cfg.side.title}><ul className="flex flex-col gap-2 text-sm">{cfg.side.items.map((x) => <li key={x} className={`rounded-xl px-3 py-2 ${cfg.side!.tone === "danger" ? "bg-danger-soft text-danger" : cfg.side!.tone === "warn" ? "bg-warn-soft text-warn" : cfg.side!.tone === "ok" ? "bg-ok-soft text-ok" : "bg-info-soft text-info"}`}>{x}</li>)}</ul></Panel>}
          </div>
        )}
      </div>
      {cfg.extra && <div className="mt-6">{cfg.extra}</div>}
    </>
  );
  return (
    <>
      <ModuleHead id={id} actions={cfg.form && <Btn onClick={() => { setF({}); setOpen(true); }}>+ {cfg.form.title}</Btn>} />
      <div className={`mb-6 grid grid-cols-2 gap-4 ${cfg.kpis.length >= 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
        {cfg.kpis.map(([l, v, h, t]) => <Kpi key={l} label={l} value={v} hint={h} tone={t} />)}
      </div>
      {cfg.tabs?.length ? <>
        <Tabs value={tab} onChange={setTab} tabs={[{ id: "main", label: cfg.table.title, count: rows.length }, ...cfg.tabs.map((t) => ({ id: t.id, label: t.label, count: t.rows.length }))]} />
        <div className="mt-5">{tab === "main" ? main : <SubTableView t={cfg.tabs.find((t) => t.id === tab)!} />}</div>
      </> : main}
      <Drawer open={!!cur} onClose={() => { setSel(null); setNote(""); }} title={cur ? cur[cfg.table.cols[0][0]] : ""} footer={cur && <><Btn v="secondary" onClick={() => toast("Fiche imprimée")}>🖨 Imprimer</Btn>{st && nextOf(cur[st]) && <Btn onClick={() => advance(cur)}>Passer à « {nextOf(cur[st])} »</Btn>}</>}>
        {cur && <>
          <KV items={cfg.table.cols.map(([k, l]) => [l, k === st ? <Status s={cur[k]} /> : cur[k] || "—"])} />
          {flow && st && <div className="mt-6"><div className="mb-2 text-xs font-semibold uppercase text-muted">Circuit</div><div className="flex flex-wrap items-center gap-1 text-xs">{flow.map((s, i) => <span key={s} className="flex items-center gap-1"><span className={`rounded-full px-2.5 py-1 font-semibold ${flow.indexOf(cur[st]) >= i ? "bg-primary text-white" : "bg-bg text-muted"}`}>{s}</span>{i < flow.length - 1 && <span className="text-muted">→</span>}</span>)}</div></div>}
          <div className="mt-6"><div className="mb-2 text-xs font-semibold uppercase text-muted">Commentaires et historique</div>
            <div className="flex gap-2"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ajouter un commentaire…" /><Btn disabled={!note} onClick={() => { log(cur.id, `Commentaire : ${note}`); setNote(""); }}>Ajouter</Btn></div>
            <ol className="relative ml-2 mt-4 border-l-2 border-line">{[...(hist[cur.id] ?? []), ...baseHist(cur)].map((e, k) => <li key={k} className="mb-3 ml-4 text-sm"><span className="absolute -left-[6px] mt-1.5 h-2.5 w-2.5 rounded-full bg-primary" /><div className="text-xs text-muted">{e.t} · {e.who}</div>{e.what}</li>)}</ol>
          </div>
        </>}
      </Drawer>
      {cfg.form && <Drawer open={open} onClose={() => setOpen(false)} title={cfg.form.title} footer={<><Btn v="secondary" onClick={() => setOpen(false)}>Annuler</Btn><Btn onClick={() => { const r = { id: String(Date.now()), ...Object.fromEntries(cfg.table.cols.map(([k]) => [k, f[k] ?? ""])) } as Row; if (st && cfg.form!.initialStatus) r[st] = cfg.form!.initialStatus; setRows([r, ...rows]); setOpen(false); toast(cfg.form!.toast); }}>Enregistrer</Btn></>}>
        <div className="grid gap-4">{cfg.form.fields.map(([k, l, o]) => <Field key={k} label={l}>{o ? <Select value={f[k] ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value })}><option value="">Choisir…</option>{o.map((x) => <option key={x}>{x}</option>)}</Select> : <Input value={f[k] ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} />}</Field>)}</div>
      </Drawer>}
    </>
  );
}


// Moteur générique conservé pour tout nouveau module ajouté sans écran dédié.
export const GEN: Record<string, GenConfig> = {};
