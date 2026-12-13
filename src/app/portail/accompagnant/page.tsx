import { AccessForm } from "./access-form";

export const metadata = { title: "Accès accompagnant — portail patient", robots: { index: false } };

export default function Page() {
  return <main className="mx-auto grid min-h-screen max-w-md content-center gap-4 p-5">
    <h1 className="text-2xl font-bold">Rendez-vous partagé</h1>
    <p>Saisissez le code que le patient vous a remis.</p>
    <AccessForm />
  </main>;
}
