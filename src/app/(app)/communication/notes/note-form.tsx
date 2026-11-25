import { Field, Input, Select, Textarea } from "@/components/ui";
import { ROLE_LABEL } from "@/lib/labels";
import { ALL_ROLES } from "@/lib/types";
import { NOTE_KIND } from "@/lib/communication";

type N = { kind?: string; title?: string; body?: string; audience?: string[]; department_id?: string | null; require_ack?: boolean; pinned?: boolean; signatory?: string | null; expires_on?: string | null };

/** Champs d'une note (création et brouillon). */
export function NoteFields({ n = {}, deps, team }: { n?: N; deps: { id: string; name: string }[]; team: boolean }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Type"><Select name="kind" defaultValue={n.kind ?? "note_service"}>{Object.entries(NOTE_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Field label="Titre" className="sm:col-span-2"><Input name="title" required defaultValue={n.title ?? ""} /></Field>
        <Field label="Service destinataire" hint="Vide : tout l'établissement"><Select name="department_id" defaultValue={n.department_id ?? ""}><option value="">Tout l&apos;établissement</option>{deps.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</Select></Field>
        <Field label="Signataire"><Input name="signatory" defaultValue={n.signatory ?? ""} placeholder="Le Directeur" /></Field>
        <Field label="Valable jusqu'au" hint="Facultatif"><Input type="date" name="expires_on" defaultValue={n.expires_on ?? ""} /></Field>
      </div>
      <fieldset><legend className="mb-2 text-sm font-semibold">Destinataires (rien de coché : tout le personnel)</legend>
        <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">{ALL_ROLES.map((r) => <label key={r} className="flex items-center gap-2"><input type="checkbox" name="audience" value={r} defaultChecked={(n.audience ?? []).includes(r)} />{ROLE_LABEL[r]}</label>)}</div></fieldset>
      <div className="flex flex-wrap gap-6 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" name="require_ack" value="1" defaultChecked={n.require_ack ?? true} /> Accusé de lecture demandé</label>
        {team && <label className="flex items-center gap-2"><input type="checkbox" name="pinned" value="1" defaultChecked={n.pinned ?? false} /> Épingler en tête des informations</label>}
      </div>
      <Field label="Texte"><Textarea name="body" rows={14} defaultValue={n.body ?? ""} className="font-mono text-sm" /></Field>
      <p className="-mt-2 text-xs text-muted">Mise en forme : « ## » pour un titre, « - » pour une liste, « 1. » pour des étapes, **gras**.</p>
    </div>
  );
}
