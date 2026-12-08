"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getStaff, requireRole } from "@/lib/session";
import { str, toInt, todayISO } from "@/lib/format";
import { PURCHASING } from "@/lib/types";

const msg = (s: string) => encodeURIComponent(s);
const date = (v: FormDataEntryValue | null) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? String(v) : null);
const KINDS = ["medicament", "consommable", "piece", "equipement", "autre"];

/** Lignes saisies dans un formulaire : catalogue « drug:<id> » ou « part:<id> », ou libellé libre. */
function readLines(f: FormData, priceField: string, n = 10) {
  const lines: { kind: string; label: string; quantity: number; price: number; drug_id: string | null; spare_part_id: string | null; article_id: string | null }[] = [];
  for (let i = 0; i < n; i++) {
    const cat = String(f.get(`cat_${i}`) ?? "");
    const [ck, cid, ...rest] = cat.split("|");
    let label = str(f.get(`label_${i}`));
    const quantity = toInt(f.get(`qty_${i}`));
    if (!cat && !label && !quantity) continue;
    if (!label && cat) label = rest.join("|");
    let kind = String(f.get(`kind_${i}`) ?? "consommable");
    if (ck === "drug") kind = "medicament";
    if (ck === "part") kind = "piece";
    if (ck === "art" && !["consommable", "equipement", "autre"].includes(kind)) kind = "consommable";
    if (!label || quantity <= 0) throw new Error(`Ligne ${i + 1} : article et quantité obligatoires.`);
    lines.push({ kind: KINDS.includes(kind) ? kind : "autre", label, quantity, price: Math.max(0, toInt(f.get(`${priceField}_${i}`))),
      drug_id: ck === "drug" ? cid : null, spare_part_id: ck === "part" ? cid : null, article_id: ck === "art" ? cid : null });
  }
  if (!lines.length) throw new Error("Ajoutez au moins un article.");
  return lines;
}

export async function submitRequest(f: FormData) {
  await getStaff();
  const supabase = await createClient();
  let lines;
  try { lines = readLines(f, "price"); } catch (e) { redirect(`/achats/demandes/nouvelle?erreur=${msg((e as Error).message)}`); }
  const { data, error } = await supabase.rpc("submit_purchase_request", {
    p_department: str(f.get("department_id")), p_justification: str(f.get("justification")) ?? "", p_needed: date(f.get("needed_by")), p_urgent: f.get("urgent") === "1",
    p_items: lines!.map((l) => ({ kind: l.kind, label: l.label, quantity: l.quantity, estimated_price: l.price, drug_id: l.drug_id ?? "", spare_part_id: l.spare_part_id ?? "", article_id: l.article_id ?? "" })),
  });
  if (error) redirect(`/achats/demandes/nouvelle?erreur=${msg(error.message)}`);
  redirect(`/achats/demandes/${data}?ok=envoyee`);
}

export async function decideRequest(id: string, approve: boolean, f: FormData) {
  await requireRole(["admin", "direction", "achats"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_purchase_request", { p_request: id, p_approve: approve, p_note: str(f.get("note")) });
  if (error) redirect(`/achats/demandes/${id}?erreur=${msg(error.message)}`);
  redirect(`/achats/demandes/${id}?ok=${approve ? "approuvee" : "rejetee"}`);
}

export async function orderFromRequest(id: string, f: FormData) {
  await requireRole(PURCHASING);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("order_from_request", { p_request: id, p_supplier: str(f.get("supplier_id")) });
  if (error) redirect(`/achats/demandes/${id}?erreur=${msg(error.message)}`);
  redirect(`/achats/commandes/${data}?ok=creee`);
}

export async function createOrder(f: FormData) {
  const staff = await requireRole(PURCHASING);
  const supabase = await createClient();
  let lines;
  try { lines = readLines(f, "price"); } catch (e) { redirect(`/achats/commandes/nouvelle?erreur=${msg((e as Error).message)}`); }
  const supplier = str(f.get("supplier_id"));
  if (!supplier) redirect(`/achats/commandes/nouvelle?erreur=${msg("Choisissez le fournisseur.")}`);
  const { data: o, error } = await supabase.from("purchase_orders").insert({
    clinic_id: staff.clinic_id, supplier_id: supplier, department_id: str(f.get("department_id")), expected_date: date(f.get("expected_date")),
    notes: str(f.get("notes")), created_by: staff.id, store_id: lines!.some((l) => l.article_id) ? str(f.get("store_id")) : null,
  }).select("id").single();
  if (error) redirect(`/achats/commandes/nouvelle?erreur=${msg(error.message)}`);
  const { error: el } = await supabase.from("purchase_order_items").insert(lines!.map((l) => ({
    clinic_id: staff.clinic_id, order_id: o!.id, kind: l.kind, label: l.label, quantity: l.quantity, unit_price: l.price, drug_id: l.drug_id, spare_part_id: l.spare_part_id, article_id: l.article_id,
  })));
  if (el) redirect(`/achats/commandes/${o!.id}?erreur=${msg(el.message)}`);
  redirect(`/achats/commandes/${o!.id}?ok=creee`);
}

export async function updateOrderLine(order: string, item: string, f: FormData) {
  await requireRole(PURCHASING);
  const supabase = await createClient();
  const { error } = await supabase.from("purchase_order_items").update({ quantity: Math.max(1, toInt(f.get("quantity"))), unit_price: Math.max(0, toInt(f.get("unit_price"))) }).eq("id", item);
  if (error) redirect(`/achats/commandes/${order}?erreur=${msg(error.message)}`);
  revalidatePath(`/achats/commandes/${order}`);
  redirect(`/achats/commandes/${order}?ok=ligne`);
}

export async function removeOrderLine(order: string, item: string) {
  await requireRole(PURCHASING);
  const supabase = await createClient();
  const { error } = await supabase.from("purchase_order_items").delete().eq("id", item);
  if (error) redirect(`/achats/commandes/${order}?erreur=${msg(error.message)}`);
  redirect(`/achats/commandes/${order}?ok=ligne`);
}

async function orderRpc(order: string, fn: string, args: Record<string, unknown>, ok: string, roles: Parameters<typeof requireRole>[0]) {
  await requireRole(roles);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc(fn, args);
  if (error) redirect(`/achats/commandes/${order}?erreur=${msg(error.message)}`);
  redirect(`/achats/commandes/${order}?ok=${ok === "$" ? data : ok}`);
}
export async function submitOrder(id: string) { await orderRpc(id, "submit_purchase_order", { p_order: id }, "$", PURCHASING); }
export async function approveOrder(id: string, approve: boolean) { await orderRpc(id, "approve_purchase_order", { p_order: id, p_approve: approve }, approve ? "vise" : "renvoyee", ["admin", "direction"]); }
export async function sendOrder(id: string) { await orderRpc(id, "send_purchase_order", { p_order: id }, "envoyee", PURCHASING); }
export async function cancelOrder(id: string) { await orderRpc(id, "cancel_purchase_order", { p_order: id }, "annulee", ["admin", "achats", "direction"]); }

export async function receiveOrder(id: string, requestId: string, f: FormData) {
  await requireRole(["admin", "achats", "pharmacie", "technique"]);
  const supabase = await createClient();
  const items = f.getAll("item").map(String);
  const lines = items.map((item) => ({
    item,
    quantity: Number(str(f.get(`rq_${item}`)) ?? 0),
    lot_number: str(f.get(`lot_${item}`)) ?? "",
    expiry: date(f.get(`exp_${item}`)),
  }));
  if (lines.some(({ quantity }) => !Number.isSafeInteger(quantity) || quantity < 0 || quantity > 2147483647)) {
    redirect(`/achats/commandes/${id}?erreur=${msg("Saisissez une quantité entière valide pour chaque ligne.")}#reception`);
  }
  const received = lines.filter(({ quantity }) => quantity > 0);
  if (!received.length) redirect(`/achats/commandes/${id}?erreur=${msg("Saisissez au moins une quantité reçue.")}#reception`);
  const { error } = await supabase.rpc("receive_purchase_order_once", { p_order: id, p_delivery_note: str(f.get("delivery_note")), p_lines: received, p_request: requestId });
  if (error) redirect(`/achats/commandes/${id}?erreur=${msg(error.message)}#reception`);
  redirect(`/achats/commandes/${id}?ok=recue`);
}

export async function invoiceOrder(id: string, f: FormData) {
  await requireRole(["admin", "comptable", "achats"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("invoice_purchase_order", {
    p_order: id, p_reference: str(f.get("reference")) ?? "", p_amount: toInt(f.get("amount")), p_date: date(f.get("invoice_date")) ?? todayISO(), p_due: date(f.get("due_date")),
  });
  if (error) redirect(`/achats/commandes/${id}?erreur=${msg(error.message)}#facture`);
  redirect(`/achats/commandes/${id}?ok=facturee`);
}

export async function addSupplier(f: FormData) {
  const staff = await requireRole(PURCHASING);
  const supabase = await createClient();
  const name = str(f.get("name"));
  if (!name) redirect(`/achats/fournisseurs?erreur=${msg("Raison sociale obligatoire.")}`);
  const { error } = await supabase.from("suppliers").insert({ clinic_id: staff.clinic_id, name, ninea: str(f.get("ninea")), phone: str(f.get("phone")), email: str(f.get("email")), address: str(f.get("address")) });
  if (error) redirect(`/achats/fournisseurs?erreur=${msg(error.code === "23505" ? "Ce fournisseur existe déjà." : error.message)}`);
  revalidatePath("/achats/fournisseurs");
  redirect(`/achats/fournisseurs?ok=1`);
}

export async function saveSettings(f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.from("purchase_settings").upsert({
    clinic_id: staff.clinic_id, approval_threshold: Math.max(0, toInt(f.get("approval_threshold"))),
    invoice_tolerance: Math.max(0, Number(String(f.get("invoice_tolerance") ?? "1").replace(",", ".")) || 0), updated_at: new Date().toISOString(),
  });
  if (error) redirect(`/achats/fournisseurs?erreur=${msg(error.message)}`);
  redirect(`/achats/fournisseurs?ok=parametres`);
}

export async function reportMatchingIssue(id: string, form: FormData) {
  await requireRole(["admin", "comptable", "achats"]);
  const href = `/achats/commandes/${id}`;
  const amount = Number(str(form.get("amount")) ?? 0);
  if (!Number.isSafeInteger(amount) || amount <= 0) redirect(`${href}?erreur=${msg("Saisissez un montant entier positif.")}#facture`);
  const { error } = await (await createClient()).rpc("report_purchase_matching_issue", {
    p_order: id,
    p_reference: str(form.get("reference")),
    p_amount: amount,
    p_reason: str(form.get("reason")),
  });
  if (error) redirect(`${href}?erreur=${msg(error.message)}#facture`);
  redirect(`${href}?ok=ecart_signale#facture`);
}

export async function resolveMatchingIssue(id: string, issue: string, form: FormData) {
  await requireRole(["admin", "comptable"]);
  const href = `/achats/commandes/${id}`;
  const { error } = await (await createClient()).rpc("resolve_purchase_matching_issue", {
    p_order: id,
    p_issue: issue,
    p_resolution: str(form.get("resolution")),
  });
  if (error) redirect(`${href}?erreur=${msg(error.message)}#facture`);
  redirect(`${href}?ok=ecart_resolu#facture`);
}

export async function recordReceiptException(id: string, request: string, form: FormData) {
  await requireRole(["admin", "achats", "pharmacie", "technique"]);
  const href = `/achats/commandes/${id}`;
  const quantity = Number(form.get("quantity"));
  if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 2147483647) {
    redirect(`${href}?erreur=${msg("Saisissez une quantité entière positive.")}#controle-reception`);
  }
  const { error } = await (await createClient()).rpc("record_purchase_receipt_exception", {
    p_order: id, p_item: String(form.get("item") ?? ""), p_request: request, p_quantity: quantity,
    p_disposition: String(form.get("disposition") ?? ""), p_lot: str(form.get("lot")), p_reason: str(form.get("reason")),
  });
  if (error) redirect(`${href}?erreur=${msg(error.message)}#controle-reception`);
  redirect(`${href}?ok=controle_reception#controle-reception`);
}

export async function resolveReceiptQuarantine(id: string, entry: string, form: FormData) {
  await requireRole(["admin", "pharmacie", "technique"]);
  const href = `/achats/commandes/${id}`;
  const { error } = await (await createClient()).rpc("resolve_purchase_receipt_quarantine", {
    p_order: id, p_entry: entry, p_resolution: String(form.get("resolution") ?? ""), p_note: str(form.get("note")),
  });
  if (error) redirect(`${href}?erreur=${msg(error.message)}#controle-reception`);
  redirect(`${href}?ok=quarantaine_cloturee#controle-reception`);
}
