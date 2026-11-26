"use client";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Tableaux lisibles sur téléphone : chaque cellule reçoit le libellé de sa colonne (data-label), et la feuille de style
 * transforme, sous 640 px, chaque ligne en fiche « libellé : valeur ». S'applique à tous les tableaux de l'application
 * qui ont un en-tête ; un tableau s'en exclut avec data-no-stack (grilles de planning, matrices).
 */
function label(root: ParentNode) {
  root.querySelectorAll<HTMLTableElement>("main table:not([data-no-stack]):not([data-stack])").forEach((t) => {
    const ths = t.tHead?.rows[t.tHead.rows.length - 1]?.cells;
    if (!ths || ths.length < 3 || ths.length > 12 || t.tHead!.rows.length > 1) return;
    const names = [...ths].flatMap((th) => Array(th.colSpan || 1).fill((th.textContent ?? "").trim()));
    // grilles (jours de la semaine, heures, mois) : elles se lisent en tableau, on les laisse défiler
    const grid = names.filter((n) => /^(lun|mar|mer|jeu|ven|sam|dim|mon|tue|wed|thu|fri|sat|sun)\b|^\d{1,2}\s*h$|^(janv|févr|mars|avr|mai|juin|juil|août|sept|oct|nov|déc)/i.test(n)).length >= 4;
    if (grid || t.closest("[data-no-stack]")) { t.setAttribute("data-no-stack", ""); return; }
    t.setAttribute("data-stack", "");
    applyRows(t, names);
  });
  // lignes ajoutées après coup (filtres, rafraîchissement) dans un tableau déjà préparé
  root.querySelectorAll<HTMLTableElement>("main table[data-stack]").forEach((t) => {
    const ths = t.tHead?.rows[0]?.cells;
    if (ths) applyRows(t, [...ths].flatMap((th) => Array(th.colSpan || 1).fill((th.textContent ?? "").trim())));
  });
}
function applyRows(t: HTMLTableElement, names: string[]) {
  for (const body of t.tBodies) for (const row of body.rows) {
    let i = 0;
    for (const cell of row.cells) {
      if (cell.colSpan > 1 && row.cells.length === 1) cell.setAttribute("data-full", "");
      else if (!cell.hasAttribute("data-label")) {
        cell.setAttribute("data-label", names[i] ?? "");
        // montants, dates, heures, pourcentages : jamais coupés sur deux lignes
        if (/^[-+−]?[\d\s\u202f\u00a0.,:/%]+(\s?(FCFA|F|%|h|j|min|ans?))?$/i.test((cell.textContent ?? "").trim())) cell.setAttribute("data-num", "");
      }
      i += cell.colSpan || 1;
    }
  }
}

export function ResponsiveTables() {
  const path = usePathname();
  useEffect(() => {
    label(document);
    const main = document.querySelector("main");
    if (!main) return;
    let pending = 0;
    const obs = new MutationObserver(() => { cancelAnimationFrame(pending); pending = requestAnimationFrame(() => label(document)); });
    obs.observe(main, { childList: true, subtree: true });
    return () => { obs.disconnect(); cancelAnimationFrame(pending); };
  }, [path]);
  return null;
}
