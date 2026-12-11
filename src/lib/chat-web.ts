import "server-only";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import type { NguoiDung } from "@/lib/auth";
import { bangTenSales, chonSales, tenSales } from "@/lib/chia-sales";
import { prisma } from "@/lib/prisma";
import { site } from "@/lib/site";
import { guiTelegram } from "@/lib/telegram";
import { guiZaloBot } from "@/lib/zalo-bot";
import { guiNhieuTin } from "@/lib/zalo-oa";

/**
 * KHUNG CHAT CÓ NHÂN VIÊN — chủ chốt 23/11/2026: nhân viên vào trả lời "ngay trong khung chat", và
 * "có khách nhắn trên web là phải nhắn cho sales biết ngay".
 *
 * - Mỗi cuộc chat lưu trên máy chủ (ChatCuoc + ChatTin). Trình duyệt khách giữ id + khoa (mã bí mật
 *   ngẫu nhiên) — chỉ ai có khoa mới đọc được cuộc đó.
 * - Báo sales qua kênh Telegram lead có sẵn: tin đầu của cuộc mới; khách nhắn tiếp mà chưa nhân viên
 *   nào xem thì nhắc lại, gộp tối đa 1 tin / NHAC_SAU; khách để địa chỉ + số thì báo riêng "cần lấy hàng".
 * - Nhân viên đã vào (trangThai "nhan-vien") thì trợ lý AI im.
 * - Kênh Zalo OA (lib/zalo-oa-chat.ts) dùng chung bảng, chung màn nhân viên: kenh "zalo-oa", mỗi khách Zalo
 *   một cuộc (zaloId). Nhân viên trả lời ở /admin/chat thì tin đi thẳng về Zalo của khách.
 * - Chạy trên máy (dev) không bắn Telegram thật, chỉ ghi log.
 */

export type VaiTin = "khach" | "ai" | "nhan-vien";
export type TinChat = { id: string; vai: VaiTin; noiDung: string; tenNguoi: string | null; createdAt: string };

/** Khách nhắn tiếp mà chưa ai vào: nhắc sales lại sau ít nhất ngần này. */
const NHAC_SAU = 2 * 60_000;
/** Nhân viên mở xem trong khoảng này thì coi như đang theo dõi, khỏi nhắc. */
const NV_DANG_XEM = 2 * 60_000;

const linkAdmin = (id: string) => `${site.url}/admin/chat/${id}`;
const gioVN = () => new Date().toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });

function khoaKhop(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Lấy cuộc chat theo id + khoa; sai khoa coi như không có. */
export async function layCuoc(id: unknown, khoa: unknown) {
  if (typeof id !== "string" || typeof khoa !== "string" || !id || !khoa) return null;
  const c = await prisma.chatCuoc.findUnique({ where: { id } });
  return c && khoaKhop(c.khoa, khoa) ? c : null;
}

export async function taoCuoc(ip: string, trang: string | null) {
  return prisma.chatCuoc.create({
    // Tự chia cho sales xoay vòng (lib/chia-sales.ts, chủ dặn 10/12/2026).
    data: { khoa: randomBytes(24).toString("hex"), ip, trang: trang?.slice(0, 200) || null, salesId: await chonSales() },
  });
}

export async function luuTin(cuocId: string, vai: VaiTin, noiDung: string, tenNguoi?: string | null, zaloMsgId?: string | null) {
  const nd = noiDung.trim().slice(0, 4000);
  if (!nd) return null;
  const tin = await prisma.chatTin.create({
    data: { cuocId, vai, noiDung: nd, tenNguoi: tenNguoi ?? null, zaloMsgId: zaloMsgId || null },
  });
  await prisma.chatCuoc.update({
    where: { id: cuocId },
    data: vai === "khach" ? { khachMoiLuc: tin.createdAt } : {},
  });
  return tin;
}

export async function docTin(cuocId: string, sau?: Date, gioiHan = 80): Promise<TinChat[]> {
  const ds = await prisma.chatTin.findMany({
    where: { cuocId, ...(sau ? { createdAt: { gt: sau } } : {}) },
    orderBy: { createdAt: "desc" },
    take: gioiHan,
  });
  return ds.reverse().map((t) => ({
    id: t.id,
    vai: t.vai as VaiTin,
    noiDung: t.noiDung,
    tenNguoi: t.tenNguoi,
    createdAt: t.createdAt.toISOString(),
  }));
}

/** Lịch sử gửi cho AI: 16 tin gần nhất; tin nhân viên đưa vào như lời của bên mình (assistant). */
export async function lichSuChoAi(cuocId: string): Promise<{ role: "user" | "assistant"; content: string }[]> {
  const ds = await docTin(cuocId, undefined, 16);
  const out: { role: "user" | "assistant"; content: string }[] = [];
  for (const t of ds) {
    const role = t.vai === "khach" ? "user" : "assistant";
    const nd = t.vai === "nhan-vien" ? `(Nhân viên ${t.tenNguoi ?? "Minh Thiện"} trả lời) ${t.noiDung}` : t.noiDung;
    const cuoi = out[out.length - 1];
    if (cuoi && cuoi.role === role) cuoi.content += `\n\n${nd}`;
    else out.push({ role, content: nd });
  }
  while (out.length && out[0].role !== "user") out.shift();
  return out;
}

/** Khách Zalo OA: mỗi người một cuộc, nhắn lại thì dùng tiếp cuộc cũ. */
export async function layHoacTaoCuocZalo(zaloId: string) {
  const cu = await prisma.chatCuoc.findUnique({ where: { zaloId } });
  if (cu) return { cuoc: cu, moi: false };
  try {
    const c = await prisma.chatCuoc.create({
      data: { khoa: randomBytes(24).toString("hex"), kenh: "zalo-oa", zaloId, salesId: await chonSales() },
    });
    return { cuoc: c, moi: true };
  } catch (e) {
    // Hai tin đầu tới cùng lúc: tin sau dùng cuộc tin trước vừa tạo.
    const c = await prisma.chatCuoc.findUnique({ where: { zaloId } });
    if (c) return { cuoc: c, moi: false };
    throw e;
  }
}

const tenKenh = (kenh: string) => (kenh === "zalo-oa" ? "Zalo OA" : "web");

/** Trên máy (dev) không gửi Telegram thật: giữ 40 tin báo gần nhất để trang /admin/xem-thu hiện ra. */
type BaoThu = { luc: string; viec: string; text: string };
const kho = globalThis as unknown as { __mtBaoThu?: BaoThu[] };
export function dsBaoThu(): BaoThu[] {
  return [...(kho.__mtBaoThu ?? [])].reverse();
}

export async function bao(text: string, viec: string) {
  if (process.env.NODE_ENV !== "production") {
    console.info(`[chat-web] (dev) bỏ qua Telegram — ${viec}:\n${text}`);
    const ds = (kho.__mtBaoThu ??= []);
    ds.push({ luc: new Date().toISOString(), viec, text });
    if (ds.length > 40) ds.shift();
    return;
  }
  // Gửi sau khi đã trả lời khách — Telegram chập thì thử lại tới ~2 phút, khách không phải chờ.
  // Báo cả Telegram lẫn nhóm Zalo của sales (Bot Zalo, chủ dặn 08/12/2026); thiếu cấu hình bên nào thì bỏ bên đó.
  after(() => Promise.allSettled([guiTelegram(text, viec), guiZaloBot(text, viec)]).then(() => undefined));
}

/**
 * Khách vừa nhắn: báo sales khi là tin đầu của cuộc, hoặc nhắc lại khi chưa nhân viên nào xem gần đây
 * (gộp — tối đa 1 tin / NHAC_SAU). Gọi sau khi đã trả lời khách (after()).
 */
export async function baoKhachNhan(cuocId: string, cau: string, laTinDau: boolean, khachCuQuayLai = false) {
  const c = await prisma.chatCuoc.findUnique({ where: { id: cuocId } });
  if (!c) return;
  const bayGio = Date.now();
  const nvDangXem = c.nvXemLuc && bayGio - c.nvXemLuc.getTime() < NV_DANG_XEM;
  const vuaBao = c.baoLuc && bayGio - c.baoLuc.getTime() < NHAC_SAU;
  if (!laTinDau && (nvDangXem || vuaBao)) return;
  await prisma.chatCuoc.update({ where: { id: cuocId }, data: { baoLuc: new Date() } });
  const tieuDe = laTinDau
    ? khachCuQuayLai
      ? `💬 Khách cũ nhắn lại ${tenKenh(c.kenh)}`
      : `💬 Có khách mới nhắn ${c.kenh === "zalo-oa" ? "Zalo OA" : "trên web"}`
    : c.trangThai === "nhan-vien"
      ? `💬 Khách nhắn tiếp, ${c.nhanVien ?? "nhân viên"} chưa xem`
      : "💬 Khách nhắn tiếp, chưa nhân viên nào vào";
  const dong = [
    c.kenh === "zalo-oa" && !laTinDau ? `${tieuDe} (Zalo OA)` : tieuDe,
    c.ten && `👤 ${c.ten}`,
    `🗨️ "${cau.slice(0, 300)}"`,
    c.sdt && `📞 ${c.sdt}`,
    c.trang && `📄 Đang xem: ${c.trang}`,
    await dongPhuTrach(c.salesId),
    `🕒 ${gioVN()}`,
    `👉 Vào trả lời: ${linkAdmin(c.id)}`,
  ].filter(Boolean);
  await bao(dong.join("\n"), laTinDau ? "báo khách mới" : "nhắc khách nhắn tiếp");
}

/** Trợ lý mời nhân viên vào khung chat (câu khó, khách chưa để số): chuyển "chờ nhân viên", báo ngay. */
export async function goiNhanVien(cuocId: string, lyDo: string, cau: string) {
  const c = await prisma.chatCuoc.findUnique({ where: { id: cuocId } });
  if (!c) return;
  await prisma.chatCuoc.update({
    where: { id: cuocId },
    data: { baoLuc: new Date(), ...(c.trangThai === "ai" ? { trangThai: "cho" } : {}) },
  });
  const dong = [
    c.kenh === "zalo-oa" ? "🙋 Khách Zalo OA cần nhân viên tư vấn — vào chat ngay" : "🙋 Khách cần nhân viên tư vấn — vào chat ngay",
    c.ten && `👤 ${c.ten}`,
    lyDo && `❓ ${lyDo}`,
    cau && `🗨️ "${cau}"`,
    c.sdt && `📞 ${c.sdt}`,
    c.trang && `📄 Đang xem: ${c.trang}`,
    await dongPhuTrach(c.salesId),
    `🕒 ${gioVN()}`,
    `👉 Vào trả lời: ${linkAdmin(cuocId)}`,
  ].filter(Boolean);
  await bao(dong.join("\n"), "báo khách cần nhân viên");
}

/** Khách để địa chỉ + số (qua công cụ request_callback): lưu vào cuộc, chuyển "chờ nhân viên", báo riêng. */
export async function baoCanLayHang(
  cuocId: string,
  k: { ten?: string | null; sdt: string; diaChi?: string | null; tomTat?: string | null },
) {
  const c = await prisma.chatCuoc.update({
    where: { id: cuocId },
    data: {
      sdt: k.sdt,
      ...(k.ten ? { ten: k.ten } : {}),
      ...(k.diaChi ? { diaChi: k.diaChi } : {}),
      baoLuc: new Date(),
    },
  });
  if (c.trangThai === "ai") await prisma.chatCuoc.update({ where: { id: cuocId }, data: { trangThai: "cho" } });
  const dong = [
    (k.diaChi ? "🚚 Khách cần lấy hàng — vào chat ngay" : "📞 Khách để số trong chat — vào chat ngay") +
      (c.kenh === "zalo-oa" ? " (Zalo OA)" : ""),
    k.ten && `👤 ${k.ten}`,
    `📞 ${k.sdt}`,
    k.diaChi && `📍 ${k.diaChi}`,
    k.tomTat && `💬 ${k.tomTat}`,
    await dongPhuTrach(c.salesId),
    `🕒 ${gioVN()}`,
    `👉 Vào trả lời: ${linkAdmin(cuocId)}`,
  ].filter(Boolean);
  await bao(dong.join("\n"), "báo khách cần lấy hàng");
}

/** Dòng "Phụ trách" trong tin báo sales — ai được chia khách này thì vào trả lời (10/12/2026). */
async function dongPhuTrach(salesId: string | null | undefined): Promise<string | null> {
  const ten = await tenSales(salesId);
  return ten ? `🧑‍💼 Phụ trách: ${ten}` : null;
}

/** Gửi tin Zalo OA cho khách không được (mã hết hạn, khách quá 7 ngày chưa tương tác…): báo nhân viên trả lời tay — tối đa 1 lần / 30 phút. */
export async function baoLoiGuiZalo(cuocId: string, loi: string) {
  const k = await prisma.zaloOa.findUnique({ where: { id: "oa" } });
  if (k?.baoLoiLuc && Date.now() - k.baoLoiLuc.getTime() < 30 * 60_000) return;
  await prisma.zaloOa.update({ where: { id: "oa" }, data: { baoLoiLuc: new Date() } }).catch(() => {});
  const c = await prisma.chatCuoc.findUnique({ where: { id: cuocId } });
  const dong = [
    "⚠️ Zalo OA không gửi được tin cho khách — vào trả lời tay trên Zalo OA",
    c?.ten && `👤 ${c.ten}`,
    `❗ ${loi.slice(0, 200)}`,
    await dongPhuTrach(c?.salesId),
    `🕒 ${gioVN()}`,
    `👉 Xem cuộc chat: ${linkAdmin(cuocId)}`,
    `🔧 Kết nối: ${site.url}/admin/zalo-oa`,
  ].filter(Boolean);
  await bao(dong.join("\n"), "báo lỗi gửi Zalo OA");
}

// ─── Phía nhân viên (/admin/chat) ─────────────────────────────────────────────

export type CuocTomTat = {
  id: string;
  kenh: string;
  trangThai: string;
  ten: string | null;
  sdt: string | null;
  diaChi: string | null;
  nhanVien: string | null;
  aiTat: boolean;
  trang: string | null;
  cauDau: string | null;
  cauCuoi: string | null;
  chuaXem: boolean;
  capNhat: string;
  /** Tên sales phụ trách — chỉ gửi cho admin (sales chỉ thấy khách của mình). */
  phuTrach: string | null;
};

/**
 * Danh sách cuộc chat 7 ngày gần nhất, cuộc khách đang chờ lên đầu.
 * Sales chỉ thấy cuộc chia cho mình; admin thấy hết, kèm tên sales phụ trách (chủ dặn 10/12/2026).
 */
export async function dsCuoc(nd?: NguoiDung | null): Promise<CuocTomTat[]> {
  const laSales = nd?.vaiTro === "sales";
  const tenTheoId = laSales ? null : await bangTenSales();
  const ds = await prisma.chatCuoc.findMany({
    where: { updatedAt: { gt: new Date(Date.now() - 7 * 86_400_000) }, ...(laSales ? { salesId: nd.id } : {}) },
    orderBy: { updatedAt: "desc" },
    take: 200,
    include: { tin: { where: { vai: "khach" }, orderBy: { createdAt: "asc" } } },
  });
  const out = ds.map((c) => ({
    id: c.id,
    kenh: c.kenh,
    trangThai: c.trangThai,
    ten: c.ten,
    sdt: c.sdt,
    diaChi: c.diaChi,
    nhanVien: c.nhanVien,
    aiTat: c.aiTat,
    trang: c.trang,
    cauDau: c.tin[0]?.noiDung ?? null,
    cauCuoi: c.tin[c.tin.length - 1]?.noiDung ?? null,
    chuaXem: Boolean(c.khachMoiLuc && (!c.nvXemLuc || c.khachMoiLuc > c.nvXemLuc)),
    capNhat: c.updatedAt.toISOString(),
    phuTrach: tenTheoId && c.salesId ? (tenTheoId.get(c.salesId) ?? null) : null,
  }));
  const hang = (c: CuocTomTat) => (c.trangThai === "cho" ? 0 : c.chuaXem && c.trangThai !== "xong" ? 1 : 2);
  return out.sort((a, b) => hang(a) - hang(b));
}

/** Số cuộc khách nhắn mà chưa nhân viên nào xem — hiện ở menu admin. */
export async function demCuocChuaXem(nd?: NguoiDung | null): Promise<number> {
  return (await dsCuoc(nd)).filter((c) => c.chuaXem && c.trangThai !== "xong").length;
}

export async function tenAdmin(adminId: string): Promise<string> {
  const a = await prisma.adminUser.findUnique({ where: { id: adminId } });
  return a?.name && a.name !== "Admin" ? a.name : a?.username ?? "Nhân viên";
}

export async function danhDauDaXem(cuocId: string) {
  await prisma.chatCuoc.update({ where: { id: cuocId }, data: { nvXemLuc: new Date() } }).catch(() => {});
}

/**
 * Nhân viên gửi tin: AI im từ đây (trangThai "nhan-vien"). Cuộc Zalo OA thì gửi luôn về Zalo của khách;
 * gửi không được thì trả lỗi để màn nhân viên hiện (tin vẫn lưu, ghi chú chưa tới khách).
 */
export async function nhanVienTraLoi(cuocId: string, ten: string, noiDung: string) {
  const c = await prisma.chatCuoc.update({
    where: { id: cuocId },
    data: { trangThai: "nhan-vien", nhanVien: ten, nvXemLuc: new Date() },
  });
  let loiGui: string | null = null;
  if (c.kenh === "zalo-oa" && c.zaloId) {
    try {
      await guiNhieuTin(c.zaloId, noiDung);
    } catch (e) {
      loiGui = e instanceof Error ? e.message : String(e);
      console.error("[chat-web] gửi Zalo OA lỗi", loiGui);
    }
  }
  const tin = await luuTin(cuocId, "nhan-vien", loiGui ? `${noiDung}\n\n(⚠️ Chưa tới Zalo của khách: ${loiGui})` : noiDung, ten);
  return { tin, loiGui };
}

export async function doiTrangThai(cuocId: string, trangThai: "ai" | "xong") {
  await prisma.chatCuoc.update({ where: { id: cuocId }, data: { trangThai, aiTat: false } });
}

/**
 * Sales bấm "Tắt AI" để tự nhắn (chủ dặn 08/12/2026: tránh hai bên cùng nhắn một lúc). AI im ngay, kể cả lượt
 * đang soạn dở (Zalo OA kiểm lại trước khi gửi), và không tự bật lại sau 12 giờ như khi sales chỉ trả lời tin.
 */
export async function tatAi(cuocId: string, ten: string) {
  await prisma.chatCuoc.update({
    where: { id: cuocId },
    data: { trangThai: "nhan-vien", aiTat: true, nhanVien: ten, nvXemLuc: new Date() },
  });
}

export async function layCuocAdmin(cuocId: string) {
  return prisma.chatCuoc.findUnique({ where: { id: cuocId } });
}
