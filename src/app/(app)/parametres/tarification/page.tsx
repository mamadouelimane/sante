import Link from "next/link";
import { Badge, Button, Card, Field, Input, Notice, Select, Table, Td } from "@/components/ui";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { dateFr, fcfa } from "@/lib/format";
import { LAB_CATEGORY, LEVEL, SURCHARGE, VISIT_TYPE } from "@/lib/tariffs";
import { addHoliday, deleteConsultationRule, removeHoliday, saveBedCategories, saveCatalog, saveConsultationRule, saveLetters, saveLevels, saveRoomCategory, saveSettings, saveWardPrices } from "./actions";

export const metadata = { title: "Tarification" };
const VUES = [["consultations", "Consultations"], ["praticiens", "Praticiens"], ["analyses", "Analyses"], ["imagerie", "Imagerie"], ["actes", "Actes et soins"], ["hospitalisation", "Hospitalisation"], ["lits", "Catégories des lits"], ["majorations", "Majorations et options"], ["lettres", "Lettres clés"], ["simulateur", "Simulateur"]] as const;
type L = { letter: string; label: string; value: number };
type Item = { id: string; name: string; price: number; key_letter: string | null; coefficient: number | null; category?: string; modality?: string };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await requireRole(["admin"]);
  const sp = await searchParams;
  const vue = VUES.some(([k]) => k === sp.vue) ? sp.vue : "consultations";
  const supabase = await createClient();
  const { data: lt } = await supabase.from("tariff_key_letters").select("letter, label, value").order("letter");
  const letters = (lt ?? []) as L[];
  const LV = new Map(letters.map((l) => [l.letter, l.value]));
  const unset = letters.filter((l) => l.value === 0);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2 print:hidden">{VUES.map(([k, l]) => <Link key={k} href={`?vue=${k}`} className={`rounded-full border px-3 py-1 text-sm ${vue === k ? "border-primary bg-primary text-white" : "border-line"}`}>{l}</Link>)}</div>
      {sp.ok && <Notice tone="ok">Tarifs enregistrés.</Notice>}
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <Notice tone="info">Les tarifs sont ceux de votre établissement. Pour un établissement public ou conventionné, reportez les valeurs de l’arrêté ou de la convention en vigueur : aucune valeur officielle n’est préremplie.</Notice>
      {vue === "consultations" && <Consultations />}
      {vue === "praticiens" && <Praticiens />}
      {vue === "analyses" && <Catalog table="lab_tests" vue="analyses" title="Analyses de biologie" letter="B" />}
      {vue === "imagerie" && <Catalog table="imaging_exams" vue="imagerie" title="Examens d’imagerie" letter="Z" />}
      {vue === "actes" && <Catalog table="billable_acts" vue="actes" title="Actes et soins" letter="K" />}
      {vue === "hospitalisation" && <Hospitalisation />}
      {vue === "lits" && <Lits />}
      {vue === "majorations" && <Majorations />}
      {vue === "lettres" && <Lettres />}
      {vue === "simulateur" && <Simulateur />}
    </div>
  );

  function LetterSelect({ name, value }: { name: string; value?: string | null }) {
    return <Select name={name} defaultValue={value ?? ""} className="py-1"><option value="">Prix fixe</option>{letters.map((l) => <option key={l.letter} value={l.letter}>{l.letter}{l.value ? ` (${l.value})` : " (à renseigner)"}</option>)}</Select>;
  }

  async function Consultations() {
    const [{ data: rules }, { data: deps }, { data: docs }] = await Promise.all([
      supabase.from("consultation_tariffs").select("id, visit_type, department_id, level, doctor_id, price, key_letter, coefficient, department:departments(name), doctor:profiles(full_name)").order("visit_type"),
      supabase.from("departments").select("id, name").order("name"),
      supabase.from("profiles").select("id, full_name").in("role", ["medecin"]).eq("active", true).order("full_name"),
    ]);
    type R = { id: string; visit_type: string; department_id: string | null; level: string | null; doctor_id: string | null; price: number | null; key_letter: string | null; coefficient: number | null; department: { name: string } | null; doctor: { full_name: string } | null };
    const rs = (rules ?? []) as unknown as R[];
    const generic = new Map(rs.filter((r) => !r.department_id && !r.doctor_id).map((r) => [`${r.visit_type}:${r.level ?? ""}`, r]));
    const amount = (r?: R) => (!r ? null : r.price ?? Math.round(Number(r.coefficient) * (LV.get(r.key_letter ?? "") ?? 0)));
    const show = (r?: R) => (!r ? <span className="text-muted">—</span> : <span data-rule-amount={amount(r)}>{fcfa(amount(r) ?? 0)}{r.key_letter && <span className="block text-xs text-muted">{r.key_letter} {String(r.coefficient).replace(".", ",")}</span>}</span>);
    return (
      <>
        <Card title="Grille générale (tous services)">
          <Table head={["Type de consultation", "Tous praticiens", ...Object.values(LEVEL)]}>
            {Object.entries(VISIT_TYPE).map(([t, label]) => (
              <tr key={t} data-grid={t}><Td className="font-semibold">{label}</Td><Td>{show(generic.get(`${t}:`))}</Td>{Object.keys(LEVEL).map((lv) => <Td key={lv}>{show(generic.get(`${t}:${lv}`))}</Td>)}</tr>))}
          </Table>
          <p className="mt-2 text-xs text-muted">Ordre d’application : tarif du praticien dans la grille, puis du service (spécialité), puis du niveau, puis la ligne « tous praticiens » ; à défaut, le tarif propre du praticien (onglet Praticiens).</p>
        </Card>
        <Card title="Tarifs particuliers (par service ou par praticien)">
          <Table head={["Type", "Service", "Niveau", "Praticien", "Tarif", ""]} empty="Aucun tarif particulier.">
            {rs.filter((r) => r.department_id || r.doctor_id).map((r) => (
              <tr key={r.id} data-special={r.visit_type}><Td>{VISIT_TYPE[r.visit_type]}</Td><Td>{r.department?.name ?? "Tous"}</Td><Td>{r.level ? LEVEL[r.level] : "Tous"}</Td><Td>{r.doctor?.full_name ?? "Tous"}</Td><Td>{show(r)}</Td>
                <Td><form action={deleteConsultationRule.bind(null, r.id)}><Button variant="ghost" className="px-2 py-0.5 text-xs">Supprimer</Button></form></Td></tr>))}
          </Table>
        </Card>
        <Card title="Définir un tarif de consultation">
          <form action={saveConsultationRule} className="grid gap-3 sm:grid-cols-4" data-rule-form>
            <Field label="Type"><Select name="visit_type">{Object.entries(VISIT_TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Service (spécialité)"><Select name="department_id" defaultValue=""><option value="">Tous les services</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
            <Field label="Niveau du praticien"><Select name="level" defaultValue=""><option value="">Tous</option>{Object.entries(LEVEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            <Field label="Praticien"><Select name="doctor_id" defaultValue=""><option value="">Tous</option>{(docs ?? []).map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}</Select></Field>
            <Field label="Mode"><Select name="mode"><option value="prix">Prix fixe</option><option value="lettre">Lettre clé × coefficient</option></Select></Field>
            <Field label="Prix (FCFA)"><Input name="price" type="number" min={0} step={500} /></Field>
            <Field label="Lettre clé"><Select name="key_letter" defaultValue=""><option value="">—</option>{letters.map((l) => <option key={l.letter} value={l.letter}>{l.letter} — {l.label}</option>)}</Select></Field>
            <Field label="Coefficient"><Input name="coefficient" inputMode="decimal" placeholder="1 ou 1,5" /></Field>
            <div className="sm:col-span-4"><Button>Enregistrer ce tarif</Button></div>
          </form>
        </Card>
      </>
    );
  }

  async function Praticiens() {
    const { data } = await supabase.from("profiles").select("id, full_name, specialty, practitioner_level, consultation_fee, department:departments!profiles_department_id_fkey(name)").eq("role", "medecin").eq("active", true).order("full_name");
    type D = { id: string; full_name: string; specialty: string | null; practitioner_level: string | null; consultation_fee: number; department: { name: string } | null };
    return (
      <Card title="Niveau et tarif propre des praticiens">
        <form action={saveLevels} data-levels>
          <Table head={["Praticien", "Service", "Spécialité", "Niveau", "Tarif propre (si aucune grille)"]}>
            {((data ?? []) as unknown as D[]).map((d) => (
              <tr key={d.id} data-doctor={d.full_name}><Td>{d.full_name}<input type="hidden" name="id" value={d.id} /></Td><Td className="text-sm">{d.department?.name ?? "—"}</Td><Td className="text-sm">{d.specialty ?? "—"}</Td>
                <Td><Select name={`level_${d.id}`} defaultValue={d.practitioner_level ?? ""} className="py-1"><option value="">Non précisé</option>{Object.entries(LEVEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Td>
                <Td><Input name={`fee_${d.id}`} type="number" min={0} step={500} defaultValue={d.consultation_fee} className="w-32 py-1" /></Td></tr>))}
          </Table>
          <div className="mt-3"><Button>Enregistrer</Button></div>
        </form>
      </Card>
    );
  }

  async function Catalog({ table, vue, title, letter }: { table: "lab_tests" | "imaging_exams" | "billable_acts" | "services"; vue: string; title: string; letter: string }) {
    const cols = table === "lab_tests" ? "id, name, price, key_letter, coefficient, category" : table === "imaging_exams" ? "id, name, price, key_letter, coefficient, modality" : table === "billable_acts" ? "id, name:label, price, key_letter, coefficient, category" : "id, name, price, key_letter, coefficient";
    let q = supabase.from(table).select(cols).eq("active", true).order(table === "billable_acts" ? "label" : "name");
    if (table === "lab_tests" && sp.famille) q = q.eq("category", sp.famille);
    const { data } = await q;
    const items = (data ?? []) as unknown as Item[];
    const groups = table === "lab_tests" ? Object.entries(LAB_CATEGORY).map(([k, l]) => [k, l, items.filter((i) => i.category === k)] as const).filter((g) => g[2].length)
      : [[null, title, items] as const];
    return (
      <Card title={title}>
        {table === "lab_tests" && <div className="mb-3 flex flex-wrap gap-2 text-sm"><Link href="?vue=analyses" className={!sp.famille ? "font-bold text-primary" : "text-muted"}>Toutes</Link>{Object.entries(LAB_CATEGORY).map(([k, l]) => <Link key={k} href={`?vue=analyses&famille=${k}`} className={sp.famille === k ? "font-bold text-primary" : "text-muted"}>{l}</Link>)}</div>}
        <p className="mb-3 text-xs text-muted">Prix fixe, ou lettre clé (habituellement {letter}) × coefficient : le prix suit alors toute révision de la lettre. {LV.get(letter) ? `Valeur actuelle de ${letter} : ${fcfa(LV.get(letter)!)}.` : `La lettre ${letter} n’a pas encore de valeur (onglet Lettres clés).`}</p>
        <form action={saveCatalog.bind(null, table, vue)} data-catalog={table}>
          {groups.map(([k, label, rows]) => (
            <div key={k ?? "all"} className="mb-4">
              {table === "lab_tests" && <h3 className="mb-1 font-semibold">{label} <span className="text-sm font-normal text-muted">({rows.length})</span></h3>}
              <Table head={["Désignation", ...(table === "lab_tests" ? ["Famille"] : table === "imaging_exams" ? ["Modalité"] : []), "Prix fixe", "Lettre", "Coefficient", "Prix appliqué"]}>
                {rows.map((i) => (
                  <tr key={i.id} data-item={i.name}>
                    <Td>{i.name}<input type="hidden" name="id" value={i.id} /></Td>
                    {table === "lab_tests" && <Td><Select name={`cat_${i.id}`} defaultValue={i.category} className="py-1 text-sm">{Object.entries(LAB_CATEGORY).map(([c, l]) => <option key={c} value={c}>{l}</option>)}</Select></Td>}
                    {table === "imaging_exams" && <Td className="text-sm">{i.modality}</Td>}
                    <Td><Input name={`price_${i.id}`} type="number" min={0} step={50} defaultValue={i.price} className="w-28 py-1" disabled={!!i.key_letter} /></Td>
                    <Td><LetterSelect name={`letter_${i.id}`} value={i.key_letter} /></Td>
                    <Td><Input name={`coef_${i.id}`} inputMode="decimal" defaultValue={i.coefficient ?? ""} className="w-20 py-1" /></Td>
                    <Td className="tabular-nums font-semibold" data-price={i.price}>{fcfa(i.price)}{i.key_letter && !LV.get(i.key_letter) && <Badge tone="warn">lettre à renseigner</Badge>}</Td>
                  </tr>))}
              </Table>
            </div>))}
          <div className="flex flex-wrap items-end gap-3 border-t border-line pt-3">
            <Field label="Revaloriser les prix fixes de (%)" hint="ex. 10 ou −5, arrondi à 50 FCFA"><Input name="bulk_pct" type="number" min={-50} max={100} className="w-28" /></Field>
            {table === "lab_tests" && <Field label="… pour la famille"><Select name="bulk_cat" defaultValue={sp.famille ?? ""}><option value="">Toutes</option>{Object.entries(LAB_CATEGORY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>}
            <Button>Enregistrer</Button>
          </div>
        </form>
      </Card>
    );
  }


  async function Hospitalisation() {
    const [{ data: cats }, { data: wards }, { data: wp }, { data: st }] = await Promise.all([
      supabase.from("room_categories").select("*").order("rank").order("name"),
      supabase.from("wards").select("id, name, kind, daily_rate").eq("active", true).order("name"),
      supabase.from("ward_category_prices").select("ward_id, category_id, daily_price"),
      supabase.from("tariff_settings").select("stay_count, admission_fee").maybeSingle(),
    ]);
    type Cat = { id: string; name: string; rank: number; is_reference: boolean; daily_price: number | null; key_letter: string | null; coefficient: number | null; companion_price: number; description: string | null; active: boolean };
    const cs = (cats ?? []) as Cat[];
    const P = new Map((wp ?? []).map((x) => [`${x.ward_id}:${x.category_id}`, x.daily_price]));
    const catPrice = (c: Cat) => (c.key_letter && c.coefficient ? Math.round(Number(c.coefficient) * (LV.get(c.key_letter) ?? 0)) : c.daily_price ?? 0);
    const CatForm = ({ c }: { c?: Cat }) => (
      <form action={saveRoomCategory} className="grid gap-2 sm:grid-cols-8" data-cat-form={c?.name ?? "nouvelle"}>
        {c && <input type="hidden" name="id" value={c.id} />}
        <Field label="Catégorie" className="sm:col-span-2"><Input name="name" required defaultValue={c?.name} placeholder="Chambre individuelle" /></Field>
        <Field label="Rang"><Input name="rank" type="number" min={1} max={5} defaultValue={c?.rank ?? cs.length + 1} /></Field>
        <Field label="Prix de journée"><Input name="daily_price" type="number" min={0} step={500} defaultValue={c?.daily_price ?? ""} /></Field>
        <Field label="ou lettre"><LetterSelect name="key_letter" value={c?.key_letter} /></Field>
        <Field label="× coef."><Input name="coefficient" inputMode="decimal" defaultValue={c?.coefficient ?? ""} /></Field>
        <Field label="Lit accompagnant / jour"><Input name="companion_price" type="number" min={0} step={500} defaultValue={c?.companion_price ?? 0} /></Field>
        <div className="flex flex-col justify-end gap-1"><label className="text-xs"><input type="checkbox" name="is_reference" defaultChecked={c?.is_reference} /> Référence</label><Button variant="secondary" className="py-1">{c ? "Modifier" : "Ajouter"}</Button></div>
      </form>);
    return (
      <>
        <Card title="Catégories de chambres et de lits">
          <div className="flex flex-col gap-4">
            {cs.map((c) => <div key={c.id} className="border-b border-line pb-3"><p className="mb-1 text-sm"><b>{c.name}</b> — {fcfa(catPrice(c))} par jour{c.is_reference && <Badge tone="info">référence de prise en charge</Badge>}</p><CatForm c={c} /></div>)}
            {cs.length < 5 && <CatForm />}
          </div>
          <p className="mt-3 text-xs text-muted">Exemple : salle commune (référence), chambre à deux lits, chambre individuelle. Pour un patient pris en charge, l’organisme paie la journée au prix de la catégorie de référence ; l’écart est facturé en « supplément de confort », à la charge du patient sauf si la convention le couvre (Organismes payeurs › Convention).</p>
        </Card>
        <Card title="Prix de journée par unité et par catégorie">
          <form action={saveWardPrices} data-ward-prices>
            <Table head={["Unité", "Prix de l’unité (sans catégorie)", ...cs.map((c) => c.name)]} empty="Aucune unité active.">
              {(wards ?? []).map((w) => (
                <tr key={w.id} data-ward={w.name}><Td className="font-semibold">{w.name}</Td><Td className="tabular-nums">{fcfa(w.daily_rate)}</Td>
                  {cs.map((c) => { const k = `${w.id}:${c.id}`; return <Td key={c.id}><input type="hidden" name="cell" value={k} /><Input name={`p_${k}`} type="number" min={0} step={500} defaultValue={P.get(k) ?? ""} placeholder={String(catPrice(c))} className="w-28 py-1" /></Td>; })}</tr>))}
            </Table>
            <p className="mt-2 text-xs text-muted">Case vide : prix général de la catégorie (affiché en grisé). Utile pour la réanimation, la néonatologie ou la maternité, plus chères à catégorie égale.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <Field label="Décompte des journées"><Select name="stay_count" defaultValue={st?.stay_count ?? "h24"}><option value="h24">Par période de 24 h entamée</option><option value="nuitees">Par nuitée (jour de sortie non compté, 1 jour minimum)</option><option value="jours">Par jour calendaire (entrée et sortie comptées)</option></Select></Field>
              <Field label="Forfait d’admission (par séjour)"><Input name="admission_fee" type="number" min={0} step={500} defaultValue={st?.admission_fee ?? 0} /></Field>
              <div className="flex items-end"><Button>Enregistrer</Button></div>
            </div>
          </form>
        </Card>
      </>
    );
  }

  async function Lits() {
    const [{ data: cats }, { data: wards }, { data: beds }] = await Promise.all([
      supabase.from("room_categories").select("id, name").eq("active", true).order("rank"),
      supabase.from("wards").select("id, name").eq("active", true).order("name"),
      supabase.from("beds").select("id, ward_id, number, room, category_id").order("number"),
    ]);
    if (!(cats ?? []).length) return <Notice tone="info">Créez d’abord les catégories (onglet Hospitalisation).</Notice>;
    return (
      <Card title="Catégorie de chaque lit">
        <form action={saveBedCategories} data-bed-cats>
          {(wards ?? []).map((w) => {
            const bs = (beds ?? []).filter((b) => b.ward_id === w.id);
            if (!bs.length) return null;
            return (
              <div key={w.id} className="mb-4"><h3 className="mb-1 font-semibold">{w.name}</h3>
                <div className="flex flex-wrap gap-2">{bs.map((b) => (
                  <label key={b.id} className="flex items-center gap-1 rounded border border-line px-2 py-1 text-sm" data-bed={b.number}>
                    <input type="hidden" name="bed" value={b.id} />{b.number}{b.room ? ` (${b.room})` : ""}
                    <select name={`cat_${b.id}`} defaultValue={b.category_id ?? ""} className="rounded border border-line px-1 text-xs"><option value="">—</option>{(cats ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
                  </label>))}</div>
              </div>);
          })}
          <Button>Enregistrer</Button>
        </form>
        <p className="mt-2 text-xs text-muted">Un lit sans catégorie est facturé au prix de journée de son unité. Le changement de catégorie s’applique aussi aux séjours en cours sur ce lit.</p>
      </Card>
    );
  }

  async function Majorations() {
    const [{ data: st }, { data: sur }, { data: hol }] = await Promise.all([
      supabase.from("tariff_settings").select("*").maybeSingle(),
      supabase.from("tariff_surcharges").select("applies_to, kind, percent, amount"),
      supabase.from("public_holidays").select("day, label").gte("day", `${new Date().getFullYear()}-01-01`).order("day"),
    ]);
    const S = new Map((sur ?? []).map((s) => [`${s.applies_to}_${s.kind}`, s]));
    return (
      <>
        <Card title="Majorations et options">
          <form action={saveSettings} className="flex flex-col gap-4" data-settings>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="consult_billing" defaultChecked={!!st?.consult_billing_since} /> Facturer automatiquement les consultations terminées au tarif de la grille (elles apparaissent dans « À facturer »){st?.consult_billing_since && <span className="text-xs text-muted"> — depuis le {dateFr(st.consult_billing_since)}</span>}</label>
            <div className="grid gap-3 sm:grid-cols-4">
              <Field label="Contrôle gratuit dans les (jours)" hint="0 : contrôle payant"><Input name="control_free_days" type="number" min={0} max={90} defaultValue={st?.control_free_days ?? 0} /></Field>
              <Field label="Nuit à partir de (h)"><Input name="night_from" type="number" min={0} max={23} defaultValue={st?.night_from ?? 20} /></Field>
              <Field label="Jusqu’à (h)"><Input name="night_until" type="number" min={0} max={23} defaultValue={st?.night_until ?? 7} /></Field>
              <Field label="Frais de prélèvement par demande d’analyses"><Input name="sampling_fee" type="number" min={0} step={100} defaultValue={st?.sampling_fee ?? 0} /></Field>
            </div>
            <Table head={["Majoration", "Consultations : %", "+ montant fixe", "Analyses et imagerie : %", "+ montant fixe"]}>
              {Object.entries(SURCHARGE).map(([k, l]) => (
                <tr key={k}><Td className="font-semibold">{l}</Td>
                  {k === "urgence" ? <><Td className="text-xs text-muted" colSpan={2}>tarif « consultation d’urgence » de la grille</Td></>
                    : <><Td><Input name={`pct_consultation_${k}`} type="number" min={0} max={300} defaultValue={S.get(`consultation_${k}`)?.percent ?? 0} className="w-20 py-1" /></Td><Td><Input name={`amt_consultation_${k}`} type="number" min={0} defaultValue={S.get(`consultation_${k}`)?.amount ?? 0} className="w-28 py-1" /></Td></>}
                  <Td><Input name={`pct_examen_${k}`} type="number" min={0} max={300} defaultValue={S.get(`examen_${k}`)?.percent ?? 0} className="w-20 py-1" /></Td><Td><Input name={`amt_examen_${k}`} type="number" min={0} defaultValue={S.get(`examen_${k}`)?.amount ?? 0} className="w-28 py-1" /></Td></tr>))}
            </Table>
            <p className="text-xs text-muted">Les majorations ne se cumulent pas : la plus forte s’applique. Pour les analyses et l’imagerie, seule la majoration d’urgence est appliquée (demande marquée urgente).</p>
            <div><Button>Enregistrer</Button></div>
          </form>
        </Card>
        <Card title="Jours fériés">
          <ul className="mb-3 flex flex-col gap-1 text-sm" data-holidays>{(hol ?? []).map((h) => <li key={h.day} className="flex items-center gap-2">{dateFr(h.day)} — {h.label}<form action={removeHoliday.bind(null, h.day)}><Button variant="ghost" className="px-2 py-0 text-xs">Retirer</Button></form></li>)}</ul>
          <form action={addHoliday} className="flex flex-wrap items-end gap-2"><Field label="Date"><Input name="day" type="date" required /></Field><Field label="Libellé"><Input name="label" required placeholder="Tabaski" /></Field><Button variant="secondary">Ajouter</Button></form>
          <p className="mt-2 text-xs text-muted">Les fêtes religieuses changent de date chaque année : saisissez-les selon le calendrier officiel publié.</p>
        </Card>
      </>
    );
  }

  function Lettres() {
    return (
      <Card title="Lettres clés">
        <form action={saveLetters} data-letters>
          <Table head={["Lettre", "Intitulé", "Valeur (FCFA)"]}>
            {letters.map((l) => (
              <tr key={l.letter} data-letter={l.letter}><Td className="font-mono font-bold">{l.letter}<input type="hidden" name="letter" value={l.letter} /></Td>
                <Td><Input name={`label_${l.letter}`} defaultValue={l.label} className="py-1" /></Td>
                <Td><Input name={`value_${l.letter}`} type="number" min={0} defaultValue={l.value} className="w-32 py-1" />{l.value === 0 && <Badge tone="warn">à renseigner</Badge>}</Td></tr>))}
            <tr><Td><Input name="new_letter" placeholder="KE" className="w-20 py-1 font-mono uppercase" /></Td><Td><Input name="new_label" placeholder="Nouvelle lettre" className="py-1" /></Td><Td><Input name="new_value" type="number" min={0} className="w-32 py-1" /></Td></tr>
          </Table>
          <div className="mt-3"><Button>Enregistrer</Button></div>
        </form>
        {unset.length > 0 && <p className="mt-2 text-xs text-muted">Une lettre sans valeur ne modifie aucun prix ; dès que vous la renseignez, tous les éléments tarifés avec elle sont recalculés.</p>}
      </Card>
    );
  }

  async function Simulateur() {
    const [{ data: deps }, { data: docs }] = await Promise.all([
      supabase.from("departments").select("id, name").order("name"),
      supabase.from("profiles").select("id, full_name").eq("role", "medecin").eq("active", true).order("full_name"),
    ]);
    const at = sp.quand ? new Date(sp.quand) : new Date();
    const res = sp.type ? (await supabase.rpc("consultation_quote", { p_clinic: staff.clinic_id, p_department: sp.service || null, p_doctor: sp.medecin || null, p_type: sp.type, p_at: at.toISOString() })).data as { base: number; total: number; label: string; source: string; surcharge: string | null; surcharge_amount: number } | null : null;
    return (
      <Card title="Simuler le tarif d’une consultation">
        <form className="grid gap-3 sm:grid-cols-5">
          <input type="hidden" name="vue" value="simulateur" />
          <Field label="Type"><Select name="type" defaultValue={sp.type ?? "premiere"}>{Object.entries(VISIT_TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Service"><Select name="service" defaultValue={sp.service ?? ""}><option value="">—</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
          <Field label="Praticien"><Select name="medecin" defaultValue={sp.medecin ?? ""}><option value="">—</option>{(docs ?? []).map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}</Select></Field>
          <Field label="Date et heure"><Input name="quand" type="datetime-local" defaultValue={sp.quand ?? ""} /></Field>
          <div className="flex items-end"><Button variant="secondary">Calculer</Button></div>
        </form>
        {res && (
          <div className="mt-4 rounded-lg bg-bg p-4 text-sm" data-simulation={res.total}>
            <p className="text-lg font-bold">{fcfa(res.total)}</p>
            <p>{res.label} — tarif de base {fcfa(res.base)} ({res.source === "grille" ? "grille" : res.source === "praticien" ? "tarif propre du praticien" : "aucun tarif défini"}){res.surcharge ? `, majoration ${SURCHARGE[res.surcharge]} ${fcfa(res.surcharge_amount)}` : ""}.</p>
          </div>)}
      </Card>
    );
  }
}
