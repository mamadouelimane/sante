"use server";

import { createHash } from "node:crypto";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

export async function saveWorkshop(form: FormData) {
  await requireRole(["admin", "technique"]);
  const db = await createClient();
  const value = (key: string) => String(form.get(key) ?? "").trim();
  const equipment = value("equipment");
  const finish = (error?: string): never => redirect(`/maintenance/atelier?${new URLSearchParams({ equipement: equipment, ...(error ? { erreur: error } : { ok: "1" }) })}`);
  switch (value("operation")) {
    case "document": {
      const file = form.get("pdf");
      if (!(file instanceof File) || file.size === 0 || file.size > 800000) return finish("Choisissez un PDF de 800 ko maximum.");
      const pdf = Buffer.from(await file.arrayBuffer());
      if (pdf.subarray(0, 5).toString() !== "%PDF-") return finish("Le fichier doit être un PDF.");
      const { error } = await db.from("maintenance_documents").insert({
        equipment_id: equipment, title: value("title"), revision: value("revision"),
        pdf_base64: pdf.toString("base64"), sha256: createHash("sha256").update(pdf).digest("hex"),
      });
      return finish(error?.message);
    }
    case "measurement": {
      const { error } = await db.from("maintenance_measurements").insert({
        equipment_id: equipment, tool_id: value("tool"), label: value("label"), unit: value("unit"),
        value: value("value"), lower_limit: value("lower") || null, upper_limit: value("upper") || null,
      });
      return finish(error?.message);
    }
    case "calibration": {
      const { error } = await db.from("maintenance_tools").update({
        status: value("status"), calibration_due: value("due") || null, calibration_reference: value("reference") || null,
      }).eq("id", value("tool"));
      return finish(error?.message);
    }
    default: {
      const { error } = await db.from("maintenance_tools").insert({
        code: value("code"), name: value("name"), serial_number: value("serial") || null,
        calibration_due: value("due") || null, calibration_reference: value("reference") || null,
      });
      return finish(error?.message);
    }
  }
}
