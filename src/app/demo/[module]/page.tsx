import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MODULES, modById } from "@/demo/modules";
import { ModuleScreen } from "@/demo/screens";

export function generateStaticParams() {
  return MODULES.map((m) => ({ module: m.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ module: string }> }): Promise<Metadata> {
  const { module } = await params;
  return { title: modById(module)?.name ?? "Module" };
}

export default async function ModulePage({ params }: { params: Promise<{ module: string }> }) {
  const { module } = await params;
  if (!modById(module)) notFound();
  return <Suspense fallback={<div className="p-8 text-sm text-muted">Chargement…</div>}><ModuleScreen id={module} /></Suspense>;
}
