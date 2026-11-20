"use server";
import { createHash, randomInt } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { AGENT_KIND } from "@/lib/community";

const P = "/suivi-communautaire/agents";
const enc = encodeURIComponent;
const RESP = ["admin", "medecin", "infirmier"] as const;
// sans 0/O/1/I pour la saisie au téléphone
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newCode = () => "ASC-" + Array.from({ length: 3 }, () => Array.from({ length: 4 }, () => ALPHA[randomInt(ALPHA.length)]).join("")).join("-");

export async function saveAgent(f: FormData) {
  await requireRole([...RESP]);
  const kind = String(f.get("kind") ?? "asc");
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_agent", {
    p_id: str(f.get("id")), p_name: String(f.get("name") ?? ""), p_phone: str(f.get("phone")), p_zone: String(f.get("zone") ?? ""),
    p_kind: AGENT_KIND[kind] ? kind : "asc", p_active: f.get("id") ? f.get("active") === "1" : true,
  });
  if (error) redirect(`${P}?erreur=${enc(error.message.includes("check") ? "Nom et zone obligatoires." : error.message)}`);
  revalidatePath(P);
  redirect(`${P}?ok=agent`);
}

export async function pairAgent(id: string, name: string) {
  await requireRole([...RESP]);
  const code = newCode();
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_agent_key", { p_agent: id, p_hash: createHash("sha256").update(code).digest("hex") });
  if (error) redirect(`${P}?erreur=${enc(error.message)}`);
  (await cookies()).set("gs_code_asc", JSON.stringify({ code, name }), { httpOnly: true, sameSite: "strict", path: P, maxAge: 60, secure: process.env.NODE_ENV === "production" });
  revalidatePath(P);
  redirect(`${P}?ok=code`);
}

export async function closeReferral(id: string, status: string) {
  await requireRole([...RESP]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("close_referral", { p_visit: id, p_status: status });
  redirect(`${P}?vue=references&${error ? "erreur=" + enc(error.message) : "ok=reference"}`);
}

export async function assignVisit(id: string, f: FormData) {
  await requireRole(["admin", "medecin", "infirmier", "accueil"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("assign_visit", { p_tracing: id, p_agent: str(f.get("agent_id")) });
  revalidatePath("/suivi-communautaire/visites");
  redirect(`/suivi-communautaire/visites?${error ? "erreur=" + enc(error.message) : "ok=confiee"}`);
}
