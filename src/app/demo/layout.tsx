import type { Metadata } from "next";
import { DemoProvider } from "@/demo/store";
import { Shell } from "@/demo/shell";

export const metadata: Metadata = { title: { default: "Démonstration", template: "%s · Démo Gravity Santé" } };

export default function DemoLayout({ children }: { children: React.ReactNode }) {
  return <DemoProvider><Shell>{children}</Shell></DemoProvider>;
}
