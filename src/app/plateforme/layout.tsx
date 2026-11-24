import Link from "next/link";
import { requireOperator } from "@/lib/platform";
import { signOut } from "../(auth)/actions";
import { PlatformNav } from "./nav";

export const metadata = { title: { default: "Console de la plateforme", template: "%s · Console de la plateforme" } };

export default async function Layout({ children }: { children: React.ReactNode }) {
  const op = await requireOperator();
  return (
    <div className="min-h-screen bg-bg">
      <header className="border-b border-line bg-[#14251f] text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-6 py-3">
          <Link href="/plateforme" className="flex items-center gap-2 font-bold"><span className="grid h-8 w-8 place-items-center rounded-lg bg-white/15">G</span>Console de la plateforme</Link>
          <PlatformNav />
          <div className="ml-auto flex items-center gap-3 text-sm text-white/70">
            <span data-operator>{op.email}</span>
            <Link href="/compte/securite" className="hover:text-white">Sécurité du compte</Link>
            <form action={signOut}><button className="rounded-md bg-white/10 px-3 py-1 hover:bg-white/20">Se déconnecter</button></form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-6 py-8">{children}</main>
    </div>
  );
}
