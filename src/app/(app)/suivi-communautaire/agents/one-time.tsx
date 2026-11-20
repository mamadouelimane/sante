"use client";
import { useEffect } from "react";
export function OneTimeAgentCode({ value, name }: { value: string; name: string }) {
  useEffect(() => { void fetch("/suivi-communautaire/agents/oublier", { method: "POST" }); }, []);
  return (
    <div className="mb-4 rounded-lg border-2 border-primary bg-primary/5 p-3 text-sm" data-code-asc>
      Code d&apos;activation de <b>{name}</b> (affiché une seule fois) : <code className="font-mono text-lg font-bold" data-code>{value}</code>
      <p className="mt-1 text-xs text-muted">Sur le téléphone de l&apos;agent : ouvrir <b>/asc</b> avec le réseau, saisir ce code. L&apos;application fonctionne ensuite sans réseau.</p>
    </div>
  );
}
