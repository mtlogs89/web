import { docTin, layCuoc } from "@/lib/chat-web";

export const dynamic = "force-dynamic";

/**
 * Khung chat của khách đọc lại cuộc chat: GET ?id=&khoa=&sau=<ISO>.
 * Dùng khi tải lại trang và hỏi định kỳ để thấy tin nhân viên trả lời.
 */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const c = await layCuoc(u.searchParams.get("id"), u.searchParams.get("khoa"));
  if (!c) return Response.json({ error: "Không tìm thấy cuộc chat." }, { status: 404 });
  const sauRaw = u.searchParams.get("sau");
  const sau = sauRaw && !Number.isNaN(Date.parse(sauRaw)) ? new Date(sauRaw) : undefined;
  return Response.json(
    { trangThai: c.trangThai, nhanVien: c.nhanVien, tin: await docTin(c.id, sau) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
