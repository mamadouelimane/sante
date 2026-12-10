import { getStaff } from "@/lib/session";

export const metadata = { robots: { index: false, follow: false } };

export default async function Layout({ children }: { children: React.ReactNode }) {
  await getStaff();
  return children;
}
