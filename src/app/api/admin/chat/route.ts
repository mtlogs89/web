import { getAdminId } from "@/lib/auth";
import { dsCuoc } from "@/lib/chat-web";

export const dynamic = "force-dynamic";

/** Danh sách cuộc chat cho trang /admin/chat (tự làm mới vài giây một lần). */
export async function GET() {
  if (!(await getAdminId())) return Response.json({ error: "Chưa đăng nhập." }, { status: 401 });
  return Response.json({ cuoc: await dsCuoc() }, { headers: { "Cache-Control": "no-store" } });
}
