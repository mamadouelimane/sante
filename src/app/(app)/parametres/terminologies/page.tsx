import Link from "next/link";
import { Badge, Card, Input, Notice, Select, Stat, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { createClient } from "@/lib/supabase/server";
import { dateTimeFr } from "@/lib/format";
import { ICD_CHAPTERS } from "@/lib/icd";
import { LOINC, norm, suggestLoinc } from "@/lib/loinc";
import { ATC_GROUPS, EQ_LABEL, ICD_SNOMED, atcPath, snomedForIcd } from "@/lib/terminology";
import { fillAtc, reviewMapping } from "./actions";

export const metadata = { title: "Terminologies" };

type Hit = { system: string; code: string; label: string; extra?: string };
const SYSTEMS: Record<string, string> = { tous: "Toutes", cim: "CIM-10", loinc: "LOINC", atc: "ATC", snomed: "SNOMED CT" };
const VIEWS = [["recherche", "Recherche"], ["snomed", "Correspondances CIM-10 → SNOMED CT"], ["couverture", "Couverture du codage"]] as const;

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const vue = VIEWS.some(([v]) => v === sp.vue) ? sp.vue : "recherche";
  const supabase = await createClient();

  return (
    <div className="flex flex-col gap-6">
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      {sp.ok && <Notice tone="ok">{sp.ok === "valide" ? "Correspondance validée." : sp.ok === "rejete" ? "Correspondance rejetée : elle ne sera plus transmise." : "Décision annulée."}</Notice>}
      {sp.atc && <Notice tone="ok">{sp.atc === "0" ? "Aucun médicament à compléter depuis le catalogue national." : `${sp.atc} médicament(s) complété(s) avec leur code ATC.`}</Notice>}
      <nav className="flex flex-wrap gap-2">
        {VIEWS.map(([v, l]) => (
          <Link key={v} href={`/parametres/terminologies?vue=${v}`} className={`rounded-full px-3 py-1 text-sm font-semibold ${vue === v ? "bg-primary text-white" : "border border-line bg-surface text-muted hover:text-ink"}`}>{l}</Link>
        ))}
      </nav>
      {vue === "recherche" && <Search q={sp.q ?? ""} system={SYSTEMS[sp.s] ? sp.s : "tous"} supabase={supabase} />}
      {vue === "snomed" && <Snomed supabase={supabase} filtre={sp.f ?? ""} />}
      {vue === "couverture" && <Coverage supabase={supabase} />}
    </div>
  );
}

type Sb = Awaited<ReturnType<typeof createClient>>;

async function Search({ q, system, supabase }: { q: string; system: string; supabase: Sb }) {
  const hits: Hit[] = [];
  const t = q.trim();
  if (t.length >= 2) {
    const n = norm(t), like = `%${t.replace(/[%_,()]/g, " ")}%`, upper = t.toUpperCase();
    if (system === "tous" || system === "cim") {
      const { data } = await supabase.from("icd10").select("code, label, chapter, notifiable").or(`code.ilike.${upper}%,label.ilike.${like}`).order("code").limit(30);
      for (const r of data ?? []) {
        const s = snomedForIcd(r.code);
        hits.push({ system: "CIM-10", code: r.code, label: r.label, extra: [ICD_CHAPTERS[r.chapter], r.notifiable ? "déclaration obligatoire" : "", s ? `SNOMED ${s.sct}` : ""].filter(Boolean).join(" · ") });
      }
    }
    if (system === "tous" || system === "loinc") {
      const sug = suggestLoinc(t);
      for (const l of LOINC.filter((l) => l.code === t || norm(l.label).includes(n) || l.keys.some((k) => k.includes(n)) || l.code === sug?.code).slice(0, 30))
        hits.push({ system: "LOINC", code: l.code, label: l.label, extra: l.unit });
    }
    if (system === "tous" || system === "atc") {
      for (const [code, label] of Object.entries(ATC_GROUPS).filter(([c, l]) => c === upper || norm(l).includes(n)).slice(0, 15))
        hits.push({ system: "ATC", code, label, extra: "groupe" });
      const { data } = await supabase.from("national_drugs").select("atc, dci").not("atc", "is", null).or(`atc.ilike.${upper}%,dci.ilike.${like}`).order("atc").limit(60);
      const seen = new Set<string>();
      for (const r of data ?? []) {
        const k = `${r.atc}|${norm(r.dci)}`;
        if (seen.has(k)) continue;
        seen.add(k);
        hits.push({ system: "ATC", code: r.atc!, label: r.dci, extra: atcPath(r.atc).map((g) => g.label).join(" › ") });
      }
    }
    if (system === "tous" || system === "snomed") {
      // les libellés SNOMED sont en anglais : on cherche aussi par le libellé français de la CIM-10
      const { data: fr } = await supabase.from("icd10").select("code").in("code", ICD_SNOMED.map((m) => m.icd)).ilike("label", like);
      const viaFr = new Set((fr ?? []).map((r) => r.code));
      const seen = new Set<string>();
      for (const m of ICD_SNOMED.filter((m) => m.sct === t || norm(m.display).includes(n) || m.icd === upper || viaFr.has(m.icd))) {
        if (seen.has(m.sct)) continue;
        seen.add(m.sct);
        hits.push({ system: "SNOMED CT", code: m.sct, label: m.display, extra: `CIM-10 ${ICD_SNOMED.filter((x) => x.sct === m.sct).map((x) => x.icd).join(", ")}` });
      }
    }
  }
  return (
    <Card title="Rechercher un code">
      <form className="mb-4 flex flex-wrap gap-2" action="/parametres/terminologies">
        <input type="hidden" name="vue" value="recherche" />
        <Input name="q" defaultValue={q} placeholder="Libellé ou code : paludisme, B54, 718-7, J01CA04…" className="min-w-64 flex-1" aria-label="Recherche" />
        <Select name="s" defaultValue={system} aria-label="Terminologie">
          {Object.entries(SYSTEMS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </Select>
        <Submit>Rechercher</Submit>
      </form>
      {t.length >= 2 ? (
        <Table head={["Terminologie", "Code", "Libellé", "Détail"]} empty="Aucun code trouvé.">
          {hits.map((h) => (
            <tr key={`${h.system}-${h.code}-${h.label}`} data-terminologie={h.system}>
              <Td><Badge tone={h.system === "CIM-10" ? "info" : h.system === "SNOMED CT" ? "ok" : "neutral"}>{h.system}</Badge></Td>
              <Td className="font-mono">{h.code}</Td><Td>{h.label}</Td><Td className="text-xs text-muted">{h.extra}</Td>
            </tr>
          ))}
        </Table>
      ) : (
        <p className="text-sm text-muted">
          CIM-10 : liste des diagnostics de l&apos;établissement · LOINC : {LOINC.length} examens de biologie · ATC : catalogue national des médicaments ·
          SNOMED CT : {new Set(ICD_SNOMED.map((m) => m.sct)).size} concepts reliés à la CIM-10. Ces codes sont ceux transmis par l&apos;API FHIR
          (opérations CodeSystem/$lookup et ConceptMap/$translate).
        </p>
      )}
    </Card>
  );
}

async function Snomed({ supabase, filtre }: { supabase: Sb; filtre: string }) {
  const { data: reviews } = await supabase.from("terminology_reviews").select("source_code, status, note, reviewed_at, reviewer:profiles!terminology_reviews_reviewed_by_fkey(full_name)").eq("system", "snomed");
  type R = { source_code: string; status: string; note: string | null; reviewed_at: string; reviewer: { full_name: string } | null };
  const by = new Map(((reviews ?? []) as unknown as R[]).map((r) => [r.source_code, r]));
  const { data: icd } = await supabase.from("icd10").select("code, label").in("code", ICD_SNOMED.map((m) => m.icd));
  const label = new Map((icd ?? []).map((r) => [r.code, r.label]));
  const rows = ICD_SNOMED.filter((m) => !filtre || (filtre === "a_revoir" ? !by.has(m.icd) : by.get(m.icd)?.status === filtre));
  const count = (s: string) => ICD_SNOMED.filter((m) => by.get(m.icd)?.status === s).length;
  return (
    <Card title="Correspondances CIM-10 → SNOMED CT">
      <Notice tone="info">
        Sous-ensemble livré avec l&apos;application pour les diagnostics les plus fréquents. Le médecin responsable de l&apos;information médicale valide
        chaque correspondance ; une correspondance <b>rejetée</b> n&apos;est plus transmise dans les échanges FHIR. L&apos;usage de SNOMED CT en production suppose
        la licence correspondante.
      </Notice>
      <div className="my-3 flex flex-wrap gap-2 text-sm">
        {[["", `Toutes (${ICD_SNOMED.length})`], ["a_revoir", `À revoir (${ICD_SNOMED.length - by.size})`], ["valide", `Validées (${count("valide")})`], ["rejete", `Rejetées (${count("rejete")})`]].map(([f, l]) => (
          <Link key={f} href={`/parametres/terminologies?vue=snomed${f ? `&f=${f}` : ""}`} className={`rounded px-2 py-1 ${filtre === f ? "bg-primary/10 font-semibold text-primary" : "text-muted hover:text-ink"}`}>{l}</Link>
        ))}
      </div>
      <Table head={["CIM-10", "SNOMED CT", "Relation", "Décision", ""]} empty="Aucune correspondance.">
        {rows.map((m) => {
          const r = by.get(m.icd);
          return (
            <tr key={m.icd} id={m.icd} data-icd={m.icd}>
              <Td><span className="font-mono">{m.icd}</span> <span className="text-sm">{label.get(m.icd) ?? ""}</span></Td>
              <Td><span className="font-mono">{m.sct}</span> <span className="text-sm text-muted">{m.display}</span></Td>
              <Td className="text-xs">{EQ_LABEL[m.eq]}</Td>
              <Td>
                {r ? <Badge tone={r.status === "valide" ? "ok" : "danger"}>{r.status === "valide" ? "Validée" : "Rejetée"}</Badge> : <Badge tone="neutral">À revoir</Badge>}
                {r && <div className="mt-1 text-xs text-muted">{r.reviewer?.full_name ?? ""} · {dateTimeFr(r.reviewed_at)}{r.note ? ` · ${r.note}` : ""}</div>}
              </Td>
              <Td>
                <form className="flex flex-wrap items-center gap-1">
                  {r?.status !== "valide" && <Submit formAction={reviewMapping.bind(null, m.icd, "valide")} variant="secondary" className="px-2 py-1 text-xs">Valider</Submit>}
                  {r?.status !== "rejete" && <>
                    <Input name="note" placeholder="Motif du rejet" className="w-36 py-1 text-xs" aria-label={`Motif ${m.icd}`} />
                    <Submit formAction={reviewMapping.bind(null, m.icd, "rejete")} variant="secondary" className="px-2 py-1 text-xs">Rejeter</Submit>
                  </>}
                  {r && <Submit formAction={reviewMapping.bind(null, m.icd, "annuler")} variant="ghost" className="px-2 py-1 text-xs">Annuler</Submit>}
                </form>
              </Td>
            </tr>
          );
        })}
      </Table>
    </Card>
  );
}

async function Coverage({ supabase }: { supabase: Sb }) {
  const since = new Date(Date.now() - 365 * 86400000).toISOString();
  const [{ data: drugs }, { data: tests }, { data: dx }, { data: rej }] = await Promise.all([
    supabase.from("drugs").select("id, dci, strength, form, atc, national_code").eq("active", true).order("dci").limit(5000),
    supabase.from("lab_tests").select("id, name, parameters").eq("active", true).limit(2000),
    supabase.from("diagnoses").select("code").gte("created_at", since).neq("status", "errone").limit(20000),
    supabase.from("terminology_reviews").select("source_code").eq("system", "snomed").eq("status", "rejete"),
  ]);
  const d = drugs ?? [];
  const noAtc = d.filter((x) => !x.atc);
  type P = { name: string; loinc?: string };
  const params = (tests ?? []).flatMap((t) => ((t.parameters ?? []) as P[]).map((p) => ({ test: t.name as string, ...p })));
  const noLoinc = params.filter((p) => !p.loinc);
  const rejected = new Set((rej ?? []).map((r) => r.source_code));
  const codes = (dx ?? []).map((r) => r.code as string);
  const ok = (c: string) => { const m = snomedForIcd(c); return !!m && !rejected.has(m.icd); };
  const mapped = codes.filter(ok);
  const missing = new Map<string, number>();
  for (const c of codes) if (!ok(c)) missing.set(c, (missing.get(c) ?? 0) + 1);
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Médicaments avec code ATC" value={pct(d.length - noAtc.length, d.length)} hint={`${d.length - noAtc.length} sur ${d.length}`} />
        <Stat label="Paramètres biologiques avec code LOINC" value={pct(params.length - noLoinc.length, params.length)} hint={`${params.length - noLoinc.length} sur ${params.length}`} />
        <Stat label="Diagnostics (12 mois) avec équivalent SNOMED" value={pct(mapped.length, codes.length)} hint={`${mapped.length} sur ${codes.length} ; tous sont codés en CIM-10`} />
      </div>
      <Card title={`Médicaments sans code ATC (${noAtc.length})`} actions={noAtc.length ? <form action={fillAtc}><Submit variant="secondary" pendingText="Recherche…">Compléter depuis le catalogue national</Submit></form> : null}>
        <Table head={["Médicament", "Code national"]} empty="Tous les médicaments actifs ont un code ATC.">
          {noAtc.slice(0, 50).map((x) => <tr key={x.id} data-sans-atc={x.dci}><Td>{x.dci} {x.strength ?? ""} {x.form ?? ""}</Td><Td className="font-mono text-xs">{x.national_code ?? "—"}</Td></tr>)}
        </Table>
        {noAtc.length > 50 && <p className="mt-2 text-xs text-muted">… et {noAtc.length - 50} autres.</p>}
      </Card>
      <Card title={`Paramètres biologiques sans code LOINC (${noLoinc.length})`}>
        <p className="mb-2 text-sm text-muted">Le code se saisit dans <Link className="text-primary underline" href="/parametres/examens">Paramètres › Examens labo</Link> ; une suggestion est proposée ici.</p>
        <Table head={["Examen", "Paramètre", "Suggestion"]} empty="Tous les paramètres sont codés.">
          {noLoinc.slice(0, 50).map((p, i) => { const s = suggestLoinc(p.name, p.test); return <tr key={i}><Td>{p.test}</Td><Td>{p.name}</Td><Td className="text-xs">{s ? <><span className="font-mono">{s.code}</span> {s.label}</> : "—"}</Td></tr>; })}
        </Table>
      </Card>
      <Card title="Diagnostics fréquents sans équivalent SNOMED">
        <Table head={["CIM-10", "Nombre (12 mois)"]} empty="Aucun.">
          {[...missing.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([c, n]) => <tr key={c}><Td className="font-mono">{c}</Td><Td>{n}</Td></tr>)}
        </Table>
      </Card>
    </>
  );
}
