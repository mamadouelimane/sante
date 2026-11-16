"use client";
import { useEffect, useRef, useState } from "react";
import { checkDuplicates, type Candidate } from "./duplicates";

const FIELDS = ["first_name", "last_name", "birth_date", "phone", "nin"] as const;

/** Signale, pendant la saisie, les dossiers qui ressemblent au patient en cours de création. */
export function DuplicateCheck({ exclude }: { exclude?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [list, setList] = useState<Candidate[]>([]);
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    let t: ReturnType<typeof setTimeout>;
    const run = () => {
      clearTimeout(t);
      t = setTimeout(async () => {
        const v = Object.fromEntries(FIELDS.map((k) => [k, String((form.elements.namedItem(k) as HTMLInputElement | null)?.value ?? "")]));
        try { setList(await checkDuplicates({ ...(v as Record<(typeof FIELDS)[number], string>), exclude })); } catch { setList([]); }
      }, 400);
    };
    form.addEventListener("input", run);
    form.addEventListener("change", run);
    return () => { form.removeEventListener("input", run); form.removeEventListener("change", run); clearTimeout(t); };
  }, [exclude]);
  const strong = list.some((c) => c.score >= 80);
  return (
    <div ref={ref} data-duplicates={list.length}>
      {list.length > 0 && (
        <div className={`rounded-lg border p-4 text-sm ${strong ? "border-danger bg-danger-soft" : "border-warn bg-warn-soft"}`}>
          <p className="mb-2 font-semibold">{strong ? "Ce patient a très probablement déjà un dossier :" : "Dossiers ressemblants :"}</p>
          <ul className="mb-3 flex flex-col gap-1">
            {list.map((c) => (
              <li key={c.id}>
                <a className="font-semibold text-primary underline" href={`/patients/${c.id}`} target="_blank" rel="noreferrer">{c.first_name} {c.last_name}</a>
                {" "}· {c.file_number}{c.birth_date ? ` · né(e) le ${new Date(c.birth_date).toLocaleDateString("fr-FR")}` : ""}{c.phone ? ` · ${c.phone}` : ""}
                <span className="ml-2 text-xs text-muted">ressemblance {c.score} %</span>
              </li>
            ))}
          </ul>
          {strong && (
            <label className="flex items-center gap-2 font-medium">
              <input type="checkbox" name="confirm_new" value="1" required className="h-4 w-4 accent-[var(--color-primary)]" />
              J&apos;ai vérifié : c&apos;est une autre personne, créer un nouveau dossier
            </label>
          )}
        </div>
      )}
    </div>
  );
}
