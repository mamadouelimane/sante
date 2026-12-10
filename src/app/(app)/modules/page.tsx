import Link from "next/link";
import { PageHeader, LinkButton } from "@/components/ui";
import { MODULES, PATHS, poleOf } from "@/lib/ecosystem";
import { canNavigate } from "@/lib/navigation-access";
import { getStaff } from "@/lib/session";

export const metadata = { title: "Modules et parcours", robots: { index: false, follow: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ vue?: string }> }) {
  const [staff, params] = await Promise.all([getStaff(), searchParams]);
  const parcours = params.vue === "parcours";
  const modules = MODULES.flatMap((module) => {
    const parts = module.parts.filter(([href]) => canNavigate(staff, href));
    const entry = canNavigate(staff, module.href) ? module.href : parts[0]?.[0];
    return entry ? [{ ...module, parts, entry }] : [];
  });
  const paths = PATHS.map((group) => ({ ...group, items: group.items.filter(([, href]) => canNavigate(staff, href)) }))
    .filter(({ items }) => items.length > 0);

  return <>
    <PageHeader title="Modules et parcours" subtitle="Retrouvez les outils activés pour vos rôles."
      actions={<>
        <LinkButton href="/modules" variant={parcours ? "secondary" : "primary"} aria-current={parcours ? undefined : "page"}>Par module</LinkButton>
        <LinkButton href="/modules?vue=parcours" variant={parcours ? "primary" : "secondary"} aria-current={parcours ? "page" : undefined}>Par tâche</LinkButton>
      </>} />
    {parcours ? <div className="grid gap-4 lg:grid-cols-2">
      {paths.map((group) => <section key={group.verb} className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-lg font-semibold">{group.verb}</h2>
        <ul className="mt-3 divide-y divide-line">
          {group.items.map(([title, href]) => <li key={href}><Link href={href} className="block py-2.5 text-sm font-medium text-primary hover:underline">{title}</Link></li>)}
        </ul>
      </section>)}
    </div> : <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
      {modules.map((module) => <article key={module.code} className="flex flex-col rounded-2xl border border-line border-t-4 bg-surface p-5" style={{ borderTopColor: poleOf(module.pole).color }}>
        <h2 className="text-xl font-semibold">{module.title}</h2>
        <p className="mt-1 text-sm text-muted">{module.subtitle}</p>
        <ul className="my-4 flex flex-1 flex-wrap content-start gap-2">
          {module.parts.map(([href, label]) => <li key={href}><Link href={href} className="block rounded-lg border border-line px-2.5 py-1.5 text-sm hover:border-primary">{label}</Link></li>)}
        </ul>
        <Link href={module.entry} className="self-start rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-white">Ouvrir {module.title}</Link>
      </article>)}
    </div>}
    {((parcours && paths.length === 0) || (!parcours && modules.length === 0)) &&
      <p className="rounded-xl border border-line bg-surface p-5 text-muted">Aucun outil de ce catalogue n’est disponible pour vos rôles.</p>}
  </>;
}
