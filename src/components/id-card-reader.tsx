"use client";
import { useRef, useState } from "react";
import { parseTd1, titleCase, type MrzResult } from "@/lib/mrz";

/**
 * Lecture de la carte d'identité CEDEAO : l'agent passe la carte dans le lecteur de MRZ (ou recopie
 * les 3 lignes du verso) ; les champs du formulaire sont pré-remplis après vérification des
 * chiffres de contrôle. Rien n'est enregistré tant que l'agent n'a pas validé le formulaire.
 */
export function IdCardReader() {
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [res, setRes] = useState<MrzResult | null>(null);
  const [filled, setFilled] = useState(false);

  function fill(r: MrzResult) {
    const form = box.current?.closest("form");
    if (!form) return;
    const set = (name: string, v: string | null) => {
      const el = form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | null;
      if (!el || v === null) return;
      el.value = v;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    };
    set("last_name", r.lastName ? r.lastName.toUpperCase() : null);
    set("first_name", r.firstName ? titleCase(r.firstName) : null);
    set("sex", r.sex);
    set("birth_date", r.birthDate);
    if (r.nin) set("nin", r.nin);
    setFilled(true);
  }

  return (
    <div ref={box} className="rounded-lg border border-dashed border-primary/40 bg-primary-soft/40 p-3 text-sm" data-lecteur-carte>
      {!open ? (
        <button type="button" className="font-semibold text-primary" onClick={() => setOpen(true)}>▣ Lire la carte d&apos;identité CEDEAO (zone de lecture au verso)</button>
      ) : (
        <div className="flex flex-col gap-2">
          <label className="font-semibold" htmlFor="mrz">Passez la carte dans le lecteur, ou recopiez les 3 lignes du verso</label>
          <textarea id="mrz" name="mrz_scan" rows={3} spellCheck={false} autoFocus autoComplete="off"
            className="w-full rounded-lg border border-line bg-white p-2 font-mono text-xs uppercase tracking-wider"
            placeholder={"I<SEN…\n850302…\nNOM<<PRENOM…"}
            onChange={(e) => {
              setFilled(false);
              const v = e.target.value;
              if (v.replace(/[^A-Z0-9<]/gi, "").length < 80) { setRes(null); return; }
              const r = parseTd1(v);
              setRes(r);
              if (r.ok) fill(r);
            }} />
          {res && !res.ok && <p className="text-danger" data-mrz-erreur>{res.errors.join(" ")}</p>}
          {res?.ok && (
            <div data-mrz-ok>
              <p className="text-ok">Carte lue : <b>{res.lastName} {titleCase(res.firstName)}</b>, née le {res.birthDate?.split("-").reverse().join("/")} · {res.sex ?? "sexe non indiqué"} · carte n° {res.documentNumber} ({res.country}){filled ? " — formulaire pré-rempli, vérifiez avant d'enregistrer." : ""}</p>
              {res.nin ? <p>NIN repéré sur la carte : <span className="font-mono">{res.nin}</span> (à comparer avec le recto).</p> : <p className="text-muted">Aucun NIN dans la zone de lecture : recopiez-le depuis le recto de la carte.</p>}
              {res.expired && <p className="font-semibold text-warn">Carte expirée le {res.expiryDate?.split("-").reverse().join("/")} : l&apos;identité reste utilisable, demandez une pièce à jour si possible.</p>}
              {res.nationality && res.nationality !== "SEN" && <p className="text-muted">Nationalité : {res.nationality}</p>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
