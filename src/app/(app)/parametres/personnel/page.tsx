import { Badge, Card, Field, Input, Notice, Select, Table, Td } from "@/components/ui";
import { Submit } from "@/components/submit";
import { getStaff } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { fcfa } from "@/lib/format";
import { ROLE_LABEL } from "@/lib/labels";
import type { Role } from "@/lib/types";
import { createStaff, updateStaff } from "../actions";
import { PROFESSION } from "@/lib/professions";

export const metadata = { title: "Personnel" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const me = await getStaff();
  const supabase = await createClient();
  const [{ data }, { data: deps }, { data: wards }] = await Promise.all([
    supabase.from("profiles").select("*, department:departments!profiles_department_id_fkey(name)").order("role").order("full_name"),
    supabase.from("departments").select("id, name").eq("active", true).order("name"),
    supabase.from("wards").select("id, name").eq("active", true).order("name"),
  ]);
  const wardName = new Map((wards ?? []).map((w) => [w.id, w.name]));
  const RoleSelect = ({ value = "accueil" }: { value?: string }) => (
    <Select name="role" defaultValue={value}>{(Object.keys(ROLE_LABEL) as Role[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select>
  );
  const DepSelect = ({ value }: { value?: string | null }) => (
    <Select name="department_id" defaultValue={value ?? ""}><option value="">— Département —</option>{(deps ?? []).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select>
  );
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="lg:col-span-2">
        {sp.ok && <Notice tone="ok">Enregistré.</Notice>}
        {sp.erreur && <Notice tone="danger">{sp.erreur}</Notice>}
        <Table head={["Nom", "Rôle", "Département", "Consultation", ""]}>
          {(data ?? []).map((p) => (
            <tr key={p.id} className={p.active ? "" : "opacity-50"}>
              <Td><div className="font-medium">{p.full_name}{p.id === me.id && " (vous)"}</div><div className="text-xs text-muted">{p.email}{p.phone ? ` · ${p.phone}` : ""}</div></Td>
              <Td><Badge tone={p.role === "admin" ? "primary" : "neutral"}>{ROLE_LABEL[p.role as Role]}</Badge>{!p.active && <span className="ml-1 text-xs text-danger">désactivé</span>}</Td>
              <Td className="text-muted">{(p.department as { name: string } | null)?.name ?? "—"}
                {p.unit_scope && <div className="mt-1" data-scope={p.email}><Badge tone="warn">Accès limité : {(p.ward_ids as string[]).map((w) => wardName.get(w)).filter(Boolean).join(", ") || "urgences seulement"}</Badge></div>}</Td>
              <Td className="tabular-nums">{p.role === "medecin" ? fcfa(p.consultation_fee) : "—"}</Td>
              <Td>
                <details>
                  <summary className="cursor-pointer text-sm text-primary">Modifier</summary>
                  <form action={updateStaff} className="mt-2 flex w-60 flex-col gap-2">
                    <input type="hidden" name="id" value={p.id} />
                    <Input name="full_name" defaultValue={p.full_name} required />
                    <Input name="phone" defaultValue={p.phone ?? ""} placeholder="Téléphone" />
                    <RoleSelect value={p.role} />
                    <DepSelect value={p.department_id} />
                    <Input name="consultation_fee" type="number" min={0} defaultValue={p.consultation_fee} aria-label="Tarif de consultation" />
                    <Select name="active" defaultValue={p.active ? "1" : "0"}><option value="1">Compte actif</option><option value="0">Désactiver le compte</option></Select>
                    <fieldset className="rounded border border-line p-2 text-xs" data-registre-form>
                      <legend className="px-1 font-semibold">Registre des professionnels</legend>
                      <Select name="profession" defaultValue={p.profession ?? ""}><option value="">— Profession —</option>{Object.entries(PROFESSION).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}</Select>
                      <Input name="specialty" defaultValue={p.specialty ?? ""} placeholder="Spécialité" className="mt-1" />
                      <Input name="order_body" defaultValue={p.order_body ?? ""} placeholder="Ordre (laisser vide = selon la profession)" className="mt-1" />
                      <Input name="order_number" defaultValue={p.order_number ?? ""} placeholder="N° d'inscription à l'Ordre" className="mt-1" />
                      <label className="mt-1 block">Autorisation d&apos;exercer jusqu&apos;au <Input type="date" name="license_until" defaultValue={p.license_until ?? ""} /></label>
                      <Select name="order_verified" defaultValue={p.order_verified_at ? "1" : "0"} className="mt-1"><option value="0">Inscription non vérifiée</option><option value="1">Inscription vérifiée auprès de l&apos;Ordre</option></Select>
                    </fieldset>
                    {!["admin", "direction"].includes(p.role) && (
                      <fieldset className="rounded border border-line p-2 text-xs" data-scope-form>
                        <label className="flex items-center gap-1 font-semibold"><input type="checkbox" name="unit_scope" value="1" defaultChecked={p.unit_scope} /> Accès limité à ses unités</label>
                        <p className="my-1 text-muted">Il verra aussi les urgences et ses patients du jour ; au-delà, accès d&apos;urgence justifié.</p>
                        {(wards ?? []).map((w) => <label key={w.id} className="flex items-center gap-1"><input type="checkbox" name="ward_ids" value={w.id} defaultChecked={(p.ward_ids as string[]).includes(w.id)} /> {w.name}</label>)}
                      </fieldset>
                    )}
                    <Submit className="py-1">OK</Submit>
                  </form>
                </details>
              </Td>
            </tr>
          ))}
        </Table>
      </div>
      <Card title="Ajouter un membre du personnel" className="h-fit">
        <form action={createStaff} className="flex flex-col gap-3">
          <Field label="Nom complet"><Input name="full_name" required placeholder="Dr Moussa Diop" /></Field>
          <Field label="Email (identifiant)"><Input name="email" type="email" required /></Field>
          <Field label="Mot de passe provisoire" hint="10 caractères minimum avec lettres et chiffres, à communiquer à la personne"><Input name="password" type="text" minLength={10} required /></Field>
          <Field label="Rôle"><RoleSelect /></Field>
          <Field label="Département"><DepSelect /></Field>
          <Field label="Téléphone"><Input name="phone" type="tel" /></Field>
          <Field label="Tarif de consultation (médecins)"><Input name="consultation_fee" type="number" min={0} step={500} defaultValue={0} /></Field>
          <Submit>Créer le compte</Submit>
        </form>
      </Card>
    </div>
  );
}
