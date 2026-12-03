"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";

const enc = encodeURIComponent;
const ROLES = ["admin", "medecin", "infirmier", "technique"] as const;
const back = (day: string, surgery: string, error: { message: string } | null, ok: string) => {
  revalidatePath("/bloc/materiel");
  redirect(`/bloc/materiel?jour=${day}&${error ? `erreur=${enc(error.message)}` : `ok=${ok}`}#k-${surgery}`);
};

export async function generateKit(day: string, surgery: string) {
  await requireRole([...ROLES]);
  const { error } = await (await createClient()).rpc("kit_generate", { p_surgery: surgery });
  back(day, surgery, error, "kit");
}
export async function assignBox(day: string, surgery: string, line: string, f: FormData) {
  await requireRole([...ROLES]);
  const { error } = await (await createClient()).rpc("kit_assign_box", { p_line: line, p_code: String(f.get("code") ?? "") });
  back(day, surgery, error, "boite");
}
export async function prepareLine(day: string, surgery: string, line: string, done: boolean) {
  await requireRole([...ROLES]);
  const { error } = await (await createClient()).rpc("kit_prepare", { p_line: line, p_done: done });
  back(day, surgery, error, "prepare");
}
export async function checkKit(day: string, surgery: string) {
  await requireRole(["admin", "medecin", "infirmier"]);
  const { error } = await (await createClient()).rpc("kit_check", { p_surgery: surgery });
  back(day, surgery, error, "verifie");
}
