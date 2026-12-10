"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Badge, Field, Notice, Select, Textarea } from "@/components/ui";
import { CRISIS_ENTRY_TYPES, crisisContext, crisisEntries, saveCrisisEntry, syncCrisisEntries, type CrisisContext } from "@/lib/crisis-offline";

export function CrisisOfflineEntry() {
  const [context, setContext] = useState<CrisisContext | null>(null);
  const [pending, setPending] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const syncing = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

  const sync = useCallback(async (active: CrisisContext) => {
    if (syncing.current || !navigator.onLine) return;
    syncing.current = true;
    try {
      const result = await syncCrisisEntries(active);
      setError(result.error);
      if (result.accepted) setMessage(`${result.accepted} saisie(s) confirmée(s) par le serveur.`);
    } catch {
      setError("Envoi indisponible. Les saisies restent en attente sur cet appareil.");
    } finally {
      syncing.current = false;
      setPending(crisisEntries(active).length);
    }
  }, []);

  useEffect(() => {
    try {
      const active = crisisContext();
      setContext(active);
      if (!active) return;
      const refresh = () => setPending(crisisEntries(active).length);
      const reconnect = () => { void sync(active); };
      refresh();
      reconnect();
      window.addEventListener("online", reconnect);
      window.addEventListener("storage", refresh);
      return () => {
        window.removeEventListener("online", reconnect);
        window.removeEventListener("storage", refresh);
      };
    } catch {
      setError("Le stockage local est indisponible.");
    }
  }, [sync]);

  function save(form: FormData) {
    if (!context) return;
    try {
      const entry = String(form.get("entry") ?? "").trim();
      const kind = String(form.get("kind") ?? "");
      if (!Object.hasOwn(CRISIS_ENTRY_TYPES, kind) || entry.length < 3 || entry.length > 1000) {
        setError("Renseignez les faits (3 à 1 000 caractères).");
        return;
      }
      if (crisisEntries(context).length >= 30) {
        setError("La file locale est pleine. Synchronisez-la ou utilisez la fiche papier.");
        return;
      }
      saveCrisisEntry({ ...context, id: crypto.randomUUID(), at: new Date().toISOString(), kind, entry });
      setPending(crisisEntries(context).length);
      setError("");
      setMessage("Ligne enregistrée sur cet appareil.");
      formRef.current?.reset();
      void sync(context);
    } catch {
      setError("Impossible d’enregistrer sur cet appareil. Utilisez la fiche papier.");
    }
  }

  return <>
    {error && <Notice tone="danger">{error}</Notice>}
    {message && <Notice tone="ok">{message}</Notice>}
    {!context ? <Notice>Depuis le plan blanc actif, préparez cet appareil avec la connexion avant la coupure.</Notice> : <>
      <p><Badge>{context.eventCode}</Badge> · {pending} saisie(s) en attente</p>
      <p className="text-sm text-muted">Consignez les faits opérationnels avec les références de crise. Évitez les noms et les données cliniques sur cet appareil.</p>
      <form ref={formRef} onSubmit={(event) => { event.preventDefault(); save(new FormData(event.currentTarget)); }} className="grid gap-3">
        <Field label="Type"><Select name="kind">
          {Object.entries(CRISIS_ENTRY_TYPES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </Select></Field>
        <Field label="Faits"><Textarea name="entry" required minLength={3} maxLength={1000} /></Field>
        <button type="submit" className="rounded-lg bg-primary px-4 py-2 font-semibold text-white">Enregistrer</button>
      </form>
      {pending > 0 && <button type="button" className="text-primary underline" onClick={() => { void sync(context); }}>Synchroniser maintenant</button>}
    </>}
  </>;
}
