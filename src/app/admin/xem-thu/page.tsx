import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getAdminId } from "@/lib/auth";
import { cheDoTroLy } from "@/lib/tro-ly-ai";
import { layKetNoi } from "@/lib/zalo-oa";
import { XemThu } from "./xem-thu";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Xem thử: web và Zalo OA dùng chung một trợ lý", robots: { index: false, follow: false } };

/**
 * CHỈ TRÊN MÁY — trang cho chủ thấy tận mắt "web và Zalo OA chạy chung": hai điện thoại khách (web, Zalo) đặt cạnh
 * màn nhân viên và tin báo cho sales. Nằm ngoài (panel) để rộng hết màn hình; tự kiểm đăng nhập.
 */
export default async function XemThuPage() {
  if (process.env.NODE_ENV === "production") notFound();
  if (!(await getAdminId())) redirect("/admin/login");
  const k = await layKetNoi();
  return <XemThu batTraLoiZalo={k.batTraLoi} cheDoWeb={cheDoTroLy()} />;
}
