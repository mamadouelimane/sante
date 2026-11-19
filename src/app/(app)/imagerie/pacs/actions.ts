"use server";
import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const P = "/imagerie/pacs";
export async function savePacs(f: FormData) {
  await requireRole(["admin", "imagerie"]);
  const renew = f.get("renew") === "on";
  const key = renew ? `pacs_${randomBytes(24).toString("base64url")}` : null;
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_pacs", {
    p_mode: f.get("mode") === "actif" ? "actif" : "desactive", p_viewer: str(f.get("viewer_url")), p_ae: str(f.get("ae_title")),
    p_key_hash: key ? createHash("sha256").update(key).digest("hex") : null,
  });
  if (error) redirect(`${P}?erreur=${encodeURIComponent(error.message.includes("check") ? "Adresse de visionneuse : https://… contenant {study} ; titre AE : 16 caractères (majuscules, chiffres)." : error.message)}`);
  if (key) (await cookies()).set("gs_cle_pacs", key, { httpOnly: true, sameSite: "strict", path: P, maxAge: 60, secure: process.env.NODE_ENV === "production" });
  revalidatePath(P);
  redirect(`${P}?ok=1`);
}
