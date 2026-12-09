import { after } from "next/server";
import { chuKyDung, khoaKy, layKetNoi } from "@/lib/zalo-oa";
import { xuLySuKienZalo, type SuKienZalo } from "@/lib/zalo-oa-chat";

export const dynamic = "force-dynamic";

/**
 * Webhook Zalo OA — đăng ký ở developers.zalo.me: https://minhthienlogs.com/api/zalo-oa/webhook
 * Zalo đòi trả 200 trong tối đa 2 giây, nên kiểm chữ ký xong là trả ngay, việc trả lời chạy sau (after()).
 * Chữ ký sai → 401 (không xử lý). Chưa dán OA Secret Key → trả 200 rồi bỏ qua, để Zalo không tắt webhook.
 * Đã có OA Secret Key mà chưa có mã truy cập: vẫn lưu tin, báo nhân viên (chỉ chưa gửi trả lời được).
 */
export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > 100_000) return Response.json({ error: "too large" }, { status: 413 });

  let ev: SuKienZalo;
  try {
    ev = JSON.parse(raw) as SuKienZalo;
  } catch {
    return Response.json({ error: "bad json" }, { status: 400 });
  }

  const k = await layKetNoi();
  const khoa = khoaKy(k);
  if (!khoa) {
    console.warn("[zalo-oa] nhận sự kiện nhưng chưa dán OA Secret Key — bỏ qua");
    return Response.json({ ok: true, boQua: "chua-ket-noi" });
  }

  const appId = typeof ev.app_id === "string" ? ev.app_id : "";
  const timeStamp = typeof ev.timestamp === "string" ? ev.timestamp : String(ev.timestamp ?? "");
  if (!chuKyDung(req.headers.get("x-zevent-signature"), appId, raw, timeStamp, khoa)) {
    console.warn("[zalo-oa] sai chữ ký, bỏ", ev.event_name ?? "");
    return Response.json({ error: "bad signature" }, { status: 401 });
  }
  if (k.appId && appId !== k.appId) {
    console.warn("[zalo-oa] sự kiện của ứng dụng khác, bỏ");
    return Response.json({ error: "wrong app" }, { status: 401 });
  }
  after(() => xuLySuKienZalo(ev).catch((e) => console.error("[zalo-oa] lỗi xử lý sự kiện", e)));
  return Response.json({ ok: true });
}

/** Để mở thử đường dẫn trên trình duyệt thấy còn sống. */
export function GET() {
  return Response.json({ ok: true, kenh: "zalo-oa-webhook" });
}
