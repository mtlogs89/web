import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";

/**
 * ZALO OA — gọi Open API của Zalo Official Account (theo tài liệu chính thức developers.zalo.me, đọc 08/12/2026):
 * - Webhook: Zalo POST JSON tới /api/zalo-oa/webhook, header X-ZEvent-Signature:
 *   mac = sha256(appId + data + timeStamp + OAsecretKey), data là chuỗi JSON thô, timeStamp là trường "timestamp".
 *   Phải trả 200 trong tối đa 2 giây; Zalo gửi lại (30 giây … 1 giờ) khi không kết nối được.
 * - Tin tư vấn: POST https://openapi.zalo.me/v3.0/oa/message/cs, header access_token, body
 *   { recipient: { user_id }, message: { text } }, tối đa 2.000 ký tự. Khách phải tương tác với OA trong 7 ngày;
 *   từ 1/1/2026 tin tư vấn trong khung 48 giờ miễn phí, không giới hạn.
 * - Mã truy cập: access token sống 25 giờ; refresh token sống 3 tháng và CHỈ DÙNG MỘT LẦN — mỗi lần làm mới Zalo
 *   trả cặp mới, cặp cũ hết hiệu lực. Vì vậy cặp mã nằm trong DB (bảng ZaloOa), không nằm trong .env.
 *   Làm mới: POST https://oauth.zaloapp.com/v4/oa/access_token (form), header secret_key = khoá bí mật ứng dụng.
 *
 * Chế độ:
 * - "that": web thật (production), đã dán đủ App ID, khoá bí mật ứng dụng, OA Secret Key, refresh token.
 * - "gia": chạy trên máy (npm run dev) — nhận sự kiện thử (ký bằng khoá thử), KHÔNG gọi Zalo, tin "gửi" chỉ ghi log.
 * - "chua-du": web thật nhưng chưa dán đủ khoá — nhận sự kiện thì trả 200 rồi bỏ qua.
 */

export type CheDoZaloOa = "that" | "gia" | "chua-du";

/** Khoá ký sự kiện thử trên máy khi chưa dán OA Secret Key — không dùng được trên web thật. */
const KHOA_THU_MAY = "khoa-thu-tren-may";

const API = "https://openapi.zalo.me";
const OAUTH = "https://oauth.zaloapp.com/v4/oa/access_token";

export const GIOI_HAN_TIN = 2000;

export class LoiZaloOa extends Error {
  constructor(
    readonly ma: string,
    message: string,
  ) {
    super(message);
  }
}

export async function layKetNoi() {
  return (await prisma.zaloOa.findUnique({ where: { id: "oa" } })) ?? (await prisma.zaloOa.create({ data: { id: "oa" } }));
}

export function cheDoTu(k: { appId: string | null; appSecret: string | null; oaSecretKey: string | null; refreshToken: string | null }): CheDoZaloOa {
  if (process.env.NODE_ENV !== "production") return "gia";
  return k.appId && k.appSecret && k.oaSecretKey && k.refreshToken ? "that" : "chua-du";
}

export async function cheDoZaloOa(): Promise<CheDoZaloOa> {
  return cheDoTu(await layKetNoi());
}

// ─── Chữ ký webhook ──────────────────────────────────────────────────────────

function sha256(s: string) {
  return createHash("sha256").update(s, "utf8").digest("hex");
}

/** Tính chữ ký như Zalo: sha256(appId + data + timeStamp + OAsecretKey). */
export function tinhChuKy(appId: string, data: string, timeStamp: string, oaSecretKey: string) {
  return sha256(appId + data + timeStamp + oaSecretKey);
}

/** Khoá dùng để kiểm chữ ký: OA Secret Key đã dán; trên máy chưa dán thì dùng khoá thử. */
export function khoaKy(k: { oaSecretKey: string | null }): string | null {
  if (k.oaSecretKey) return k.oaSecretKey;
  return process.env.NODE_ENV !== "production" ? KHOA_THU_MAY : null;
}

/** Header có thể là "mac=<hex>" hoặc chỉ "<hex>". So sánh thời gian cố định. */
export function chuKyDung(header: string | null, appId: string, data: string, timeStamp: string, oaSecretKey: string) {
  if (!header) return false;
  const nhan = header.trim().replace(/^mac\s*=\s*/i, "").toLowerCase();
  const dung = tinhChuKy(appId, data, timeStamp, oaSecretKey);
  const a = Buffer.from(nhan);
  const b = Buffer.from(dung);
  return a.length === b.length && timingSafeEqual(a, b);
}

// ─── Mã truy cập ─────────────────────────────────────────────────────────────

let dangLamMoi: Promise<string> | null = null;

async function ghiLoi(loi: string) {
  await prisma.zaloOa.update({ where: { id: "oa" }, data: { loi: loi.slice(0, 300), loiLuc: new Date() } }).catch(() => {});
}

/** Đổi refresh token lấy cặp mã mới. Hai lượt cùng làm mới: lượt sau đọc lại cặp lượt trước đã lưu. */
async function lamMoiMa(): Promise<string> {
  const k = await layKetNoi();
  if (!k.appId || !k.appSecret || !k.refreshToken) {
    throw new LoiZaloOa("chua-ket-noi", "Chưa dán đủ App ID, khoá bí mật ứng dụng và refresh token.");
  }
  const cu = k.refreshToken;
  const res = await fetch(OAUTH, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", secret_key: k.appSecret },
    body: new URLSearchParams({ refresh_token: cu, app_id: k.appId, grant_type: "refresh_token" }),
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  const j = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  const access = typeof j?.access_token === "string" ? j.access_token : "";
  const refresh = typeof j?.refresh_token === "string" ? j.refresh_token : "";
  if (!access || !refresh) {
    // Không ghi nội dung trả về (có thể chứa mã) — chỉ ghi mã lỗi / lý do.
    const lyDo = [j?.error, j?.error_name, j?.error_reason, j?.message].filter((x) => typeof x === "string" || typeof x === "number").join(" · ");
    // Có thể lượt khác vừa làm mới xong (refresh token cũ đã bị dùng): đọc lại.
    const moi = await layKetNoi();
    if (moi.refreshToken && moi.refreshToken !== cu && moi.accessToken) return moi.accessToken;
    await ghiLoi(`Làm mới mã truy cập thất bại (HTTP ${res.status}${lyDo ? ` · ${lyDo}` : ""}) — dán lại refresh token ở /admin/zalo-oa.`);
    throw new LoiZaloOa("lam-moi-that-bai", `Làm mới mã truy cập thất bại (HTTP ${res.status}).`);
  }
  const giay = Number(j?.expires_in) || 90_000;
  const n = await prisma.zaloOa.updateMany({
    where: { id: "oa", refreshToken: cu },
    data: {
      accessToken: access,
      refreshToken: refresh,
      hetHanLuc: new Date(Date.now() + giay * 1000),
      refreshLuc: new Date(),
      loi: null,
    },
  });
  if (n.count === 0) {
    // Ai đó (Admin dán mã mới) vừa đổi trong lúc mình làm mới — dùng cái trong DB.
    const moi = await layKetNoi();
    if (moi.accessToken) return moi.accessToken;
  }
  return access;
}

/** Access token còn hạn (còn trên 10 phút) thì dùng; không thì làm mới — mỗi tiến trình chỉ làm mới một lượt. */
export async function layMaTruyCap(batBuocLamMoi = false): Promise<string> {
  const k = await layKetNoi();
  if (!batBuocLamMoi && k.accessToken && k.hetHanLuc && k.hetHanLuc.getTime() - Date.now() > 10 * 60_000) {
    return k.accessToken;
  }
  dangLamMoi ??= lamMoiMa().finally(() => {
    dangLamMoi = null;
  });
  return dangLamMoi;
}

/** Admin dán refresh token mới (lấy ở Zalo API Explorer): lưu rồi làm mới ngay để kiểm tra. */
export async function datRefreshToken(refreshToken: string) {
  await prisma.zaloOa.upsert({
    where: { id: "oa" },
    update: { refreshToken, accessToken: null, hetHanLuc: null },
    create: { id: "oa", refreshToken },
  });
  if (process.env.NODE_ENV !== "production") return { ok: true as const, gia: true };
  await layMaTruyCap(true);
  return { ok: true as const, gia: false };
}

/**
 * Refresh token sống 3 tháng kể từ lần cấp gần nhất; OA lâu không có tin thì chuỗi mã sẽ chết.
 * Gọi khi nhân viên mở màn chat: mã cấp đã hơn 30 ngày thì làm mới luôn cho sống tiếp.
 */
export async function giuMaSong() {
  const k = await layKetNoi();
  if (cheDoTu(k) !== "that" || !k.refreshLuc) return;
  if (Date.now() - k.refreshLuc.getTime() < 30 * 86_400_000) return;
  await layMaTruyCap(true).catch((e) => console.warn("[zalo-oa] giữ mã sống thất bại", e instanceof Error ? e.message : e));
}

// ─── Gọi API ─────────────────────────────────────────────────────────────────

type KetQua = { error?: unknown; message?: unknown; data?: Record<string, unknown> };

/** Lỗi do mã truy cập (hết hạn / sai): làm mới rồi thử lại một lần. Mã lỗi cụ thể tài liệu chưa nêu, nên dò theo chữ. */
function loiDoMa(j: KetQua | null, status: number) {
  const m = typeof j?.message === "string" ? j.message.toLowerCase() : "";
  return status === 401 || m.includes("access token") || m.includes("access_token") || j?.error === -216 || j?.error === -124;
}

async function goiApi(duongDan: string, init: { method: "GET" | "POST"; body?: unknown }, thuLai = true): Promise<KetQua> {
  const ma = await layMaTruyCap();
  const res = await fetch(API + duongDan, {
    method: init.method,
    headers: { access_token: ma, ...(init.body ? { "Content-Type": "application/json" } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  const j = (await res.json().catch(() => null)) as KetQua | null;
  if (j && j.error === 0) return j;
  if (thuLai && loiDoMa(j, res.status)) {
    await layMaTruyCap(true);
    return goiApi(duongDan, init, false);
  }
  const ma_loi = String(j?.error ?? `HTTP ${res.status}`);
  const lyDo = typeof j?.message === "string" ? j.message : "không rõ";
  throw new LoiZaloOa(ma_loi, `Zalo trả lỗi ${ma_loi}: ${lyDo}`);
}

/**
 * Gửi một tin tư vấn dạng chữ. Chế độ giả: không gọi Zalo, chỉ ghi log và trả mã giả.
 * Trả msg_id Zalo cấp (để nhận ra sự kiện "oa_send_text" của chính mình).
 */
export async function guiTinTuVan(userId: string, text: string): Promise<string> {
  const noiDung = text.trim().slice(0, GIOI_HAN_TIN);
  if (!noiDung) throw new LoiZaloOa("tin-trong", "Tin trống.");
  const k = await layKetNoi();
  const cheDo = cheDoTu(k);
  if (cheDo === "gia") {
    console.info(`[zalo-oa] (giả, không gửi thật) → ${userId}: ${noiDung}`);
    return `gia-${randomBytes(8).toString("hex")}`;
  }
  if (cheDo !== "that") throw new LoiZaloOa("chua-ket-noi", "Zalo OA chưa kết nối đủ.");
  try {
    const j = await goiApi("/v3.0/oa/message/cs", { method: "POST", body: { recipient: { user_id: userId }, message: { text: noiDung } } });
    await prisma.zaloOa.update({ where: { id: "oa" }, data: { guiLuc: new Date() } }).catch(() => {});
    return String(j.data?.message_id ?? "");
  } catch (e) {
    await ghiLoi(e instanceof Error ? e.message : String(e));
    throw e;
  }
}

/** Tách câu trả lời thành từng bong bóng như nhân viên nhắn Zalo (cách nhau một dòng trống), mỗi tin ≤ 2.000 ký tự. */
export function chiaBongBong(text: string): string[] {
  const out: string[] = [];
  for (const doan of text.split(/\n\s*\n/)) {
    let d = doan.trim();
    while (d.length > GIOI_HAN_TIN) {
      const cat = d.lastIndexOf(" ", GIOI_HAN_TIN);
      const i = cat > GIOI_HAN_TIN / 2 ? cat : GIOI_HAN_TIN;
      out.push(d.slice(0, i).trim());
      d = d.slice(i).trim();
    }
    if (d) out.push(d);
  }
  return out;
}

/** Gửi lần lượt từng bong bóng, cách nhau chút cho đúng thứ tự. Trả các msg_id. */
export async function guiNhieuTin(userId: string, text: string): Promise<string[]> {
  const ids: string[] = [];
  const ds = chiaBongBong(text);
  for (let i = 0; i < ds.length; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, 700));
    ids.push(await guiTinTuVan(userId, ds[i]));
  }
  return ids;
}

/** Tên hiển thị Zalo của khách (không bắt buộc — lỗi thì thôi). */
export async function layTenZalo(userId: string): Promise<string | null> {
  if ((await cheDoZaloOa()) !== "that") return null;
  try {
    const j = await goiApi(`/v3.0/oa/user/detail?data=${encodeURIComponent(JSON.stringify({ user_id: userId }))}`, { method: "GET" });
    const ten = j.data?.display_name;
    return typeof ten === "string" && ten.trim() ? ten.trim().slice(0, 80) : null;
  } catch {
    return null;
  }
}
