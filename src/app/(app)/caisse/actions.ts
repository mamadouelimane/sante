"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str, toInt } from "@/lib/format";

const done = (err?: string | null): never => {
  revalidatePath("/caisse");
  redirect(err ? `/caisse?erreur=${encodeURIComponent(err)}` : "/caisse?ok=1");
};

export async function openSession(f: FormData) {
  await requireRole(["admin", "accueil", "caisse"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("open_cash_session", { p_float: toInt(f.get("float")) });
  done(error?.message);
}

export async function closeSession(f: FormData) {
  await requireRole(["admin", "accueil", "caisse"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("close_cash_session", { p_counted: toInt(f.get("counted"), -1), p_notes: str(f.get("notes")) });
  done(error?.message);
}
