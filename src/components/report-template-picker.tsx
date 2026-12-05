"use client";
// Modèle de compte rendu : remplit les champs « Résultats » et « Conclusion » du formulaire, que le radiologue adapte ensuite.
import { useState } from "react";

type T = { id: string; name: string; technique: string | null; findings: string; conclusion: string };

export function ReportTemplatePicker({ templates }: { templates: T[] }) {
  const [done, setDone] = useState<string | null>(null);
  if (!templates.length) return null;
  function apply(id: string) {
    const t = templates.find((x) => x.id === id);
    if (!t) return;
    const set = (name: string, v: string) => {
      const el = document.querySelector<HTMLTextAreaElement>(`textarea[name="${name}"]`);
      if (!el) return;
      if (el.value.trim() && !window.confirm("Remplacer le texte déjà saisi ?")) return;
      el.value = v;
      el.dispatchEvent(new Event("input", { bubbles: true }));
    };
    set("findings", [t.technique ? `Technique : ${t.technique}` : "", t.findings].filter(Boolean).join("\n\n"));
    set("conclusion", t.conclusion);
    setDone(t.name);
  }
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-primary-soft p-2 text-sm" data-modeles-cr>
      <label htmlFor="modele-cr" className="font-semibold">Partir d&apos;un modèle</label>
      <select id="modele-cr" defaultValue="" onChange={(e) => apply(e.target.value)} className="rounded-lg border border-line bg-surface px-2 py-1">
        <option value="">— Choisir —</option>
        {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
      {done && <span className="text-xs text-muted" role="status">Modèle « {done} » repris : adaptez-le à l&apos;examen.</span>}
    </div>
  );
}
