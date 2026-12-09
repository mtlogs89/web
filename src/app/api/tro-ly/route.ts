import type Anthropic from "@anthropic-ai/sdk";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { site } from "@/lib/site";
import { cheDoTroLy, troLyTraLoi, type SuKien } from "@/lib/tro-ly-ai";
import { troLyThu } from "@/lib/tro-ly-thu";
import { baoKhachNhan, layCuoc, lichSuChoAi, luuTin, taoCuoc } from "@/lib/chat-web";

export const dynamic = "force-dynamic";

/**
 * Khung chat trợ lý AI gọi vào đây: POST { messages: [{ role: "user" | "assistant", text }] }.
 * Trả về từng dòng JSON (NDJSON) để chữ hiện dần: {t:"text"} chữ, {t:"tool"} đang tra cứu,
 * {t:"lead"} đã gửi số cho nhân viên, {t:"done"} xong, {t:"error"} lỗi.
 */

const BAN = `Dạ trợ lý đang bận, mình gọi hoặc nhắn Zalo ${site.phoneDisplay} để được tư vấn ngay giúp em ạ.`;

/** Mỗi lần gọi là tiền thật — chặn spam theo IP và chặn tổng cả web mỗi ngày. */
function quaGioiHan(ip: string): boolean {
  const caWebMoiNgay = Number(process.env.TRO_LY_GIOI_HAN_NGAY) || 1500;
  return (
    !rateLimit(`tro-ly:${ip}`, 20, 10 * 60_000) ||
    !rateLimit(`tro-ly-ngay:${ip}`, 100, 86_400_000) ||
    !rateLimit("tro-ly-ca-web", caWebMoiNgay, 86_400_000)
  );
}

export async function POST(req: Request) {
  const cheDo = cheDoTroLy();
  if (cheDo === "tat") return Response.json({ error: BAN }, { status: 503 });

  const ip = clientIp(req);
  if (quaGioiHan(ip)) return Response.json({ error: BAN }, { status: 429 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Body must be JSON." }, { status: 400 });
  }

  // Khung chat trên web gửi { luu: true, text, cuoc } — lưu cuộc chat trên máy chủ, báo sales, nhân viên vào được.
  if ((body as { luu?: unknown } | null)?.luu === true) return chatCoLuu(req, body as BodyLuu, ip, cheDo);

  // Không có "luu": lịch sử do trình duyệt gửi, kể cả câu "của trợ lý" — ai rành máy tính cũng giả được lời trợ lý
  // hay lời nhân viên (rà 09/12/2026). Khung chat trên web luôn gửi "luu", nên đường này chỉ còn cho bộ thử,
  // bộ chấm chạy trên máy (scripts/thu-tro-ly-20261121.py, scripts/cham-theo-min.py); web thật từ chối.
  if (process.env.NODE_ENV === "production") {
    return Response.json({ error: "Khung chat vừa cập nhật, mình tải lại trang giúp em ạ." }, { status: 410 });
  }

  // Chỉ nhận chữ, 16 tin gần nhất, mỗi tin tối đa 1.500 ký tự, tổng tối đa 12.000.
  const raw = (body as { messages?: unknown } | null)?.messages;
  if (!Array.isArray(raw)) return Response.json({ error: "Missing messages." }, { status: 400 });
  const lichSu: Anthropic.Beta.BetaMessageParam[] = [];
  for (const m of raw.slice(-16)) {
    if (!m || typeof m !== "object") continue;
    const { role, text } = m as { role?: unknown; text?: unknown };
    if ((role !== "user" && role !== "assistant") || typeof text !== "string" || !text.trim()) continue;
    lichSu.push({ role, content: text.trim().slice(0, 1500) });
  }
  const doDai = () => lichSu.reduce((n, m) => n + String(m.content).length, 0);
  while (lichSu.length > 1 && doDai() > 12_000) lichSu.shift();
  while (lichSu.length && lichSu[0].role !== "user") lichSu.shift();
  if (!lichSu.length || lichSu[lichSu.length - 1].role !== "user") {
    return Response.json({ error: "Last message must be from the user." }, { status: 400 });
  }

  // Chỉ trên máy: bộ chấm giả kênh Zalo OA (thêm phần lời dặn riêng của Zalo) và tên khách (để thử xưng hô).
  const thu = body as { kenh?: unknown; ten?: unknown };
  const ctx = {
    ip,
    userAgent: req.headers.get("user-agent") ?? "",
    via: thu.kenh === "zalo-oa" ? ("zalo-oa" as const) : ("chat" as const),
    tenKhach: typeof thu.ten === "string" && thu.ten.trim() ? thu.ten.trim().slice(0, 80) : null,
  };
  const ma = new TextEncoder();
  const luong = new ReadableStream<Uint8Array>({
    async start(controller) {
      const gui = (ev: SuKien) => {
        try {
          controller.enqueue(ma.encode(JSON.stringify(ev) + "\n"));
        } catch {
          // Khách đã đóng khung chat — bỏ qua.
        }
      };
      try {
        // req.signal: khách đóng trang thì dừng luôn lệnh gọi Claude, khỏi tốn tiền.
        // Chưa có key mà đang chạy trên máy → bản thử không AI (cùng công cụ thật, không tốn tiền).
        const traLoi = cheDo === "thu" ? troLyThu(lichSu, ctx, req.signal) : troLyTraLoi(lichSu, ctx, req.signal);
        for await (const ev of traLoi) gui(ev);
        gui({ t: "done" });
      } catch (e) {
        if (!req.signal.aborted) {
          console.error("[tro-ly] lỗi", e);
          gui({ t: "error", v: BAN });
        }
      } finally {
        try {
          controller.close();
        } catch {
          // đã đóng
        }
      }
    },
  });

  return new Response(luong, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      // nginx: đừng gom lại rồi mới gửi — để chữ hiện dần.
      "X-Accel-Buffering": "no",
    },
  });
}

type BodyLuu = { text?: unknown; cuoc?: { id?: unknown; khoa?: unknown } | null; trang?: unknown };
type SuKienLuu = SuKien | { t: "cuoc"; id: string; khoa: string } | { t: "nhan-vien"; ten: string | null };

const HEADERS = {
  "Content-Type": "application/x-ndjson; charset=utf-8",
  "Cache-Control": "no-store, no-transform",
  "X-Accel-Buffering": "no",
};

/** Một lượt chat có lưu: ghi tin khách → báo sales → AI trả lời (trừ khi nhân viên đang trả lời) → ghi tin AI. */
async function chatCoLuu(req: Request, b: BodyLuu, ip: string, cheDo: "that" | "thu") {
  const text = typeof b.text === "string" ? b.text.trim().slice(0, 1500) : "";
  if (!text) return Response.json({ error: "Missing text." }, { status: 400 });
  const trang = typeof b.trang === "string" ? b.trang : null;

  const cu = await layCuoc(b.cuoc?.id, b.cuoc?.khoa);
  const cuoc = cu ?? (await taoCuoc(ip, trang));
  await luuTin(cuoc.id, "khach", text);
  // "Có khách nhắn trên web là phải nhắn cho sales biết ngay" — tin đầu báo luôn, tin sau nhắc có gộp.
  await baoKhachNhan(cuoc.id, text, !cu);

  const ctx = { ip, userAgent: req.headers.get("user-agent") ?? "", via: "chat" as const, cuocId: cuoc.id, tenKhach: cuoc.ten };
  const ma = new TextEncoder();
  const luong = new ReadableStream<Uint8Array>({
    async start(controller) {
      const gui = (ev: SuKienLuu) => {
        try {
          controller.enqueue(ma.encode(JSON.stringify(ev) + "\n"));
        } catch {
          // khách đã đóng
        }
      };
      gui({ t: "cuoc", id: cuoc.id, khoa: cuoc.khoa });
      let traLoi = "";
      try {
        if (cuoc.trangThai === "nhan-vien" || cuoc.aiTat) {
          // Nhân viên đang trả lời: AI im, khung chat hiện "nhân viên đang trả lời".
          gui({ t: "nhan-vien", ten: cuoc.nhanVien });
        } else {
          const lichSu = await lichSuChoAi(cuoc.id);
          const tl = cheDo === "thu" ? troLyThu(lichSu, ctx, req.signal) : troLyTraLoi(lichSu, ctx, req.signal);
          let tach = false;
          for await (const ev of tl) {
            if (ev.t === "text") {
              traLoi = (tach && traLoi ? traLoi.trimEnd() + "\n\n" : traLoi) + ev.v;
              tach = false;
            } else if (ev.t === "tool") tach = true;
            gui(ev);
          }
        }
        gui({ t: "done" });
      } catch (e) {
        if (!req.signal.aborted) {
          console.error("[tro-ly] lỗi", e);
          gui({ t: "error", v: BAN });
        }
      } finally {
        if (traLoi.trim()) await luuTin(cuoc.id, "ai", traLoi).catch(() => {});
        try {
          controller.close();
        } catch {
          // đã đóng
        }
      }
    },
  });
  return new Response(luong, { headers: HEADERS });
}
