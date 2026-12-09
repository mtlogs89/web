import { CuocChatAdmin } from "./cuoc-chat-admin";

export const dynamic = "force-dynamic";

export default async function AdminChatCuoc({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CuocChatAdmin id={id} />;
}
