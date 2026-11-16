"use client";
import { useState } from "react";
import { ModuleHead } from "../shell";
import { useDemo } from "../store";
import { Badge, Btn, Input, cx } from "../ui";
import { printDoc } from "./finance";
import { EDS } from "./editions-docs";

export function Editions() {
  const d = useDemo();
  const [sel, setSel] = useState("ordonnance");
  const [q, setQ] = useState("");
  const p = d.patient("p1")!;
  const e = EDS.find((x) => x.id === sel)!;
  const cats = Array.from(new Set(EDS.map((x) => x.cat)));
  const shown = EDS.filter((x) => !q || x.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <ModuleHead id="editions" />
      <div className="grid gap-6 xl:grid-cols-[320px_1fr]">
        <div className="flex flex-col gap-3">
          <Input value={q} onChange={(ev) => setQ(ev.target.value)} placeholder="Rechercher un document…" />
          <div className="rounded-2xl border border-line bg-surface p-2">{cats.map((c) => { const list = shown.filter((x) => x.cat === c); return list.length ? <div key={c} className="mb-2"><div className="px-2 pb-1 pt-2 text-[11px] font-bold uppercase tracking-wider text-muted">{c}</div>{list.map((x) => <button key={x.id} onClick={() => setSel(x.id)} className={cx("flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm", sel === x.id ? "bg-primary text-white" : "hover:bg-bg")}><span>{x.name}</span><span className={cx("text-[10px]", sel === x.id ? "text-white/70" : "text-muted")}>{x.who}</span></button>)}</div> : null; })}</div>
          <p className="px-1 text-xs text-muted">{EDS.length} modèles de documents. Les mêmes éditions sont aussi disponibles dans chaque module concerné (bouton « 🖨 Éditions » en haut de l&apos;écran).</p>
        </div>
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><b className="text-lg">{e.name}</b> <Badge>{e.who}</Badge></div><div className="flex gap-2"><Btn onClick={printDoc}>🖨 Imprimer</Btn><Btn v="secondary" onClick={() => d.toast("Document exporté en PDF et envoyé sur le portail du patient")}>PDF et portail</Btn></div></div>
          <div className="rounded-2xl bg-bg p-4 lg:p-8">{e.render(p, d)}</div>
        </div>
      </div>
    </>
  );
}
