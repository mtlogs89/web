"use server";

import { revalidatePath } from "next/cache";
import { layNguoiDung } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { datRefreshToken } from "@/lib/zalo-oa";

export type KetQuaForm = { ok: boolean; message: string } | null;

async function canAdmin() {
  // Khoá Zalo OA chỉ admin (chủ) đụng được, sales không (10/12/2026).
  if ((await layNguoiDung())?.vaiTro !== "admin") throw new Error("Chỉ admin.");
}

/** Lưu khoá lấy ở developers.zalo.me. Ô để trống thì giữ nguyên khoá cũ; khoá đã lưu không bao giờ hiện lại. */
export async function luuKhoaZalo(_p: KetQuaForm, f: FormData): Promise<KetQuaForm> {
  await canAdmin();
  const lay = (n: string) => {
    const v = String(f.get(n) ?? "").trim();
    return v ? v.slice(0, 500) : null;
  };
  const appId = lay("appId");
  const appSecret = lay("appSecret");
  const oaSecretKey = lay("oaSecretKey");
  if (appId && !/^\d{5,30}$/.test(appId)) return { ok: false, message: "App ID chỉ gồm chữ số — kiểm lại." };
  const data = {
    ...(appId ? { appId } : {}),
    ...(appSecret ? { appSecret } : {}),
    ...(oaSecretKey ? { oaSecretKey } : {}),
  };
  if (!Object.keys(data).length) return { ok: false, message: "Chưa nhập ô nào." };
  await prisma.zaloOa.upsert({ where: { id: "oa" }, update: data, create: { id: "oa", ...data } });
  revalidatePath("/admin/zalo-oa");
  return { ok: true, message: "Đã lưu." };
}

/** Refresh token lấy ở Zalo API Explorer. Lưu xong thử đổi lấy mã truy cập luôn để biết đúng hay sai. */
export async function luuRefreshToken(_p: KetQuaForm, f: FormData): Promise<KetQuaForm> {
  await canAdmin();
  const t = String(f.get("refreshToken") ?? "").trim();
  if (t.length < 20) return { ok: false, message: "Refresh token trông không đúng (quá ngắn)." };
  try {
    const r = await datRefreshToken(t.slice(0, 1000));
    revalidatePath("/admin/zalo-oa");
    return {
      ok: true,
      message: r.gia ? "Đã lưu. Trên máy không gọi Zalo nên chưa thử được mã." : "Đã lưu và lấy được mã truy cập mới — kết nối chạy rồi.",
    };
  } catch (e) {
    revalidatePath("/admin/zalo-oa");
    return { ok: false, message: e instanceof Error ? e.message : "Lỗi không rõ." };
  }
}

export async function batTatTraLoi(f: FormData) {
  await canAdmin();
  const bat = f.get("bat") === "1";
  await prisma.zaloOa.upsert({ where: { id: "oa" }, update: { batTraLoi: bat }, create: { id: "oa", batTraLoi: bat } });
  revalidatePath("/admin/zalo-oa");
}
