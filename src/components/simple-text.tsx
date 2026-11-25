import { Fragment, type ReactNode } from "react";

/** Mise en forme légère et sûre d'un texte rédigé : « ## Titre », listes « - » et « 1. », **gras**. Aucun HTML n'est interprété. */
function inline(t: string): ReactNode[] {
  return t.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith("**") && p.endsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong> : <Fragment key={i}>{p}</Fragment>));
}
export function SimpleText({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  const lines = text.replace(/\r/g, "").split("\n");
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (/^#{1,3}\s/.test(l)) { blocks.push(<h3 key={i} className="mt-5 mb-2 font-[family-name:var(--font-display)] text-lg font-semibold first:mt-0">{inline(l.replace(/^#+\s/, ""))}</h3>); i++; continue; }
    if (/^\s*[-•]\s/.test(l)) {
      const items: string[] = []; while (i < lines.length && /^\s*[-•]\s/.test(lines[i])) items.push(lines[i++].replace(/^\s*[-•]\s/, ""));
      blocks.push(<ul key={i} className="my-2 list-disc space-y-1 pl-6">{items.map((t, k) => <li key={k}>{inline(t)}</li>)}</ul>); continue;
    }
    if (/^\s*\d+[.)]\s/.test(l)) {
      const items: string[] = []; while (i < lines.length && /^\s*\d+[.)]\s/.test(lines[i])) items.push(lines[i++].replace(/^\s*\d+[.)]\s/, ""));
      blocks.push(<ol key={i} className="my-2 list-decimal space-y-1 pl-6">{items.map((t, k) => <li key={k}>{inline(t)}</li>)}</ol>); continue;
    }
    const para: string[] = []; while (i < lines.length && lines[i].trim() && !/^(#{1,3}\s|\s*[-•]\s|\s*\d+[.)]\s)/.test(lines[i])) para.push(lines[i++]);
    blocks.push(<p key={i} className="my-2">{inline(para.join(" "))}</p>);
  }
  return <div className="text-[15px] leading-relaxed">{blocks}</div>;
}
