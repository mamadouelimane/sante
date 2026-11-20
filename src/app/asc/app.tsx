"use client";
import { useEffect, useState } from "react";
import {
  NEWBORN_DANGER, PREGNANCY_DANGER, VISIT_KIND, classifyChild, classifySigns,
  type AgentHousehold, type AgentVisit, type Conclusion, type Roadmap,
} from "@/lib/community";

// Tout est gardé sur le téléphone : code d'activation, feuille de route, ménages et visites en attente d'envoi.
const K = { key: "gs-asc-key", road: "gs-asc-roadmap", hh: "gs-asc-households", vis: "gs-asc-visits", sent: "gs-asc-sent", known: "gs-asc-known-households" };
const read = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage plein ou indisponible */ } };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);
const num = (v: FormDataEntryValue | null) => { const x = parseFloat(String(v ?? "").replace(",", ".")); return Number.isFinite(x) ? x : undefined; };
const inp = "w-full rounded-lg border border-line bg-surface px-3 py-3 text-base";
const btn = "w-full rounded-lg bg-primary px-4 py-3 font-semibold text-white";
const OUTCOME: Record<string, string> = { joint_revient: "Rencontré, va revenir au centre", rdv_pris: "Rendez-vous pris", absent_domicile: "Absent au domicile", adresse_introuvable: "Adresse introuvable", refus: "Refuse de revenir", demenage: "A déménagé", decede: "Décédé (signalé par la famille)", autre: "Autre" };

type Tab = "accueil" | "menage" | "visite";

export function AgentApp() {
  const [ready, setReady] = useState(false);
  const [key, setKey] = useState<string | null>(null);
  const [road, setRoad] = useState<Roadmap | null>(null);
  const [hh, setHh] = useState<AgentHousehold[]>([]);
  const [vis, setVis] = useState<AgentVisit[]>([]);
  const [known, setKnown] = useState<AgentHousehold[]>([]);
  const [sent, setSent] = useState(0);
  const [tab, setTab] = useState<Tab>("accueil");
  const [msg, setMsg] = useState<{ tone: "ok" | "danger" | "warn"; text: string } | null>(null);
  const [online, setOnline] = useState(true);
  const [kind, setKind] = useState("enfant_malade");
  const [tracing, setTracing] = useState<string>("");
  const [result, setResult] = useState<Conclusion | null>(null);

  useEffect(() => {
    setKey(read<string | null>(K.key, null)); setRoad(read<Roadmap | null>(K.road, null)); setHh(read(K.hh, [])); setVis(read(K.vis, []));
    setKnown(read(K.known, [])); setSent(read(K.sent, 0)); setOnline(navigator.onLine); setReady(true);
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);

  async function call(method: "GET" | "POST", k: string, body?: unknown) {
    const r = await fetch("/api/asc", { method, headers: { "x-asc-key": k, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error ?? `Erreur ${r.status}`);
    return j;
  }

  async function activate(f: FormData) {
    const k = String(f.get("key") ?? "").trim().toUpperCase().replace(/\s+/g, "");
    try {
      const r = (await call("GET", k)) as Roadmap;
      write(K.key, k); write(K.road, r); setKey(k); setRoad(r);
      setMsg({ tone: "ok", text: `Téléphone activé pour ${r.agent.name} (${r.agent.zone}).` });
    } catch (e) { setMsg({ tone: "danger", text: (e as Error).message }); }
  }

  async function sync() {
    if (!key) return;
    setMsg(null);
    try {
      const households = read<AgentHousehold[]>(K.hh, []), visits = read<AgentVisit[]>(K.vis, []);
      let accepted: string[] = [], rejected: { uid: string; error: string }[] = [];
      if (households.length || visits.length) {
        const r = (await call("POST", key, { households, visits })) as { accepted: string[]; rejected: { uid: string; error: string }[] };
        accepted = r.accepted; rejected = r.rejected;
        const leftH = households.filter((x) => !accepted.includes(x.uid)), leftV = visits.filter((x) => !accepted.includes(x.uid));
        write(K.hh, leftH); write(K.vis, leftV); setHh(leftH); setVis(leftV);
        const n = read(K.sent, 0) + households.length + visits.length - leftH.length - leftV.length; write(K.sent, n); setSent(n);
      }
      const r = (await call("GET", key)) as Roadmap;
      write(K.road, r); setRoad(r);
      setMsg(rejected.length ? { tone: "warn", text: `${accepted.length} envoyé(s), ${rejected.length} refusé(s) : ${rejected[0].error}` } : { tone: "ok", text: `Synchronisé : ${accepted.length} envoyé(s), ${r.visits.length} visite(s) à faire.` });
    } catch (e) {
      setMsg({ tone: "danger", text: navigator.onLine ? (e as Error).message : "Pas de réseau : les saisies restent sur le téléphone." });
    }
  }

  function addHousehold(f: FormData) {
    const h: AgentHousehold = {
      uid: uid(), head_name: String(f.get("head_name") ?? "").trim(), locality: String(f.get("locality") ?? "").trim(), phone: String(f.get("phone") ?? "").trim() || undefined,
      members: num(f.get("members")) ?? 1, under5: num(f.get("under5")) ?? 0, pregnant: num(f.get("pregnant")) ?? 0, at: new Date().toISOString(),
    };
    if (h.head_name.length < 2 || h.locality.length < 2) { setMsg({ tone: "danger", text: "Nom du chef de ménage et localité obligatoires." }); return; }
    const q = [...read<AgentHousehold[]>(K.hh, []), h]; write(K.hh, q); setHh(q);
    const kn = [...read<AgentHousehold[]>(K.known, []), h].slice(-300); write(K.known, kn); setKnown(kn);
    setMsg({ tone: "ok", text: `Ménage ${h.head_name} enregistré sur le téléphone.` }); setTab("accueil");
  }

  function evaluate(f: FormData): { c: Conclusion; data: Record<string, unknown>; age?: number } {
    if (kind === "enfant_malade") {
      const b = (n: string) => f.get(n) === "1";
      const input = {
        ageMonths: num(f.get("age_months")) ?? 0, cough: b("cough"), coughDays: num(f.get("cough_days")), breaths: num(f.get("breaths")), chestIndrawing: b("indrawing"),
        diarrhea: b("diarrhea"), diarrheaDays: num(f.get("diarrhea_days")), blood: b("blood"), fever: b("fever"), feverDays: num(f.get("fever_days")),
        tdr: (String(f.get("tdr") || "non_fait")) as "positif" | "negatif" | "non_fait", convulsions: b("convulsions"), unableToDrink: b("unable_drink"),
        vomitsEverything: b("vomits"), lethargic: b("lethargic"), muac: num(f.get("muac")), oedema: b("oedema"),
      };
      return { c: classifyChild(input), data: { ...input, tdr: input.fever ? input.tdr : undefined }, age: input.ageMonths };
    }
    if (kind === "grossesse" || kind === "nouveau_ne") {
      const signs = f.getAll("signs").map(String);
      return { c: classifySigns(kind, signs, { ancVisits: num(f.get("anc")) }), data: { signs, anc: num(f.get("anc")) }, age: kind === "nouveau_ne" ? 0 : undefined };
    }
    return { c: { classification: kind === "relance" ? "Visite confiée faite" : "Visite du ménage", treatment: "", referred: f.get("refer") === "1", reason: f.get("refer") === "1" ? String(f.get("reason") || "Signe de danger") : null, danger: [] }, data: {} };
  }

  function addVisit(f: FormData) {
    const { c, data, age } = evaluate(f);
    const person = String(f.get("person_name") ?? "").trim();
    if (kind !== "menage" && kind !== "relance" && !person) { setMsg({ tone: "danger", text: "Nom de la personne obligatoire." }); return; }
    if (kind === "relance" && !tracing) { setMsg({ tone: "danger", text: "Choisissez la visite confiée." }); return; }
    const v: AgentVisit = {
      uid: uid(), kind, household_uid: String(f.get("household_uid") || "") || undefined, tracing_id: kind === "relance" ? tracing : undefined,
      person_name: person || road?.visits.find((x) => x.id === tracing)?.name, age_months: age ?? num(f.get("age_months")), sex: String(f.get("sex") || "") || undefined,
      data, classification: c.classification, treatment: c.treatment, referred: c.referred, referral_reason: c.reason,
      outcome: kind === "relance" ? String(f.get("outcome") || "autre") : undefined, notes: String(f.get("notes") ?? "").trim() || undefined, at: new Date().toISOString(),
    };
    const q = [...read<AgentVisit[]>(K.vis, []), v]; write(K.vis, q); setVis(q);
    if (kind === "relance" && road) { const r = { ...road, visits: road.visits.filter((x) => x.id !== tracing) }; write(K.road, r); setRoad(r); setTracing(""); }
    setResult(c);
    setMsg({ tone: c.referred ? "danger" : "ok", text: c.referred ? "RÉFÉRER EN URGENCE au centre de santé." : "Visite enregistrée sur le téléphone." });
    if (navigator.onLine) void sync();
  }

  function forget() {
    if (vis.length || hh.length) { setMsg({ tone: "danger", text: "Des saisies ne sont pas encore envoyées : synchronisez d'abord." }); return; }
    Object.values(K).forEach((k) => { try { localStorage.removeItem(k); } catch { /* rien */ } });
    setKey(null); setRoad(null); setKnown([]); setSent(0); setMsg({ tone: "ok", text: "Téléphone désactivé : données effacées." });
  }

  if (!ready) return <p className="text-sm text-muted">Chargement…</p>;
  const notice = msg && <p data-msg={msg.tone} className={`mb-3 rounded-lg border p-3 text-sm font-semibold ${msg.tone === "ok" ? "border-ok/40 bg-ok-soft" : msg.tone === "warn" ? "border-warn/40 bg-warn-soft" : "border-danger/40 bg-danger-soft"}`}>{msg.text}</p>;

  if (!key) return (
    <div data-asc-activation>
      <h1 className="mb-1 text-xl font-bold">Agent de santé communautaire</h1>
      <p className="mb-4 text-sm text-muted">Saisissez le code d&apos;activation remis par l&apos;infirmier chef de poste. Ensuite, l&apos;application fonctionne sans réseau.</p>
      {notice}
      <form action={activate} className="flex flex-col gap-3">
        <input name="key" className={`${inp} font-mono uppercase`} placeholder="ASC-XXXX-XXXX-XXXX" aria-label="Code d'activation" autoCapitalize="characters" autoComplete="off" />
        <button className={btn}>Activer ce téléphone</button>
      </form>
    </div>
  );

  const pending = hh.length + vis.length;
  return (
    <div data-asc-app>
      <div className="mb-3 flex items-start justify-between gap-2">
        <div><h1 className="text-lg font-bold">{road?.agent.name}</h1><p className="text-xs text-muted">{road?.agent.zone} · {road?.agent.clinic}</p></div>
        <span data-reseau={online ? "oui" : "non"} className={`rounded-full px-2 py-1 text-xs font-semibold ${online ? "bg-ok-soft" : "bg-warn-soft"}`}>{online ? "En ligne" : "Hors ligne"}</span>
      </div>
      {notice}
      <nav className="mb-4 grid grid-cols-3 gap-1 text-sm">
        {([["accueil", "Mes visites"], ["menage", "+ Ménage"], ["visite", "+ Visite"]] as [Tab, string][]).map(([t, l]) => (
          <button key={t} type="button" onClick={() => { setTab(t); setResult(null); }} className={`rounded-lg border px-2 py-2 ${tab === t ? "border-primary font-semibold text-primary" : "border-line"}`}>{l}</button>
        ))}
      </nav>

      {tab === "accueil" && (
        <div className="flex flex-col gap-3">
          <div className="rounded-xl border border-line bg-surface p-3 text-sm">
            <p><b data-en-attente={pending}>{pending}</b> saisie(s) en attente d&apos;envoi · {sent} déjà envoyée(s)</p>
            <button type="button" onClick={sync} className={`${btn} mt-2`}>Synchroniser</button>
            {road && <p className="mt-1 text-xs text-muted">Feuille de route du {new Date(road.at).toLocaleString("fr-FR")}</p>}
          </div>
          <h2 className="font-semibold">Visites confiées par le centre</h2>
          {(road?.visits ?? []).length === 0 && <p className="text-sm text-muted">Aucune visite confiée.</p>}
          <ul className="flex flex-col gap-2">
            {(road?.visits ?? []).map((v) => (
              <li key={v.id} data-visite-confiee={v.name} className="rounded-xl border border-line bg-surface p-3 text-sm">
                <b>{v.name}</b>{v.planned_on && <span className="text-muted"> · le {new Date(v.planned_on).toLocaleDateString("fr-FR")}</span>}
                <div className="text-muted">{v.address ?? "Adresse non renseignée"}{v.phone && <> · <a className="text-primary" href={`tel:${v.phone}`}>{v.phone}</a></>}</div>
                <button type="button" onClick={() => { setKind("relance"); setTracing(v.id); setTab("visite"); setResult(null); }} className="mt-2 rounded-lg border border-primary px-3 py-2 text-primary">Faire le compte rendu</button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={forget} className="mt-6 text-xs text-muted underline">Désactiver ce téléphone</button>
        </div>
      )}

      {tab === "menage" && (
        <form action={addHousehold} className="flex flex-col gap-2" data-form-menage>
          <input name="head_name" className={inp} placeholder="Chef de ménage" aria-label="Chef de ménage" />
          <input name="locality" className={inp} placeholder="Village / quartier" aria-label="Localité" defaultValue={road?.agent.zone} />
          <input name="phone" inputMode="tel" className={inp} placeholder="Téléphone" aria-label="Téléphone" />
          <div className="grid grid-cols-3 gap-2">
            <label className="text-xs">Personnes<input name="members" inputMode="numeric" className={inp} defaultValue="1" /></label>
            <label className="text-xs">Moins de 5 ans<input name="under5" inputMode="numeric" className={inp} defaultValue="0" /></label>
            <label className="text-xs">Femmes enceintes<input name="pregnant" inputMode="numeric" className={inp} defaultValue="0" /></label>
          </div>
          <button className={btn}>Enregistrer le ménage</button>
        </form>
      )}

      {tab === "visite" && !result && (
        <form action={addVisit} className="flex flex-col gap-2" data-form-visite>
          <select value={kind} onChange={(e) => setKind(e.target.value)} className={inp} aria-label="Type de visite">
            {Object.entries(VISIT_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          {kind === "relance" ? (
            <>
              <select value={tracing} onChange={(e) => setTracing(e.target.value)} className={inp} aria-label="Visite confiée">
                <option value="">Choisir la personne…</option>
                {(road?.visits ?? []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
              <select name="outcome" className={inp} aria-label="Résultat">{Object.entries(OUTCOME).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            </>
          ) : (
            <>
              {known.length > 0 && <select name="household_uid" className={inp} aria-label="Ménage" defaultValue=""><option value="">Ménage (facultatif)</option>{known.map((h) => <option key={h.uid} value={h.uid}>{h.head_name} — {h.locality}</option>)}</select>}
              {kind !== "menage" && <input name="person_name" className={inp} placeholder={kind === "grossesse" ? "Nom de la femme" : "Nom de l'enfant"} aria-label="Nom" />}
            </>
          )}
          {kind === "enfant_malade" && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs">Âge (mois)<input name="age_months" inputMode="numeric" className={inp} /></label>
                <label className="text-xs">Sexe<select name="sex" className={inp}><option value="">—</option><option value="F">Fille</option><option value="M">Garçon</option></select></label>
              </div>
              <fieldset className="rounded-lg border border-danger/40 p-2 text-sm"><legend className="px-1 font-semibold text-danger">Signes de danger</legend>
                {[["convulsions", "Convulsions"], ["unable_drink", "Ne peut pas boire ni téter"], ["vomits", "Vomit tout"], ["lethargic", "Léthargique / inconscient"], ["indrawing", "Tirage sous-costal"], ["oedema", "Œdèmes des deux pieds"]].map(([n, l]) =>
                  <label key={n} className="flex items-center gap-2 py-1"><input type="checkbox" name={n} value="1" /> {l}</label>)}
              </fieldset>
              <fieldset className="rounded-lg border border-line p-2 text-sm"><legend className="px-1 font-semibold">Maladie</legend>
                <label className="flex items-center gap-2 py-1"><input type="checkbox" name="fever" value="1" /> Fièvre</label>
                <div className="grid grid-cols-2 gap-2"><label className="text-xs">Depuis (jours)<input name="fever_days" inputMode="numeric" className={inp} /></label>
                  <label className="text-xs">TDR paludisme<select name="tdr" className={inp}><option value="non_fait">Non fait</option><option value="positif">Positif</option><option value="negatif">Négatif</option></select></label></div>
                <label className="flex items-center gap-2 py-1"><input type="checkbox" name="diarrhea" value="1" /> Diarrhée</label>
                <div className="grid grid-cols-2 gap-2"><label className="text-xs">Depuis (jours)<input name="diarrhea_days" inputMode="numeric" className={inp} /></label>
                  <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="blood" value="1" /> Sang dans les selles</label></div>
                <label className="flex items-center gap-2 py-1"><input type="checkbox" name="cough" value="1" /> Toux</label>
                <div className="grid grid-cols-2 gap-2"><label className="text-xs">Depuis (jours)<input name="cough_days" inputMode="numeric" className={inp} /></label>
                  <label className="text-xs">Respirations / minute<input name="breaths" inputMode="numeric" className={inp} /></label></div>
                <label className="text-xs">Périmètre brachial (mm)<input name="muac" inputMode="numeric" className={inp} /></label>
              </fieldset>
            </>
          )}
          {(kind === "grossesse" || kind === "nouveau_ne") && (
            <fieldset className="rounded-lg border border-danger/40 p-2 text-sm"><legend className="px-1 font-semibold text-danger">Signes de danger</legend>
              {Object.entries(kind === "grossesse" ? PREGNANCY_DANGER : NEWBORN_DANGER).map(([k, l]) => <label key={k} className="flex items-center gap-2 py-1"><input type="checkbox" name="signs" value={k} /> {l}</label>)}
              {kind === "grossesse" && <label className="text-xs">Consultations prénatales faites<input name="anc" inputMode="numeric" className={inp} defaultValue="0" /></label>}
            </fieldset>
          )}
          {(kind === "menage" || kind === "relance") && (
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="refer" value="1" /> Référer au centre de santé<input name="reason" className={inp} placeholder="Motif de la référence" aria-label="Motif de la référence" /></label>
          )}
          <textarea name="notes" rows={2} className={inp} placeholder="Observations" aria-label="Observations" />
          <button className={btn}>Enregistrer la visite</button>
        </form>
      )}

      {tab === "visite" && result && (
        <div data-conclusion={result.referred ? "referer" : "domicile"} className={`rounded-xl border-2 p-4 ${result.referred ? "border-danger bg-danger-soft" : "border-ok bg-ok-soft"}`}>
          <p className="font-bold">{result.classification}</p>
          {result.treatment && <p className="mt-2 text-sm">{result.treatment}</p>}
          <button type="button" onClick={() => setResult(null)} className={`${btn} mt-4`}>Nouvelle visite</button>
        </div>
      )}
    </div>
  );
}
