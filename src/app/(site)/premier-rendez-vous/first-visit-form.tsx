"use client";

import { useActionState, type ReactNode } from "react";
import { requestFirstVisit, trackFirstVisit } from "./actions";

export function FirstVisitForm({ children }: { children: ReactNode }) {
  const [receipt, submit, pending] = useActionState(requestFirstVisit, { state: "" });
  if (receipt.state === "recue") {
    return <div role="status" className="space-y-2 rounded-lg border p-4">
      <p>Demande reçue. Attendez l’appel du secrétariat ou de l’accueil avant de vous déplacer.</p>
      {receipt.reference ? <>
        <p>Conservez ce code privé pour suivre votre demande pendant 90 jours.</p>
        <input aria-label="Votre référence privée" className="w-full rounded border p-2 font-mono text-sm"
          readOnly value={receipt.reference.match(/.{4}/g)?.join("-") ?? receipt.reference}
          onFocus={(event) => event.currentTarget.select()} />
        <a className="underline" href="#suivi-demande">Suivre ma demande</a>
      </> : <p>Si vous avez déjà reçu une référence, utilisez-la pour le suivi.</p>}
    </div>;
  }

  const errors: Record<string, string> = {
    champs: "Vérifiez le numéro, le service et l’accord de rappel.",
    limite: "La limite de demandes est atteinte. Contactez l’accueil si vous avez besoin d’aide.",
    indisponible: "L’envoi a échoué. Réessayez ou contactez l’accueil.",
  };
  return <form action={submit} className="grid gap-3">
    {errors[receipt.state] && <p role="alert">{errors[receipt.state]}</p>}
    {children}
    <button disabled={pending} className="btn btn-ink justify-self-start">
      {pending ? "Envoi en cours…" : "Demander un rappel"}
    </button>
  </form>;
}

const statuses: Record<string, string> = {
  pending: "Demande reçue. Le secrétariat ou l’accueil vous rappellera.",
  retry: "Une tentative de rappel a été enregistrée. Le service reprendra contact.",
  contacted: "Le service a pris contact. Le créneau reste à confirmer.",
  booked: "Rendez-vous confirmé. Retrouvez les détails dans l’espace patient ou auprès du secrétariat.",
  arrived: "Votre arrivée a été enregistrée à l’accueil.",
  closed: "Cette demande est clôturée. Contactez le secrétariat si vous avez besoin d’aide.",
  unknown: "Référence introuvable ou expirée. Vérifiez votre saisie.",
  unavailable: "Le suivi est temporairement indisponible. Réessayez dans quelques instants.",
};

export function FirstVisitTracking() {
  const [status, lookup, pending] = useActionState(trackFirstVisit, "");
  return <section id="suivi-demande" className="mt-6 scroll-mt-20 border-t pt-5">
    <h2 className="text-xl">Suivre une demande de première visite</h2>
    <form action={lookup} className="mt-3 grid gap-3">
      <label className="grid gap-1">Référence privée
        <input name="reference" required maxLength={48} autoComplete="off" spellCheck={false}
          className="rounded border p-2 font-mono text-sm" />
      </label>
      <button disabled={pending} className="btn btn-ink justify-self-start">
        {pending ? "Recherche en cours…" : "Consulter le statut"}
      </button>
    </form>
    <p role="status" className="mt-3">{statuses[status] ?? ""}</p>
  </section>;
}
