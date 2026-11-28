"use client";
import { useEffect, useRef, useState } from "react";

type Preview = { name: string; sub: string; deceased: boolean; stay: string | null; allergies: string | null; conditions: string | null;
  vitals: { at: string; text: string } | null; labs: string[] | null; coverage: string | null; balance: string | null };

const LINK = /^\/patients\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:[/?#]|$)/;
const DELAY = 450;

/**
 * Détail au survol : survoler (ou atteindre au clavier) un lien vers un dossier patient affiche son résumé,
 * sans changer d'écran. Contenu selon le rôle et le périmètre, fourni par /api/patients/[id]/apercu.
 * Désactivé sur écran tactile (pas de survol) et dans la colonne patient elle-même.
 */
export function PatientHover() {
  const [state, setState] = useState<{ id: string; x: number; y: number; data: Preview | null; error: boolean } | null>(null);
  const cache = useRef(new Map<string, Preview | "error">());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const current = useRef<HTMLAnchorElement | null>(null);

  useEffect(() => {
    if (window.matchMedia("(pointer: coarse)").matches) return;
    const target = (e: Event) => {
      const a = (e.target as Element | null)?.closest?.("main a[href]") as HTMLAnchorElement | null;
      if (!a || a.closest("[data-patient-column], [data-patient-hover]")) return null;
      const m = LINK.exec(a.getAttribute("href") ?? "");
      return m ? { a, id: m[1] } : null;
    };
    const open = async (a: HTMLAnchorElement, id: string) => {
      const r = a.getBoundingClientRect();
      const x = Math.min(r.left, window.innerWidth - 336), y = r.bottom + 6 + 260 > window.innerHeight ? Math.max(8, r.top - 266) : r.bottom + 6;
      const hit = cache.current.get(id);
      setState({ id, x, y, data: hit && hit !== "error" ? hit : null, error: hit === "error" });
      if (hit) return;
      try {
        const res = await fetch(`/api/patients/${id}/apercu`, { credentials: "same-origin" });
        const j = res.ok ? ((await res.json()) as Preview) : null;
        cache.current.set(id, j ?? "error");
        if (current.current === a) setState((s) => (s && s.id === id ? { ...s, data: j, error: !j } : s));
      } catch { cache.current.set(id, "error"); }
    };
    const enter = (e: Event) => {
      const t = target(e); if (!t) return;
      current.current = t.a;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => { if (current.current === t.a) void open(t.a, t.id); }, e.type === "focusin" ? 0 : DELAY);
    };
    const leave = (e: Event) => {
      const t = target(e); if (!t || current.current !== t.a) return;
      const to = (e as MouseEvent).relatedTarget as Node | null;
      if (to && t.a.contains(to)) return;
      current.current = null;
      if (timer.current) clearTimeout(timer.current);
      setState(null);
    };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { current.current = null; setState(null); } };
    const hide = () => { current.current = null; setState(null); };
    document.addEventListener("mouseover", enter); document.addEventListener("mouseout", leave);
    document.addEventListener("focusin", enter); document.addEventListener("focusout", leave);
    document.addEventListener("keydown", key); window.addEventListener("scroll", hide, true);
    return () => {
      document.removeEventListener("mouseover", enter); document.removeEventListener("mouseout", leave);
      document.removeEventListener("focusin", enter); document.removeEventListener("focusout", leave);
      document.removeEventListener("keydown", key); window.removeEventListener("scroll", hide, true);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  if (!state) return null;
  const d = state.data;
  return (
    <div role="tooltip" data-patient-hover style={{ left: state.x, top: state.y }}
      className="no-print pointer-events-none fixed z-[55] w-80 rounded-xl border border-line bg-surface p-3 text-sm text-ink shadow-xl">
      {state.error ? <p className="text-muted">Résumé non disponible pour ce dossier.</p> : !d ? <p className="text-muted">Chargement du résumé…</p> : (
        <>
          <p className="font-semibold">{d.name}</p>
          <p className="text-xs text-muted">{d.sub}{d.deceased ? " · décédé" : ""}</p>
          {d.allergies !== null && <p className={`mt-2 rounded-md px-2 py-1 text-xs font-semibold ${d.allergies === "aucune connue" ? "bg-bg text-muted" : "bg-danger-soft text-danger"}`} data-hover-allergies>Allergies : {d.allergies}</p>}
          {d.conditions && <p className="mt-1 rounded-md bg-warn-soft px-2 py-1 text-xs text-warn">{d.conditions}</p>}
          <dl className="mt-2 space-y-1 text-xs">
            <div className="flex justify-between gap-2"><dt className="text-muted">Séjour</dt><dd className="text-right">{d.stay ?? "—"}</dd></div>
            {d.vitals && <div className="flex justify-between gap-2"><dt className="text-muted">Constantes</dt><dd className="text-right">{d.vitals.text}<span className="block text-muted">{d.vitals.at}</span></dd></div>}
            {d.labs && d.labs.length > 0 && <div className="flex justify-between gap-2"><dt className="text-muted">Résultats</dt><dd className="text-right">{d.labs.map((l) => <span key={l} className="block">{l}</span>)}</dd></div>}
            {d.coverage !== null && <div className="flex justify-between gap-2"><dt className="text-muted">Couverture</dt><dd className="text-right">{d.coverage}</dd></div>}
            {d.balance && <div className="flex justify-between gap-2"><dt className="text-muted">Reste dû</dt><dd className="text-right font-semibold text-danger">{d.balance}</dd></div>}
          </dl>
        </>
      )}
    </div>
  );
}
