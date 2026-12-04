"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireRole } from "@/lib/session";
import { str } from "@/lib/format";

const msg = (s: string) => encodeURIComponent(s);
const dec = (v: FormDataEntryValue | null) => { const s = String(v ?? "").trim().replace(",", ".").replace(/^\+/, ""); return s === "" ? null : Number(s); };
const OPTIONS = ["antireflet", "photochromique", "teinte", "durci"];

export async function createGlasses(f: FormData) {
  const staff = await requireRole(["admin", "medecin"]);
  const supabase = await createClient();
  const back = (e: string) => redirect(`/services-cliniques/OPH/lunettes?erreur=${msg(e)}`);
  const file = str(f.get("file_number"));
  const { data: p } = file ? await supabase.from("patients").select("id").eq("file_number", file).maybeSingle() : { data: null };
  if (!p) back("Dossier patient introuvable : vérifiez le numéro.");
  const v = { od_sphere: dec(f.get("od_sphere")), od_cylinder: dec(f.get("od_cylinder")), od_axis: dec(f.get("od_axis")), og_sphere: dec(f.get("og_sphere")), og_cylinder: dec(f.get("og_cylinder")), og_axis: dec(f.get("og_axis")), addition: dec(f.get("addition")), pupillary_distance: dec(f.get("pupillary_distance")) };
  if (Object.values(v).some((x) => x !== null && !Number.isFinite(x))) back("Valeur illisible : utilisez des nombres (ex. -1,25).");
  const q = (x: number | null) => x === null || Math.abs(x * 4 - Math.round(x * 4)) < 1e-9;
  if (![v.od_sphere, v.od_cylinder, v.og_sphere, v.og_cylinder, v.addition].every(q)) back("Sphère, cylindre et addition se prescrivent par pas de 0,25 dioptrie.");
  if (v.od_sphere === null && v.og_sphere === null) back("Indiquez au moins la sphère d'un œil.");
  for (const e of ["od", "og"] as const) {
    const cyl = v[`${e}_cylinder`], ax = v[`${e}_axis`];
    if (cyl && ax === null) back(`Œil ${e === "od" ? "droit" : "gauche"} : l'axe est obligatoire quand il y a un cylindre.`);
    if (ax !== null && (ax < 0 || ax > 180 || !Number.isInteger(ax))) back("L'axe est un nombre entier de 0 à 180°.");
  }
  const lens = String(f.get("lens_type") ?? "unifocal");
  if (lens !== "unifocal" && !v.addition) back("Verres progressifs ou à double foyer : indiquez l'addition.");
  const { data, error } = await supabase.from("optical_prescriptions").insert({
    clinic_id: staff.clinic_id, patient_id: p!.id, prescriber_id: staff.id, ...v, lens_type: lens, usage: String(f.get("usage") ?? "permanent"),
    options: OPTIONS.filter((o) => f.get(`opt_${o}`) === "on"), notes: str(f.get("notes")),
  }).select("id").single();
  if (error) back(error.message.includes("check") ? "Valeur hors des limites admises." : error.message);
  redirect(`/services-cliniques/OPH/lunettes/${data!.id}`);
}
