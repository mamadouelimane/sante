"use server";
import { redirect } from "next/navigation";
import { requireOperator } from "@/lib/platform";
import { createClient } from "@/lib/supabase/server";

export async function supportReply(f: FormData) {
  await requireOperator();
  const supabase = await createClient();
  const id = String(f.get("id"));
  const { error } = await supabase.rpc("reply_ticket", { p_ticket: id, p_body: String(f.get("body") ?? ""), p_internal: f.get("internal") === "1", p_status: String(f.get("status") ?? "") || null });
  redirect(`/plateforme/support/${id}?${error ? `erreur=${encodeURIComponent(error.message)}` : "ok=1"}`);
}
