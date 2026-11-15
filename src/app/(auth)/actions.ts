"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { str } from "@/lib/format";

export async function signIn(formData: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: String(formData.get("email") ?? "").trim(),
    password: String(formData.get("password") ?? ""),
  });
  if (error) redirect("/connexion?erreur=identifiants");
  redirect("/");
}

export async function signUp(formData: FormData) {
  const supabase = await createClient();
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (password.length < 8) redirect("/inscription?erreur=mot-de-passe");
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) redirect(`/inscription?erreur=${encodeURIComponent(error.message)}`);
  if (!data.session) redirect("/connexion?info=confirmez-email");
  await createClinicFor(formData);
}

export async function createClinic(formData: FormData) {
  await createClinicFor(formData);
}

async function createClinicFor(formData: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_clinic", {
    p_name: str(formData.get("clinic")) ?? "Ma clinique",
    p_full_name: str(formData.get("full_name")) ?? "Administrateur",
    p_phone: str(formData.get("phone")),
  });
  if (error) redirect(`/inscription?etape=clinique&erreur=${encodeURIComponent(error.message)}`);
  redirect("/parametres?bienvenue=1");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/connexion");
}
