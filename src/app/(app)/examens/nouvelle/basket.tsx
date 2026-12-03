"use client";
import { useActionState, useMemo, useState } from "react";

type Test = { id: string; name: string; category: string | null; price: number };
type Exam = { id: string; name: string; modality: string | null; price: number };
type OrderSet = { id: string; name: string; lab_test_ids: string[]; imaging_exam_ids: string[] };
const fcfa = (n: number) => `${n.toLocaleString("fr-FR")} FCFA`;
const CAT: Record<string, string> = { hematologie: "Hématologie", biochimie: "Biochimie", microbiologie: "Microbiologie", parasitologie: "Parasitologie", serologie: "Sérologie", immunologie: "Immunologie", hormonologie: "Hormonologie", autre: "Autres analyses" };

/** Panier d'examens : cocher des analyses et des examens d'imagerie, ou un bilan type en un geste, puis tout envoyer en une fois. */
export function ExamBasket({ tests, exams, sets, fertile, allergies, hidden, action }: {
  tests: Test[]; exams: Exam[]; sets: OrderSet[]; fertile: boolean; allergies: string[];
  hidden: Record<string, string>; action: (prev: { error?: string } | null, f: FormData) => Promise<{ error?: string }>;
}) {
  const [labs, setLabs] = useState<Set<string>>(new Set());
  const [imgs, setImgs] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [state, send, busy] = useActionState(action, null);
  const toggle = (s: Set<string>, set: (x: Set<string>) => void, id: string) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); set(n); };
  const apply = (b: OrderSet) => { setLabs(new Set([...labs, ...b.lab_test_ids])); setImgs(new Set([...imgs, ...b.imaging_exam_ids])); };
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const match = (name: string) => !q || norm(name).includes(norm(q));
  const groups = useMemo(() => {
    const m = new Map<string, Test[]>();
    for (const t of tests) { const k = CAT[t.category ?? "autre"] ?? "Autres analyses"; m.set(k, [...(m.get(k) ?? []), t]); }
    return [...m];
  }, [tests]);
  const chosen = [...tests.filter((t) => labs.has(t.id)), ...exams.filter((e) => imgs.has(e.id))];
  const total = chosen.reduce((s, x) => s + (x.price ?? 0), 0);
  const box = "flex items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-bg";
  return (
    <form action={send} className="flex flex-col gap-4" data-exam-basket>
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {[...labs].map((id) => <input key={id} type="hidden" name="lab_test" value={id} />)}
      {[...imgs].map((id) => <input key={id} type="hidden" name="imaging_exam" value={id} />)}
      {sets.length > 0 && (
        <section aria-labelledby="bilans-titre">
          <h3 id="bilans-titre" className="mb-2 text-sm font-semibold">Bilans types</h3>
          <div className="flex flex-wrap gap-2">{sets.map((b) => (
            <button key={b.id} type="button" onClick={() => apply(b)} data-order-set={b.name}
              className="rounded-full border border-line-strong bg-surface px-3 py-1.5 text-sm font-medium hover:border-primary hover:text-primary">
              + {b.name} <span className="text-xs text-muted">({b.lab_test_ids.length + b.imaging_exam_ids.length})</span>
            </button>))}</div>
        </section>)}
      <label className="text-sm"><span className="sr-only">Rechercher un examen</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher une analyse ou un examen…" className="w-full rounded-lg border border-line bg-surface px-3 py-2" data-exam-search />
      </label>
      <div className="grid gap-4 md:grid-cols-2">
        <section aria-labelledby="labo-titre">
          <h3 id="labo-titre" className="mb-1 text-sm font-semibold">Analyses</h3>
          {groups.map(([g, list]) => list.some((t) => match(t.name)) && (
            <fieldset key={g} className="mb-2"><legend className="px-2 text-xs font-semibold text-muted">{g}</legend>
              {list.filter((t) => match(t.name)).map((t) => (
                <label key={t.id} className={box}><input type="checkbox" checked={labs.has(t.id)} onChange={() => toggle(labs, setLabs, t.id)} data-lab={t.name} />
                  <span className="flex-1">{t.name}</span><span className="text-xs text-muted">{fcfa(t.price)}</span></label>))}
            </fieldset>))}
        </section>
        <section aria-labelledby="img-titre">
          <h3 id="img-titre" className="mb-1 text-sm font-semibold">Imagerie</h3>
          {exams.filter((e) => match(e.name)).map((e) => (
            <label key={e.id} className={box}><input type="checkbox" checked={imgs.has(e.id)} onChange={() => toggle(imgs, setImgs, e.id)} data-img={e.name} />
              <span className="flex-1">{e.name}</span><span className="text-xs text-muted">{fcfa(e.price)}</span></label>))}
          {!exams.length && <p className="px-2 text-sm text-muted">Aucun examen d&apos;imagerie au catalogue.</p>}
        </section>
      </div>
      <section aria-labelledby="panier-titre" className="rounded-xl border border-line bg-surface p-4" data-basket>
        <h3 id="panier-titre" className="text-sm font-semibold">Panier · {chosen.length} examen{chosen.length > 1 ? "s" : ""}{chosen.length ? ` · ${fcfa(total)}` : ""}</h3>
        {chosen.length === 0 ? <p className="mt-1 text-sm text-muted">Cochez des examens ou ajoutez un bilan type.</p> : (
          <ul className="mt-2 flex flex-wrap gap-1.5">{chosen.map((x) => (
            <li key={x.id}><button type="button" onClick={() => labs.has(x.id) ? toggle(labs, setLabs, x.id) : toggle(imgs, setImgs, x.id)}
              className="rounded-full bg-primary-soft px-2.5 py-1 text-xs font-medium text-primary" aria-label={`Retirer ${x.name}`}>{x.name} ✕</button></li>))}</ul>)}
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-sm">Urgence
            <select name="urgency" className="mt-1 w-full rounded-lg border border-line bg-surface px-2 py-1.5"><option value="normale">Programmé</option><option value="urgente">Urgent</option></select></label>
          {imgs.size > 0 && fertile && (
            <label className="text-sm">Grossesse possible ? *
              <select name="pregnancy" required defaultValue="" className="mt-1 w-full rounded-lg border border-line bg-surface px-2 py-1.5"><option value="" disabled>Choisir…</option><option value="non">Non</option><option value="inconnue">Ne sait pas</option><option value="oui">Oui, enceinte</option></select></label>)}
        </div>
        {imgs.size > 0 && <>
          <label className="mt-3 block text-sm">Renseignements cliniques * <span className="text-xs text-muted">(obligatoires pour l&apos;imagerie : ils justifient l&apos;examen)</span>
            <textarea name="clinical_info" required minLength={10} rows={2} className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2" /></label>
          <label className="mt-2 block text-sm">Question posée au radiologue
            <input name="question" className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2" /></label>
          {allergies.length > 0 && <p className="mt-2 text-sm text-warn">Allergies connues : {allergies.join(", ")}. Signalez-les si un produit de contraste est prévu.</p>}
        </>}
        <label className="mt-3 block text-sm">Enregistrer ce panier comme bilan type (facultatif)
          <input name="set_name" maxLength={80} placeholder="Ex. : Bilan pré-opératoire" className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2" /></label>
        {state?.error && <p role="alert" className="mt-3 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger" data-erreur>{state.error}</p>}
        <button disabled={!chosen.length || busy} className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50" data-send-basket>
          {busy ? "Envoi…" : `Demander ${chosen.length || ""} examen${chosen.length > 1 ? "s" : ""}`}
        </button>
      </section>
    </form>
  );
}
