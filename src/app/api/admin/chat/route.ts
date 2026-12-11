import { layNguoiDung } from "@/lib/auth";
import { dsCuoc } from "@/lib/chat-web";

export const dynamic = "force-dynamic";

/** Danh sách cuộc chat cho trang /admin/chat (tự làm mới vài giây một lần). */
export async function GET() {
  const nd = await layNguoiDung();
  if (!nd) return Response.json({ error: "Chưa đăng nhập." }, { status: 401 });
  // Sales chỉ thấy cuộc chia cho mình; admin thấy hết (10/12/2026).
  return Response.json({ cuoc: await dsCuoc(nd) }, { headers: { "Cache-Control": "no-store" } });
}
