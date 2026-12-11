import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { COOKIE_PHIEN, TUOI_PHIEN, createToken, verifyToken } from "@/lib/phien";

export { createToken, verifyToken };

export async function setSession(userId: string, vaiTro = "admin") {
  const store = await cookies();
  store.set(COOKIE_PHIEN, createToken(userId, vaiTro), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: TUOI_PHIEN,
  });
}

export async function clearSession() {
  const store = await cookies();
  store.delete(COOKIE_PHIEN);
}

/** id tài khoản đang đăng nhập (chỉ kiểm chữ ký cookie, không hỏi DB). Phân quyền thì dùng layNguoiDung. */
export async function getAdminId(): Promise<string | null> {
  const store = await cookies();
  return verifyToken(store.get(COOKIE_PHIEN)?.value);
}

export type NguoiDung = { id: string; ten: string; vaiTro: "admin" | "sales" };

/**
 * Người đang đăng nhập, vai trò đọc trong DB (đổi vai trò hay xoá tài khoản là có hiệu lực ngay, không đợi
 * cookie hết hạn). null = chưa đăng nhập hoặc tài khoản không còn. Mỗi request chỉ hỏi DB một lần.
 */
export const layNguoiDung = cache(async (): Promise<NguoiDung | null> => {
  const id = await getAdminId();
  if (!id) return null;
  const u = await prisma.adminUser.findUnique({ where: { id }, select: { id: true, name: true, username: true, vaiTro: true } });
  if (!u) return null;
  return {
    id: u.id,
    ten: u.name && u.name !== "Admin" ? u.name : u.username,
    vaiTro: u.vaiTro === "sales" ? "sales" : "admin",
  };
});

/** Trang / thao tác chỉ admin (chủ): chưa đăng nhập → /admin/login; sales → /admin/chat. */
export async function chiAdmin(): Promise<NguoiDung> {
  const nd = await layNguoiDung();
  if (!nd) redirect("/admin/login");
  if (nd.vaiTro !== "admin") redirect("/admin/chat");
  return nd;
}

/** Trang / thao tác cho cả admin lẫn sales (Chat với khách, Yêu cầu báo giá). */
export async function nhanVien(): Promise<NguoiDung> {
  const nd = await layNguoiDung();
  if (!nd) redirect("/admin/login");
  return nd;
}

/** Sales chỉ đụng được khách chia cho mình; admin đụng được hết. */
export function duocXem(nd: NguoiDung, salesId: string | null | undefined): boolean {
  return nd.vaiTro === "admin" || (!!salesId && salesId === nd.id);
}
