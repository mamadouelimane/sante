"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";
import { DIMS } from "@/lib/certification";

export async function addFeedback(f: FormData) {
  const staff = await requireRole(["admin", "qualite", "accueil", "infirmier", "secretariat"]);
  const supabase = await createClient();
  const n = (k: string) => { const v = Number(f.get(k)); return v >= 1 && v <= 5 ? v : null; };
  const rec = String(f.get("recommend") ?? "");
  const borne = f.get("channel") === "borne";
  const { error } = await supabase.from("patient_feedback").insert({ clinic_id: staff.clinic_id, department_id: str(f.get("department_id")), setting: String(f.get("setting") ?? "consultation"), channel: String(f.get("channel") ?? "papier"),
    global: n("global"), ...Object.fromEntries(DIMS.map(([k]) => [k, n(k)])), recommend: rec === "oui" ? true : rec === "non" ? false : null, comment: str(f.get("comment")) });
  const q = new URLSearchParams({ ...(borne ? { borne: "1" } : {}), service: String(f.get("department_id") ?? ""), cadre: String(f.get("setting") ?? "") });
  if (error) { q.set("erreur", error.message.includes("global") || error.message.includes("null") ? "La note globale est obligatoire." : error.message); redirect(`/qualite/satisfaction/saisie?${q}`); }
  q.set("merci", "1"); redirect(`/qualite/satisfaction/saisie?${q}`);
}
