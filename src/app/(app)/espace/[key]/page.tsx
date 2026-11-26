import { WorkspaceHome } from "../home";

export const metadata = { title: "Ma file" };
export const dynamic = "force-dynamic";

export default async function Page({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ refuse?: string }> }) {
  const { key } = await params;
  const { refuse } = await searchParams;
  return <WorkspaceHome wsKey={key} refused={refuse} />;
}
