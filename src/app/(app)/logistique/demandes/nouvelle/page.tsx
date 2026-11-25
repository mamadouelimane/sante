import { Button, Card, Field, Input, Notice, PageHeader, Select, Textarea } from "@/components/ui";
import { can, getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { CATEGORY, STORE_KEEPERS, qty } from "@/lib/store";
import { StoreNav } from "../../nav";
import { submitRequisition } from "../../actions";

export const metadata = { title: "Demande au magasin" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const staff = await getStaff();
  const sp = await searchParams;
  const supabase = await createClient();
  const [{ data: arts }, { data: stock }, { data: deps }, { data: stores }, { data: me }] = await Promise.all([
    supabase.from("articles").select("id, code, name, category, unit").eq("active", true).order("category").order("name"),
    supabase.from("store_stock").select("article_id, quantity"),
    supabase.from("departments").select("id, name").eq("active", true).order("name"),
    supabase.from("stores").select("id, name, kind").eq("active", true).order("kind", { ascending: false }).order("name"),
    supabase.from("profiles").select("department_id").eq("id", staff.id).maybeSingle(),
  ]);
  const avail = new Map<string, number>();
  for (const s of stock ?? []) avail.set(s.article_id, (avail.get(s.article_id) ?? 0) + Number(s.quantity));
  const byCat = Object.keys(CATEGORY).map((c) => [c, (arts ?? []).filter((a) => a.category === c)] as const).filter(([, l]) => l.length);
  return (
    <>
      <PageHeader title="Demande au magasin" subtitle="Le magasin central prépare et livre votre service après validation" />
      <StoreNav current="/logistique/demandes/nouvelle" keeper={can(staff, STORE_KEEPERS)} />
      {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
      <form action={submitRequisition} className="space-y-6" data-requisition-form>
        <Card>
          <div className="grid gap-4 sm:grid-cols-4">
            <Field label="Service demandeur"><Select name="department_id" defaultValue={me?.department_id ?? ""} required><option value="">—</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
            <Field label="Magasin"><Select name="store_id">{(stores ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
            <Field label="Souhaité pour le"><Input type="date" name="needed_by" /></Field>
            <label className="mt-6 flex items-center gap-2 text-sm font-medium"><input type="checkbox" name="urgent" value="1" /> Urgent</label>
            <Field label="Commentaire" className="sm:col-span-4"><Textarea name="note" rows={2} placeholder="Ex. ouverture de 4 lits supplémentaires cette semaine" /></Field>
          </div>
        </Card>
        <Card title="Articles">
          <div className="hidden gap-2 text-xs font-semibold text-muted md:grid md:grid-cols-[3fr_1fr]"><span>Article (stock disponible)</span><span>Quantité</span></div>
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="mt-2 grid gap-2 md:grid-cols-[3fr_1fr]">
              <Select name={`article_${i}`} defaultValue="" aria-label={`Article ligne ${i + 1}`}>
                <option value="">—</option>
                {byCat.map(([c, l]) => <optgroup key={c} label={CATEGORY[c]}>{l.map((a) => <option key={a.id} value={a.id}>{a.name} · {qty(avail.get(a.id) ?? 0)} {a.unit} en stock</option>)}</optgroup>)}
              </Select>
              <Input name={`qty_${i}`} inputMode="decimal" aria-label={`Quantité ligne ${i + 1}`} />
            </div>))}
        </Card>
        <Button data-submit-requisition>Envoyer la demande</Button>
      </form>
    </>
  );
}
