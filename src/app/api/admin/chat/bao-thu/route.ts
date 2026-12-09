import { getAdminId } from "@/lib/auth";
import { dsBaoThu } from "@/lib/chat-web";

export const dynamic = "force-dynamic";

/** CHỈ TRÊN MÁY — các tin "báo sales" lẽ ra gửi Telegram / nhóm Zalo, để trang /admin/xem-thu hiện ra. */
export async function GET() {
  if (process.env.NODE_ENV === "production") return Response.json({ error: "Chỉ dùng trên máy." }, { status: 404 });
  if (!(await getAdminId())) return Response.json({ error: "Chưa đăng nhập." }, { status: 401 });
  return Response.json({ bao: dsBaoThu() }, { headers: { "Cache-Control": "no-store" } });
}
