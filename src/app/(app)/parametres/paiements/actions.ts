"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createServiceClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import type { Provider } from "@/lib/mobile-money";

export async function savePaymentAccount(provider: Provider, f: FormData) {
  const staff = await requireRole(["admin"]);
  if (!["wave", "orange_money"].includes(provider)) redirect("/parametres/paiements");
  const db = createServiceClient();
  const { data: cur } = await db.from("payment_accounts").select("*").eq("clinic_id", staff.clinic_id).eq("provider", provider).maybeSingle();
  const mode = str(f.get("mode")) === "live" ? "live" : "test";
  const row = {
    clinic_id: staff.clinic_id, provider, mode, enabled: f.get("enabled") !== "false",
    // un champ laissé vide conserve la valeur enregistrée
    api_key: str(f.get("api_key")) ?? cur?.api_key ?? null,
    webhook_secret: str(f.get("webhook_secret")) ?? cur?.webhook_secret ?? null,
    merchant_key: str(f.get("merchant_key")) ?? cur?.merchant_key ?? null,
    updated_by: staff.id, updated_at: new Date().toISOString(),
  };
  if (mode === "live") {
    const missing = provider === "wave"
      ? (!row.api_key || !row.webhook_secret) && "la clé API et le secret du webhook"
      : (!row.api_key || !row.merchant_key || !row.api_key.includes(":")) && "client_id:client_secret et la merchant_key";
    if (missing) redirect(`/parametres/paiements?erreur=${encodeURIComponent(`Mode réel impossible : indiquez ${missing}.`)}`);
  }
  const { error } = await db.from("payment_accounts").upsert(row);
  if (error) redirect(`/parametres/paiements?erreur=${encodeURIComponent(error.message)}`);
  await db.from("audit_log").insert({ clinic_id: staff.clinic_id, user_id: staff.id, table_name: "payment_accounts", action: `UPDATE ${provider} ${mode}`, row_id: provider });
  revalidatePath("/parametres/paiements");
  redirect("/parametres/paiements?ok=1");
}
