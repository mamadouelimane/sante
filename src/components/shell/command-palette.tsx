"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { paletteSearch, type PaletteHit } from "@/app/(app)/shell-actions";
import { Icon } from "./icons";

export type PaletteScreen = { href: string; label: string; space: string };
type Row = { key: string; group: string; label: string; sub?: string; hint?: string; href: string };

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Recherche universelle (Ctrl K) : patients, actions, écrans. Clavier d'abord. */
export function CommandPalette({ screens, actions }: { screens: PaletteScreen[]; actions: { label: string; href: string }[] }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<PaletteHit[]>([]);
  const [sel, setSel] = useState(0);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = () => { setOpen(false); trigger.current?.focus(); };
  const router = useRouter();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
      if ((e.key === "k" || e.key === "K") && (e.ctrlKey || e.metaKey)) { e.preventDefault(); setOpen((o) => !o); }
      else if (e.key === "/" && !typing && !open) { e.preventDefault(); setOpen(true); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  useEffect(() => { if (open) { setQ(""); setHits([]); setSel(0); setTimeout(() => input.current?.focus(), 10); } }, [open]);
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => start(async () => setHits(q.trim().length >= 2 ? await paletteSearch(q) : [])), 180);
    return () => clearTimeout(t);
  }, [q, open]);

  const rows = useMemo<Row[]>(() => {
    const n = norm(q.trim());
    const out: Row[] = hits.map((h) => ({ key: `p${h.id}`, group: "Patients", label: h.name, sub: [h.sub, h.ward].filter(Boolean).join(" · "), href: `/patients/${h.id}` }));
    if (hits[0]) {
      const p = hits[0];
      out.push({ key: "a-rdv", group: `Actions pour ${p.name}`, label: "Facturer", href: `/factures/nouvelle?patient=${p.id}` });
      out.push({ key: "a-adm", group: `Actions pour ${p.name}`, label: "Hospitaliser", href: `/admissions/nouvelle?patient=${p.id}` });
    }
    const act = actions.filter((a) => !n || norm(a.label).includes(n)).slice(0, n ? 4 : 5);
    out.push(...act.map((a) => ({ key: `x${a.href}`, group: "Actions", label: a.label, href: a.href })));
    const scr = screens.filter((s) => n && (norm(s.label).includes(n) || norm(s.space).includes(n))).slice(0, 6);
    out.push(...scr.map((s) => ({ key: `s${s.href}`, group: "Écrans", label: s.label, hint: s.space, href: s.href })));
    return out;
  }, [hits, q, screens, actions]);
  useEffect(() => { setSel(0); }, [rows.length]);

  const go = (r?: Row) => { if (!r) return; setOpen(false); router.push(r.href); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, rows.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); go(rows[sel]); }
    else if (e.key === "Escape") close();
  };

  let lastGroup = "";
  return (
    <>
      <button ref={trigger} type="button" onClick={() => setOpen(true)} aria-label="Rechercher dans Gravity Santé" data-palette-open
        className="flex h-10 w-full max-w-xl items-center gap-2.5 rounded-xl border border-line-strong bg-bg px-3 text-sm text-muted transition hover:border-primary/40 hover:bg-surface">
        <Icon name="recherche" size={17} />
        <span className="flex-1 truncate text-left">Rechercher un patient, une action, un écran…</span>
        <kbd className="hidden rounded-md border border-line-strong bg-surface px-1.5 py-0.5 text-[11px] font-semibold text-muted sm:inline">Ctrl K</kbd>
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/45 px-2 pt-[max(1rem,env(safe-area-inset-top))] sm:px-4 sm:pt-[min(12dvh,6rem)]" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
          <div role="dialog" aria-modal="true" aria-label="Recherche universelle" onKeyDown={(event) => { if (event.key === "Escape") close(); }} className="w-full min-w-0 max-w-2xl overflow-hidden rounded-2xl bg-surface shadow-[0_24px_60px_rgba(10,25,20,.35)]" data-palette>
            <div className="flex items-center gap-2 border-b border-line px-3 py-2 sm:gap-3 sm:px-5 sm:py-4">
              <Icon name="recherche" size={20} className="text-muted" />
              <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} aria-label="Rechercher" role="combobox" aria-expanded="true" aria-controls="palette-list"
                placeholder="Nom, n° de dossier, téléphone, ou un écran (lits, caisse…)" className="min-w-0 flex-1 bg-transparent text-base sm:text-lg outline-none placeholder:text-muted/70 focus-visible:outline-none" />
              {pending && <span className="text-xs text-muted">…</span>}
              <button type="button" aria-label="Fermer la recherche" onClick={close} className="grid size-11 shrink-0 place-items-center rounded-md border border-line-strong text-xl text-muted hover:bg-bg">×</button>
            </div>
            <ul id="palette-list" role="listbox" className="max-h-[min(56dvh,32rem)] overflow-y-auto overscroll-contain p-2">
              {rows.length === 0 && <li className="px-3 py-8 text-center text-sm text-muted">{q.trim().length >= 2 ? "Aucun résultat." : "Tapez au moins deux lettres."}</li>}
              {rows.map((r, i) => {
                const head = r.group !== lastGroup ? (lastGroup = r.group) : null;
                return (
                  <li key={r.key} role="presentation">
                    {head && <div className="px-3 pb-1 pt-3 text-xs font-semibold text-muted">{head}</div>}
                    <button type="button" role="option" aria-selected={i === sel} onMouseEnter={() => setSel(i)} onClick={() => go(r)} data-palette-row={r.group}
                      className={`flex w-full items-center gap-3 rounded-[10px] px-3 py-2.5 text-left text-sm ${i === sel ? "bg-primary-soft" : ""}`}>
                      <span className="flex-1"><span className="font-semibold">{r.label}</span>{r.sub && <span className="block text-xs text-muted">{r.sub}</span>}</span>
                      {r.hint && <span className="text-xs text-muted">{r.hint}</span>}
                      {i === sel && <kbd className="rounded-md border border-primary/30 bg-surface px-1.5 py-0.5 text-[11px] font-semibold text-primary">Entrée</kbd>}
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap gap-x-5 gap-y-1 border-t border-line bg-bg px-5 py-2.5 text-xs text-muted">
              <span>↑ ↓ pour naviguer</span><span>Entrée pour ouvrir</span><span>« / » ouvre la recherche depuis n&apos;importe quel écran</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
