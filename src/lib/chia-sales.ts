import "server-only";
import { prisma } from "@/lib/prisma";

/**
 * TỰ CHIA KHÁCH CHO SALES — chủ dặn 10/12/2026: "cứ có khách yêu cầu báo giá thì auto chia cho từng người…
 * sales 1 không thấy của sales 2, 3… admin thấy hết."
 *
 * Khách mới = cuộc chat mới (web, Zalo OA) hoặc yêu cầu báo giá để số NGOÀI chat (để số trong chat thì đi theo
 * sales của cuộc chat đó, không tính thêm). Giao cho sales có ít khách nhất trong ngày (giờ Việt Nam); bằng nhau
 * thì theo thứ tự tên (Sales 1 → 2 → 3) — nên 5 khách trong ngày là 1, 2, 3, 1, 2.
 * Chưa có tài khoản sales nào thì để trống (chỉ admin thấy), web chạy như cũ.
 */

type Sales = { id: string; ten: string };

const tenCua = (u: { name: string; username: string }) => (u.name && u.name !== "Admin" ? u.name : u.username);

export async function dsSales(): Promise<Sales[]> {
  const ds = await prisma.adminUser.findMany({ where: { vaiTro: "sales" }, select: { id: true, name: true, username: true } });
  return ds
    .map((u) => ({ id: u.id, ten: tenCua(u) }))
    .sort((a, b) => a.ten.localeCompare(b.ten, "vi", { numeric: true }));
}

/** 0 giờ hôm nay theo giờ Việt Nam (UTC+7), dạng UTC để so với createdAt. */
export function dauNgayVN(): Date {
  const vn = new Date(Date.now() + 7 * 3_600_000);
  vn.setUTCHours(0, 0, 0, 0);
  return new Date(vn.getTime() - 7 * 3_600_000);
}

export async function chonSales(): Promise<string | null> {
  const ds = await dsSales();
  if (!ds.length) return null;
  const tu = dauNgayVN();
  const [chat, lead] = await Promise.all([
    prisma.chatCuoc.groupBy({ by: ["salesId"], where: { createdAt: { gte: tu }, salesId: { not: null } }, _count: { _all: true } }),
    prisma.lead.groupBy({ by: ["salesId"], where: { createdAt: { gte: tu }, salesId: { not: null }, cuocId: null }, _count: { _all: true } }),
  ]);
  const dem = new Map<string, number>();
  for (const r of [...chat, ...lead]) if (r.salesId) dem.set(r.salesId, (dem.get(r.salesId) ?? 0) + r._count._all);
  let chon = ds[0];
  for (const s of ds) if ((dem.get(s.id) ?? 0) < (dem.get(chon.id) ?? 0)) chon = s;
  return chon.id;
}

/** Tên sales phụ trách (để ghi vào tin báo Telegram / màn admin). */
export async function tenSales(id: string | null | undefined): Promise<string | null> {
  if (!id) return null;
  const u = await prisma.adminUser.findUnique({ where: { id }, select: { name: true, username: true } });
  return u ? tenCua(u) : null;
}

/** id → tên của mọi sales, cho danh sách của admin (một lần hỏi DB). */
export async function bangTenSales(): Promise<Map<string, string>> {
  return new Map((await dsSales()).map((s) => [s.id, s.ten]));
}
