"use server";

import bcrypt from "bcryptjs";
import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { chiAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/**
 * Trang Tài khoản (chủ xin 11/12/2026: "cho tôi chỗ để tôi tạo user trên web"). Chỉ admin.
 * Mật khẩu không lưu thẳng (bcrypt); mật khẩu mới chỉ hiện một lần ngay sau khi tạo / đặt lại.
 */

export type KetQua = { ok: boolean; message: string; tenDangNhap?: string; matKhau?: string } | null;

const KY_TU = "abcdefghjkmnpqrstuvwxyz23456789"; // bỏ 0/o, 1/l/i cho khỏi đọc nhầm
function taoMatKhau() {
  return [0, 1, 2].map(() => Array.from({ length: 4 }, () => KY_TU[randomInt(KY_TU.length)]).join("")).join("-");
}

const vaiTroHopLe = (v: string): v is "sales" | "admin" => v === "sales" || v === "admin";

function docMatKhau(f: FormData): { matKhau: string; loi?: string } {
  const nhap = String(f.get("matKhau") ?? "").trim();
  if (!nhap) return { matKhau: taoMatKhau() };
  if (nhap.length < 8) return { matKhau: "", loi: "Mật khẩu ít nhất 8 ký tự (để trống thì web tự tạo)." };
  return { matKhau: nhap };
}

export async function taoTaiKhoan(_p: KetQua, f: FormData): Promise<KetQua> {
  await chiAdmin();
  const username = String(f.get("username") ?? "").trim().toLowerCase();
  const name = String(f.get("name") ?? "").trim().slice(0, 40);
  const vaiTro = String(f.get("vaiTro") ?? "sales");
  if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
    return { ok: false, message: "Tên đăng nhập 3–30 ký tự: chữ thường không dấu, số, dấu chấm, gạch." };
  }
  if (!name) return { ok: false, message: "Nhập tên hiện, vd Sales 4." };
  if (!vaiTroHopLe(vaiTro)) return { ok: false, message: "Vai trò không hợp lệ." };
  const { matKhau, loi } = docMatKhau(f);
  if (loi) return { ok: false, message: loi };
  if (await prisma.adminUser.findUnique({ where: { username } })) {
    return { ok: false, message: `Tên đăng nhập "${username}" đã có người dùng.` };
  }
  await prisma.adminUser.create({ data: { username, name, vaiTro, password: await bcrypt.hash(matKhau, 10) } });
  revalidatePath("/admin/tai-khoan");
  return { ok: true, message: `Đã tạo tài khoản ${name}.`, tenDangNhap: username, matKhau };
}

export async function datLaiMatKhau(_p: KetQua, f: FormData): Promise<KetQua> {
  await chiAdmin();
  const id = String(f.get("id") ?? "");
  const u = await prisma.adminUser.findUnique({ where: { id } });
  if (!u) return { ok: false, message: "Không có tài khoản này." };
  const { matKhau, loi } = docMatKhau(f);
  if (loi) return { ok: false, message: loi };
  await prisma.adminUser.update({ where: { id }, data: { password: await bcrypt.hash(matKhau, 10) } });
  return { ok: true, message: `Đã đặt mật khẩu mới cho ${u.name}.`, tenDangNhap: u.username, matKhau };
}

export async function doiVaiTro(_p: KetQua, f: FormData): Promise<KetQua> {
  const toi = await chiAdmin();
  const id = String(f.get("id") ?? "");
  const vaiTro = String(f.get("vaiTro") ?? "");
  if (!vaiTroHopLe(vaiTro)) return { ok: false, message: "Vai trò không hợp lệ." };
  if (id === toi.id && vaiTro !== "admin") return { ok: false, message: "Không tự hạ quyền của chính mình." };
  const u = await prisma.adminUser.findUnique({ where: { id } });
  if (!u) return { ok: false, message: "Không có tài khoản này." };
  await prisma.adminUser.update({ where: { id }, data: { vaiTro } });
  revalidatePath("/admin/tai-khoan");
  return { ok: true, message: `${u.name} giờ là ${vaiTro === "admin" ? "Admin (toàn quyền)" : "Sales"}.` };
}

export async function xoaTaiKhoan(_p: KetQua, f: FormData): Promise<KetQua> {
  const toi = await chiAdmin();
  const id = String(f.get("id") ?? "");
  if (id === toi.id) return { ok: false, message: "Không tự xoá tài khoản đang đăng nhập." };
  const u = await prisma.adminUser.findUnique({ where: { id } });
  if (!u) return { ok: false, message: "Không có tài khoản này." };
  if (u.vaiTro !== "sales" && (await prisma.adminUser.count({ where: { vaiTro: "admin", id: { not: id } } })) === 0) {
    return { ok: false, message: "Phải còn ít nhất một admin." };
  }
  await prisma.adminUser.delete({ where: { id } });
  revalidatePath("/admin/tai-khoan");
  return { ok: true, message: `Đã xoá ${u.name}. Khách đã chia cho tài khoản này vẫn còn, admin vẫn thấy; khách mới không chia cho tài khoản này nữa.` };
}
