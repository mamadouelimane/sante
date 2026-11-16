"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { analyse, KINDS, type Existing, type Kind, type Parsed } from "@/lib/importers";

const err = (m: string) => redirect(`/parametres/import?erreur=${encodeURIComponent(m)}`);

async function all<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null }>) {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data } = await fetchPage(from, from + 999);
    out.push(...(data ?? []));
    if (!data || data.length < 1000 || out.length >= 200000) break;
  }
  return out;
}

export async function uploadImport(f: FormData) {
  const staff = await requireRole(["admin"]);
  const kind = String(f.get("kind")) as Kind;
  if (!KINDS[kind]) err("Type de données inconnu.");
  const file = f.get("file");
  if (!(file instanceof File) || file.size === 0) err("Choisissez un fichier CSV.");
  if ((file as File).size > 8 * 1024 * 1024) err("Fichier trop gros (8 Mo au maximum).");
  const buf = Buffer.from(await (file as File).arrayBuffer());
  // fichiers Excel enregistrés en « CSV » Windows : repli sur latin-1 si l'UTF-8 est invalide
  let text = buf.toString("utf8");
  if (text.includes("�")) text = buf.toString("latin1");
  const supabase = await createClient();
  const existing: { patients?: Existing[]; names?: Set<string> } = {};
  if (kind === "patients") {
    existing.patients = await all<Existing>((a, b) => supabase.from("patients").select("id, file_number, first_key, last_key, birth_date, phone, nin, legacy_number").order("id").range(a, b));
  } else if (kind === "actes") {
    const s = await all<{ name: string }>((a, b) => supabase.from("services").select("name").order("id").range(a, b));
    existing.names = new Set(s.map((x) => x.name.toLowerCase()));
  } else {
    const d = await all<{ dci: string; form: string; strength: string | null }>((a, b) => supabase.from("drugs").select("dci, form, strength").order("id").range(a, b));
    existing.names = new Set(d.map((x) => `${x.dci.toLowerCase()}|${x.form.toLowerCase()}|${(x.strength ?? "").toLowerCase()}`));
  }
  const { rows, headerError } = analyse(kind, text, existing);
  if (headerError) err(headerError);
  const valid = rows.filter((r) => !r.errors.length && !r.duplicate).length;
  const { data, error } = await supabase.from("import_batches").insert({
    clinic_id: staff.clinic_id, kind, filename: (file as File).name, rows, total: rows.length, valid, created_by: staff.id,
  }).select("id").single();
  if (error) err(error.message);
  redirect(`/parametres/import/${data!.id}`);
}

export async function runImport(id: string, f: FormData) {
  const staff = await requireRole(["admin"]);
  const supabase = await createClient();
  const { data: b } = await supabase.from("import_batches").select("*").eq("id", id).maybeSingle();
  if (!b || b.status !== "apercu") redirect(`/parametres/import/${id}`);
  const withDup = f.get("include_duplicates") === "1";
  const rows = (b!.rows as Parsed[]).filter((r) => !r.errors.length && (withDup || !r.duplicate));
  const table = b!.kind === "patients" ? "patients" : b!.kind === "actes" ? "services" : "drugs";
  let done = 0;
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500).map((r) => ({
      ...r.data, clinic_id: staff.clinic_id,
      ...(b!.kind === "patients" ? { file_number: "", created_by: staff.id } : {}),
    }));
    const q = b!.kind === "medicaments"
      ? supabase.from(table).upsert(chunk, { onConflict: "clinic_id,dci,form,strength", ignoreDuplicates: true })
      : supabase.from(table).insert(chunk);
    const { error } = await q;
    if (error) {
      await supabase.from("import_batches").update({ imported: done, status: done ? "importe" : "apercu", imported_at: done ? new Date().toISOString() : null }).eq("id", id);
      redirect(`/parametres/import/${id}?erreur=${encodeURIComponent(`Arrêt à la ligne ${rows[i].line} : ${error.message}. ${done} ligne(s) importée(s) avant l'erreur.`)}`);
    }
    done += chunk.length;
  }
  await supabase.from("import_batches").update({ status: "importe", imported: done, skipped: b!.total - done, imported_at: new Date().toISOString() }).eq("id", id);
  revalidatePath("/parametres/import");
  redirect(`/parametres/import/${id}?ok=1`);
}

export async function abandonImport(id: string) {
  await requireRole(["admin"]);
  const supabase = await createClient();
  await supabase.from("import_batches").update({ status: "abandonne", rows: [] }).eq("id", id).eq("status", "apercu");
  redirect("/parametres/import");
}
