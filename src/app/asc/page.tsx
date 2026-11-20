import { AgentApp } from "./app";

export const metadata = { title: "Agent communautaire", robots: { index: false, follow: false } };

/** Application des agents de santé communautaires : fonctionne sans réseau une fois ouverte. */
export default function Page() {
  return (
    <main className="mx-auto min-h-screen max-w-md bg-bg p-4">
      <AgentApp />
    </main>
  );
}
