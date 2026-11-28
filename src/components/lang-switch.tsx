import { LANGS, type Lang } from "@/lib/i18n";

/** Liens de choix de langue ; `only` limite les langues proposées (écrans du personnel : fr, en). */
export function LangSwitch({ lang, back, only, className = "" }: { lang: Lang; back: string; only?: Lang[]; className?: string }) {
  return (
    <div role="group" aria-label="Langue / Language" className={`flex gap-2 text-sm ${className}`} data-langues>
      {LANGS.filter((l) => !only || only.includes(l.code)).map((l) => (
        <a key={l.code} href={`/langue?l=${l.code}&r=${encodeURIComponent(back)}`} lang={l.code} aria-current={lang === l.code ? "true" : undefined}
          className={lang === l.code ? "font-bold underline" : "text-ink-2 hover:text-ink hover:underline"} data-langue={l.code}>{l.label}</a>
      ))}
    </div>
  );
}
