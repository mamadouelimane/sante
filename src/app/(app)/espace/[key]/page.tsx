import { WorkspaceHome } from "../home";

export const metadata = { title: "Ma file" };
export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  return <WorkspaceHome wsKey={key} />;
}
