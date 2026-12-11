import { randomBytes } from "node:crypto";
import { layNguoiDung } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { docTin } from "@/lib/chat-web";
import { khoaKy, layKetNoi, tinhChuKy } from "@/lib/zalo-oa";

export const dynamic = "force-dynamic";

/**
 * CHỈ TRÊN MÁY — khung "thử nhắn như khách Zalo" ở /admin/zalo-oa.
 * POST: dựng một sự kiện Zalo (ký đúng công thức của Zalo) rồi gọi webhook của chính web — đi đúng đường tin thật đi.
 * GET ?zaloId=…: đọc cuộc chat của khách thử để hiện trong khung.
 */
function chan() {
  return process.env.NODE_ENV === "production";
}

export async function POST(req: Request) {
  if (chan()) return Response.json({ error: "Chỉ dùng trên máy." }, { status: 404 });
  if ((await layNguoiDung())?.vaiTro !== "admin") return Response.json({ error: "Chỉ admin." }, { status: 401 });
  const b = (await req.json().catch(() => null)) as { zaloId?: unknown; ten?: unknown; text?: unknown; loai?: unknown } | null;
  const zaloId = typeof b?.zaloId === "string" && /^thu-[a-z0-9]{4,32}$/.test(b.zaloId) ? b.zaloId : null;
  const text = typeof b?.text === "string" ? b.text.trim().slice(0, 1500) : "";
  const loai = b?.loai === "image" || b?.loai === "sticker" ? b.loai : "text";
  if (!zaloId || (loai === "text" && !text)) return Response.json({ error: "Thiếu tin." }, { status: 400 });

  const k = await layKetNoi();
  const khoa = khoaKy(k);
  if (!khoa) return Response.json({ error: "Chưa có khoá ký." }, { status: 400 });
  const appId = k.appId ?? "app-thu-tren-may";
  const msgId = `thu-${randomBytes(8).toString("hex")}`;
  const ev = {
    app_id: appId,
    sender: { id: zaloId },
    user_id_by_app: zaloId,
    recipient: { id: "oa-thu" },
    event_name: `user_send_${loai}`,
    message:
      loai === "text"
        ? { text, msg_id: msgId }
        : {
            text,
            msg_id: msgId,
            attachments: [
              loai === "image"
                ? { type: "image", payload: { thumbnail: "https://example.com/hinh-thu.jpg", url: "https://example.com/hinh-thu.jpg" } }
                : { type: "sticker", payload: { id: "sticker-thu", url: "https://example.com/sticker.png" } },
            ],
          },
    timestamp: String(Date.now()),
  };
  const data = JSON.stringify(ev);
  const mac = tinhChuKy(appId, data, ev.timestamp, khoa);
  const r = await fetch(new URL("/api/zalo-oa/webhook", req.url), {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-ZEvent-Signature": `mac=${mac}` },
    body: data,
  });
  if (!r.ok) return Response.json({ error: `Webhook trả ${r.status}` }, { status: 502 });

  // Tên khách thử: đợi webhook tạo cuộc (chạy sau khi trả 200) rồi gắn tên.
  const ten = typeof b?.ten === "string" ? b.ten.trim().slice(0, 60) : "";
  if (ten) {
    for (let i = 0; i < 10; i++) {
      const c = await prisma.chatCuoc.findUnique({ where: { zaloId } });
      if (c) {
        if (!c.ten) await prisma.chatCuoc.update({ where: { id: c.id }, data: { ten } });
        break;
      }
      await new Promise((x) => setTimeout(x, 200));
    }
  }
  return Response.json({ ok: true });
}

export async function GET(req: Request) {
  if (chan()) return Response.json({ error: "Chỉ dùng trên máy." }, { status: 404 });
  if ((await layNguoiDung())?.vaiTro !== "admin") return Response.json({ error: "Chỉ admin." }, { status: 401 });
  const zaloId = new URL(req.url).searchParams.get("zaloId") ?? "";
  if (!/^thu-[a-z0-9]{4,32}$/.test(zaloId)) return Response.json({ error: "Sai mã khách thử." }, { status: 400 });
  const c = await prisma.chatCuoc.findUnique({ where: { zaloId } });
  if (!c) return Response.json({ cuoc: null, tin: [] }, { headers: { "Cache-Control": "no-store" } });
  return Response.json(
    { cuoc: { id: c.id, trangThai: c.trangThai, ten: c.ten }, tin: await docTin(c.id, undefined, 100) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
