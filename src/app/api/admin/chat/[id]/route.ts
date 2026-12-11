import { duocXem, layNguoiDung } from "@/lib/auth";
import { danhDauDaXem, docTin, doiTrangThai, layCuocAdmin, nhanVienTraLoi, tatAi, tenAdmin } from "@/lib/chat-web";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Nhân viên đọc cuộc chat (đánh dấu đã xem — khỏi nhắc Telegram trong lúc đang theo dõi). */
export async function GET(req: Request, { params }: Ctx) {
  const nd = await layNguoiDung();
  if (!nd) return Response.json({ error: "Chưa đăng nhập." }, { status: 401 });
  const { id } = await params;
  const c = await layCuocAdmin(id);
  // Sales mở cuộc của người khác: trả như không có (không lộ là có cuộc đó).
  if (!c || !duocXem(nd, c.salesId)) return Response.json({ error: "Không có cuộc chat này." }, { status: 404 });
  await danhDauDaXem(id);
  const { khoa: _khoa, ...cuoc } = c;
  void _khoa;
  return Response.json({ cuoc, tin: await docTin(id, undefined, 200) }, { headers: { "Cache-Control": "no-store" } });
}

/** POST { noiDung } gửi tin cho khách; { hanhDong: "tat-ai" | "tra-ai" | "xong" } tắt AI để tự nhắn, bật lại AI, hoặc đóng cuộc. */
export async function POST(req: Request, { params }: Ctx) {
  const nd = await layNguoiDung();
  if (!nd) return Response.json({ error: "Chưa đăng nhập." }, { status: 401 });
  const adminId = nd.id;
  const { id } = await params;
  const c = await layCuocAdmin(id);
  if (!c || !duocXem(nd, c.salesId)) return Response.json({ error: "Không có cuộc chat này." }, { status: 404 });
  const b = (await req.json().catch(() => null)) as { noiDung?: unknown; hanhDong?: unknown } | null;
  if (b?.hanhDong === "tat-ai") {
    await tatAi(id, await tenAdmin(adminId));
    return Response.json({ ok: true });
  }
  if (b?.hanhDong === "tra-ai" || b?.hanhDong === "xong") {
    await doiTrangThai(id, b.hanhDong === "tra-ai" ? "ai" : "xong");
    return Response.json({ ok: true });
  }
  const noiDung = typeof b?.noiDung === "string" ? b.noiDung.trim() : "";
  if (!noiDung) return Response.json({ error: "Tin trống." }, { status: 400 });
  const { tin, loiGui } = await nhanVienTraLoi(id, await tenAdmin(adminId), noiDung);
  // Cuộc Zalo OA mà gửi về Zalo không được: tin vẫn lưu, báo lại cho nhân viên biết khách chưa nhận.
  return Response.json({ ok: !loiGui, tin, loiGui });
}
