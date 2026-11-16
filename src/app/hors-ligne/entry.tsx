"use client";
import { useEffect, useState } from "react";
import { offline, syncQueue, type OfflinePatient, type QueuedVitals } from "@/lib/offline";
import { news2 } from "@/lib/news2";

const n = (v: FormDataEntryValue | null) => { const x = parseFloat(String(v ?? "").replace(",", ".")); return Number.isFinite(x) ? x : undefined; };

export function OfflineEntry() {
  const [patients, setPatients] = useState<{ at: string; list: OfflinePatient[] }>({ at: "", list: [] });
  const [queue, setQueue] = useState<QueuedVitals[]>([]);
  const [sel, setSel] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { setPatients(offline.patients()); setQueue(offline.queue()); }, []);
  const p = patients.list.find((x) => x.admissionId === sel);

  async function save(f: FormData) {
    if (!p) return;
    const v: QueuedVitals = { uid: crypto.randomUUID(), admissionId: p.admissionId, patientId: p.patientId, takenAt: new Date().toISOString(),
      sys: n(f.get("sys")), dia: n(f.get("dia")), hr: n(f.get("hr")), rr: n(f.get("rr")), spo2: n(f.get("spo2")), temp: n(f.get("temp")),
      consciousness: String(f.get("consciousness") ?? "A"), notes: String(f.get("notes") ?? "") || undefined };
    offline.push(v);
    setQueue(offline.queue());
    const s = news2(v);
    setMsg(`Enregistré sur l'appareil · NEWS2 ${s.score}${s.risk === "eleve" || s.risk === "moyen" ? " : prévenir le médecin" : ""}`);
    if (navigator.onLine) { const r = await syncQueue(); setQueue(offline.queue()); if (r.sent) setMsg(`${r.sent} saisie(s) envoyée(s).`); }
  }

  if (!patients.list.length) return <p className="rounded-lg border border-warn/40 bg-warn-soft p-4 text-sm">Aucune liste de patients sur cet appareil. Ouvrez la page « Soins infirmiers » une fois avec la connexion pour la charger.</p>;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs text-muted">Liste des patients enregistrée le {new Date(patients.at).toLocaleString("fr-FR")}.</p>
      <select data-offline-patient className="rounded-lg border border-line px-3 py-2" value={sel} onChange={(e) => setSel(e.target.value)}>
        <option value="">— Choisir le patient —</option>
        {patients.list.map((x) => <option key={x.admissionId} value={x.admissionId}>{x.ward} · lit {x.bed} · {x.name}</option>)}
      </select>
      {p && (p.allergies ?? []).length > 0 && <p className="font-semibold text-danger">Allergies : {p.allergies.join(", ")}</p>}
      {p && (
        <form action={save} className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[["sys", "TA systolique"], ["dia", "TA diastolique"], ["hr", "Fréquence cardiaque"], ["rr", "Fréquence respiratoire"], ["spo2", "SpO₂ (%)"], ["temp", "Température"]].map(([k, l]) => (
            <label key={k} className="flex flex-col text-sm">{l}<input name={k} inputMode="decimal" className="rounded-lg border border-line px-3 py-2" /></label>
          ))}
          <label className="flex flex-col text-sm">Conscience<select name="consciousness" className="rounded-lg border border-line px-3 py-2"><option value="A">Alerte</option><option value="C">Confusion</option><option value="V">Voix</option><option value="P">Douleur</option><option value="U">Aucune réponse</option></select></label>
          <label className="col-span-2 flex flex-col text-sm sm:col-span-4">Remarque<input name="notes" className="rounded-lg border border-line px-3 py-2" /></label>
          <button className="col-span-2 rounded-lg bg-primary px-4 py-2 font-semibold text-white sm:col-span-4">Enregistrer sur l&apos;appareil</button>
        </form>
      )}
      {msg && <p data-offline-msg className="rounded-lg bg-ok-soft p-3 text-sm">{msg}</p>}
      <p data-offline-queue className="text-sm">{queue.length} saisie(s) en attente d&apos;envoi.</p>
    </div>
  );
}
