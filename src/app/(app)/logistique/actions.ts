"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getStaff, requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";
import { STORE_KEEPERS } from "@/lib/store";

const msg = (s: string) => encodeURIComponent(s);
const date = (v: FormDataEntryValue | null) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? String(v) : null);
const num = (v: FormDataEntryValue | null) => { const n = Number(String(v ?? "").replace(/\s/g, "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };

export async function submitRequisition(f: FormData) {
  await getStaff();
  const items: { article: string; quantity: number }[] = [];
  for (let i = 0; i < 12; i++) {
    const a = String(f.get(`article_${i}`) ?? ""); const q = num(f.get(`qty_${i}`));
    if (!a && !q) continue;
    if (!a || q <= 0) redirect(`/logistique/demandes/nouvelle?erreur=${msg(`Ligne ${i + 1} : article et quantité obligatoires.`)}`);
    items.push({ article: a, quantity: q });
  }
  const { data, error } = await (await createClient()).rpc("submit_requisition", {
    p_department: str(f.get("department_id")), p_store: str(f.get("store_id")), p_needed: date(f.get("needed_by")), p_urgent: f.get("urgent") === "1", p_note: str(f.get("note")) ?? "", p_items: items,
  });
  if (error) redirect(`/logistique/demandes/nouvelle?erreur=${msg(error.message)}`);
  redirect(`/logistique/demandes/${data}?ok=envoyee`);
}

export async function deliverRequisition(id: string, f: FormData) {
  await requireRole(STORE_KEEPERS);
  const lines = [...f.keys()].filter((k) => k.startsWith("deliver_")).map((k) => ({ item: k.slice(8), quantity: num(f.get(k)) }));
  const { error } = await (await createClient()).rpc("deliver_requisition", { p_req: id, p_lines: lines });
  if (error) redirect(`/logistique/demandes/${id}?erreur=${msg(error.message)}`);
  revalidatePath("/logistique");
  redirect(`/logistique/demandes/${id}?ok=livree`);
}

export async function receiveRequisition(id: string) {
  await getStaff();
  const { error } = await (await createClient()).rpc("receive_requisition", { p_req: id });
  redirect(`/logistique/demandes/${id}?${error ? `erreur=${msg(error.message)}` : "ok=recue"}`);
}

export async function cancelRequisition(id: string) {
  await getStaff();
  const { error } = await (await createClient()).rpc("cancel_requisition", { p_req: id });
  redirect(`/logistique/demandes/${id}?${error ? `erreur=${msg(error.message)}` : "ok=annulee"}`);
}

export async function saveArticle(id: string | null, f: FormData) {
  await requireRole(STORE_KEEPERS);
  const supabase = await createClient();
  const row = { code: (str(f.get("code")) ?? "").toUpperCase(), name: str(f.get("name")) ?? "", category: String(f.get("category") ?? "autre"), unit: str(f.get("unit")) ?? "unité",
    min_qty: Math.max(0, num(f.get("min_qty"))), reorder_qty: Math.max(0, num(f.get("reorder_qty"))), active: f.get("active") !== "0" };
  if (!row.code || !row.name) redirect(`/logistique/articles${id ? `/${id}` : ""}?erreur=${msg("Code et désignation obligatoires.")}`);
  if (id) {
    const { error } = await supabase.from("articles").update(row).eq("id", id);
    redirect(`/logistique/articles/${id}?${error ? `erreur=${msg(error.message)}` : "ok=enregistre"}`);
  }
  const { data, error } = await supabase.from("articles").insert({ ...row, unit_cost: Math.max(0, toInt(f.get("unit_cost"))) }).select("id").single();
  if (error) redirect(`/logistique/articles?erreur=${msg(error.code === "23505" ? "Ce code article existe déjà." : error.message)}`);
  redirect(`/logistique/articles/${data!.id}?ok=cree`);
}

export async function storeOperation(article: string, f: FormData) {
  await requireRole(STORE_KEEPERS);
  const { error } = await (await createClient()).rpc("store_operation", {
    p_kind: String(f.get("kind")), p_store: str(f.get("store_id")), p_article: article, p_qty: num(f.get("quantity")), p_unit_cost: toInt(f.get("unit_cost")) || null,
    p_reason: str(f.get("reason")) ?? "", p_to_store: str(f.get("to_store")),
  });
  redirect(`/logistique/articles/${article}?${error ? `erreur=${msg(error.message)}` : "ok=mouvement"}`);
}

export async function reorder(f: FormData) {
  await requireRole(STORE_KEEPERS);
  const items = f.getAll("pick").map(String).map((a) => ({ article: a, quantity: num(f.get(`q_${a}`)) }));
  const { data, error } = await (await createClient()).rpc("reorder_request", { p_items: items });
  if (error) redirect(`/logistique?erreur=${msg(error.message)}`);
  redirect(`/achats/demandes/${data}?ok=envoyee`);
}

export async function saveStore(f: FormData) {
  await requireRole(STORE_KEEPERS);
  const { error } = await (await createClient()).from("stores").insert({ name: str(f.get("name")), kind: "annexe", location: str(f.get("location")) });
  redirect(`/logistique/articles?${error ? `erreur=${msg(error.message)}` : "ok=magasin"}`);
}
