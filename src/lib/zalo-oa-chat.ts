import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { cheDoTroLy, troLyTraLoi } from "@/lib/tro-ly-ai";
import { troLyThu } from "@/lib/tro-ly-thu";
import { baoKhachNhan, baoLoiGuiZalo, layHoacTaoCuocZalo, lichSuChoAi, luuTin } from "@/lib/chat-web";
import { guiNhieuTin, layKetNoi, layTenZalo } from "@/lib/zalo-oa";

/**
 * KHÁCH NHẮN ZALO OA → CÙNG TRỢ LÝ VỚI KHUNG CHAT WEB (chủ dặn 08/12/2026: "zalo OA trả lời tin nhắn khách
 * theo cách Min tư vấn, báo giá").
 *
 * - Tin khách vào (webhook) → lưu vào cuộc chat của khách đó (kenh "zalo-oa") → báo sales Telegram/Zalo như web.
 * - Khách hay nhắn mấy tin liền nhau: chờ CHO_GOM rồi trợ lý trả lời một lượt cho cả mấy tin.
 * - Trợ lý trả lời đúng như trên web (cùng hướng dẫn, cùng công cụ báo giá, cùng "gọi nhân viên"), chỉ thêm
 *   mấy luật riêng của Zalo (lib/tro-ly-ai.ts, KENH_ZALO_OA). Câu trả lời tách thành từng bong bóng.
 * - Nhân viên trả lời (ở /admin/chat hoặc ngay trong OA Admin của Zalo) → trợ lý im. Nhân viên bỏ cuộc quá
 *   NV_GIU_CUOC mà khách nhắn lại thì trợ lý trả lời tiếp, vẫn báo nhân viên.
 * - Admin tắt "trợ lý tự trả lời" ở /admin/zalo-oa thì vẫn lưu tin và báo nhân viên, chỉ không trả lời tự động.
 */

export type SuKienZalo = {
  app_id?: string;
  event_name?: string;
  sender?: { id?: string; admin_id?: string };
  recipient?: { id?: string };
  message?: {
    text?: string;
    msg_id?: string;
    attachments?: { type?: string; payload?: Record<string, unknown> }[];
  };
  timestamp?: string;
  user_id_by_app?: string;
};

/** Chờ khách nhắn xong mấy tin liền nhau rồi mới trả lời. */
const CHO_GOM = 4_000;
/** Nhân viên nhận cuộc mà quá lâu không nhắn: khách nhắn lại thì trợ lý trả lời tiếp. */
const NV_GIU_CUOC = 12 * 3_600_000;
/** Khách im quá lâu rồi nhắn lại: báo sales như khách mới ("khách cũ nhắn lại"). */
const KHACH_CU_SAU = 6 * 3_600_000;

const hen = new Map<string, ReturnType<typeof setTimeout>>();
const dangChay = new Set<string>();
const chayLai = new Set<string>();

const NHAN_TEP: Record<string, string> = {
  image: "Hình",
  gif: "Ảnh gif",
  video: "Video",
  audio: "Ghi âm",
  file: "Tệp",
  sticker: "Sticker",
  location: "Vị trí",
  link: "Liên kết",
  business_card: "Danh thiếp",
};

/** Chữ lưu vào cuộc chat cho một tin Zalo: tin chữ giữ nguyên; tệp thì "[Hình] <đường dẫn>"… */
export function moTaTin(ev: SuKienZalo): string {
  const loai = (ev.event_name ?? "").replace(/^(user|oa)_send_/, "");
  const m = ev.message ?? {};
  const text = typeof m.text === "string" ? m.text.trim() : "";
  if (loai === "text") return text.slice(0, 1500);
  const p = m.attachments?.[0]?.payload ?? {};
  const chuoi = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
  let them = "";
  if (loai === "location") {
    const td = (p.coordinates ?? {}) as Record<string, unknown>;
    const lat = chuoi(td.latitude);
    const lng = chuoi(td.longitude);
    if (lat && lng) them = `https://www.google.com/maps?q=${encodeURIComponent(lat)},${encodeURIComponent(lng)}`;
  } else if (loai === "file") {
    them = [chuoi(p.name), chuoi(p.url)].filter(Boolean).join(" ");
  } else if (loai !== "sticker") {
    them = chuoi(p.url);
  }
  return `[${NHAN_TEP[loai] ?? loai}]${text ? ` ${text}` : ""}${them ? ` ${them}` : ""}`.slice(0, 1500);
}

function trungTin(e: unknown) {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
}

/** Xử lý một sự kiện webhook đã kiểm chữ ký. Gọi sau khi đã trả 200 cho Zalo. */
export async function xuLySuKienZalo(ev: SuKienZalo) {
  await prisma.zaloOa.update({ where: { id: "oa" }, data: { suKienLuc: new Date() } }).catch(() => {});
  const ten = ev.event_name ?? "";
  if (ten.startsWith("user_send_")) return khachNhan(ev);
  // OA gửi tin: có admin_id là nhân viên nhắn bằng OA Admin (oa.zalo.me); không có là tin web gửi qua API → bỏ.
  if (ten.startsWith("oa_send_") && ev.sender?.admin_id) return nhanVienNhanTuOa(ev);
}

async function khachNhan(ev: SuKienZalo) {
  const zaloId = ev.sender?.id;
  const noiDung = moTaTin(ev);
  if (!zaloId || !noiDung) return;
  const { cuoc, moi } = await layHoacTaoCuocZalo(zaloId);
  const khachImLau = !moi && (!cuoc.khachMoiLuc || Date.now() - cuoc.khachMoiLuc.getTime() > KHACH_CU_SAU);

  try {
    await luuTin(cuoc.id, "khach", noiDung, null, ev.message?.msg_id);
  } catch (e) {
    if (trungTin(e)) return; // Zalo gửi lại sự kiện đã nhận
    throw e;
  }

  if (moi) {
    const tenZalo = await layTenZalo(zaloId);
    if (tenZalo) await prisma.chatCuoc.update({ where: { id: cuoc.id }, data: { ten: tenZalo } });
  }

  // Cuộc đã xong, hoặc nhân viên nhận mà bỏ lâu: trả lại cho trợ lý.
  if (cuoc.trangThai === "xong") {
    await prisma.chatCuoc.update({ where: { id: cuoc.id }, data: { trangThai: "ai", aiTat: false } });
  } else if (cuoc.trangThai === "nhan-vien" && !cuoc.aiTat) {
    // Sales đã bấm "Tắt AI" thì giữ im tới khi sales bật lại; chỉ tự trả lại khi sales trả lời rồi bỏ lâu.
    const nvCuoi = await prisma.chatTin.findFirst({
      where: { cuocId: cuoc.id, vai: "nhan-vien" },
      orderBy: { createdAt: "desc" },
    });
    if (!nvCuoi || Date.now() - nvCuoi.createdAt.getTime() > NV_GIU_CUOC) {
      await prisma.chatCuoc.update({ where: { id: cuoc.id }, data: { trangThai: "ai" } });
    }
  }

  await baoKhachNhan(cuoc.id, noiDung, moi || khachImLau, khachImLau);

  // Sticker thường chỉ là "ok", "cảm ơn" — không cần trợ lý nhắn lại.
  if (ev.event_name === "user_send_sticker") return;
  henTraLoi(cuoc.id, zaloId);
}

async function nhanVienNhanTuOa(ev: SuKienZalo) {
  const zaloId = ev.recipient?.id;
  const noiDung = moTaTin(ev);
  if (!zaloId || !noiDung) return;
  const { cuoc } = await layHoacTaoCuocZalo(zaloId);
  try {
    await luuTin(cuoc.id, "nhan-vien", noiDung, "Nhân viên (OA Admin)", ev.message?.msg_id);
  } catch (e) {
    if (trungTin(e)) return;
    throw e;
  }
  const t = hen.get(cuoc.id);
  if (t) clearTimeout(t);
  hen.delete(cuoc.id);
  await prisma.chatCuoc.update({
    where: { id: cuoc.id },
    data: { trangThai: "nhan-vien", nhanVien: cuoc.nhanVien ?? "Nhân viên (OA Admin)", nvXemLuc: new Date() },
  });
}

function henTraLoi(cuocId: string, zaloId: string) {
  const cu = hen.get(cuocId);
  if (cu) clearTimeout(cu);
  hen.set(
    cuocId,
    setTimeout(() => {
      hen.delete(cuocId);
      void traLoi(cuocId, zaloId);
    }, CHO_GOM),
  );
}

/** Mỗi cuộc chỉ một lượt trả lời chạy cùng lúc; khách nhắn thêm trong lúc đó thì chạy thêm một lượt sau. */
async function traLoi(cuocId: string, zaloId: string) {
  if (dangChay.has(cuocId)) {
    chayLai.add(cuocId);
    return;
  }
  dangChay.add(cuocId);
  try {
    do {
      chayLai.delete(cuocId);
      await motLuot(cuocId, zaloId).catch((e) => console.error("[zalo-oa] lỗi trả lời", e));
    } while (chayLai.has(cuocId));
  } finally {
    dangChay.delete(cuocId);
  }
}

/** Mỗi lượt là tiền thật: chặn một khách nhắn dồn và chặn tổng cả ngày (chung bộ đếm với khung chat web). */
function quaGioiHan(zaloId: string) {
  const caWebMoiNgay = Number(process.env.TRO_LY_GIOI_HAN_NGAY) || 1500;
  return (
    !rateLimit(`zalo-oa:${zaloId}`, 20, 10 * 60_000) ||
    !rateLimit(`zalo-oa-ngay:${zaloId}`, 100, 86_400_000) ||
    !rateLimit("tro-ly-ca-web", caWebMoiNgay, 86_400_000)
  );
}

async function motLuot(cuocId: string, zaloId: string) {
  const k = await layKetNoi();
  if (!k.batTraLoi) return; // Admin tắt trợ lý tự trả lời: chỉ lưu và báo nhân viên.
  const cheDo = cheDoTroLy();
  if (cheDo === "tat") return;
  const cuoc = await prisma.chatCuoc.findUnique({ where: { id: cuocId } });
  if (!cuoc || cuoc.trangThai === "nhan-vien" || cuoc.aiTat) return;
  const lichSu = await lichSuChoAi(cuocId);
  if (!lichSu.length || lichSu[lichSu.length - 1].role !== "user") return; // đã có người trả lời
  if (quaGioiHan(zaloId)) {
    console.warn("[zalo-oa] vượt giới hạn, để nhân viên trả lời", cuocId);
    return;
  }

  const ctx = { ip: `zalo-oa:${zaloId}`, userAgent: "Zalo OA webhook", via: "zalo-oa" as const, cuocId, tenKhach: cuoc.ten };
  const tl = cheDo === "thu" ? troLyThu(lichSu, ctx) : troLyTraLoi(lichSu, ctx);
  let traLoi = "";
  let tach = false;
  for await (const ev of tl) {
    if (ev.t === "text") {
      traLoi = (tach && traLoi ? traLoi.trimEnd() + "\n\n" : traLoi) + ev.v;
      tach = false;
    } else if (ev.t === "tool") tach = true;
  }
  if (!traLoi.trim()) return;

  // Trong lúc trợ lý soạn, nhân viên đã vào trả lời → thôi, không gửi đè.
  const lai = await prisma.chatCuoc.findUnique({ where: { id: cuocId } });
  if (lai?.trangThai === "nhan-vien" || lai?.aiTat) return;

  await luuTin(cuocId, "ai", traLoi);
  try {
    await guiNhieuTin(zaloId, traLoi);
  } catch (e) {
    const loi = e instanceof Error ? e.message : String(e);
    console.error("[zalo-oa] gửi lỗi", loi);
    await baoLoiGuiZalo(cuocId, loi);
  }
}
