"use client";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { UX_TASKS, UX_TASK_MAX_MS, type UxTask } from "@/lib/ux-tasks";
import { recordTask } from "./ux-actions";

type Run = { task: UxTask; start: number; clicks: number };
const KEY = "gs-task";
const read = (): Run | null => { try { return JSON.parse(sessionStorage.getItem(KEY) ?? "null"); } catch { return null; } };
const write = (r: Run | null) => { try { if (r) sessionStorage.setItem(KEY, JSON.stringify(r)); else sessionStorage.removeItem(KEY); } catch { /* stockage indisponible */ } };

/**
 * Chronométrage intégré des tâches clés : démarre à l'écran de départ, s'arrête à la confirmation, compte les clics entre les deux.
 * Rien n'est affiché à l'agent ; la mesure est anonyme et l'établissement peut la désactiver.
 */
export function TaskTimer({ enabled }: { enabled: boolean }) {
  const path = usePathname();
  const search = useSearchParams();
  const url = `${path}${search.size ? `?${search.toString()}` : ""}`;

  useEffect(() => {
    if (!enabled) return;
    const onClick = (e: MouseEvent) => {
      const r = read();
      if (r && (e.target as Element | null)?.closest?.("a, button, select, input, label, summary, [role=button]")) write({ ...r, clicks: r.clicks + 1 });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    const now = Date.now();
    let run = read();
    if (run && now - run.start > UX_TASK_MAX_MS) { run = null; write(null); }
    if (run) {
      const t = UX_TASKS.find((x) => x.key === run!.task);
      if (t?.end.test(url)) {
        // le clic qui a envoyé le formulaire fait partie de la tâche ; la navigation de retour, non
        void recordTask(run.task, now - run.start, run.clicks);
        write(null);
        return;
      }
    }
    const starting = UX_TASKS.find((x) => x.start.test(url));
    if (starting && (!run || run.task !== starting.key)) write({ task: starting.key, start: now, clicks: 0 });
  }, [url, enabled]);

  return null;
}
