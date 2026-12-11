import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { LayoutDashboard, Newspaper, FolderOpen, Inbox, Package, LogOut, ExternalLink, Palette, Images, Globe, FileText, Calculator, Tag, Search, MessagesSquare, MessageCircle, Users } from "lucide-react";
import { demCuocChuaXem } from "@/lib/chat-web";
import { layNguoiDung } from "@/lib/auth";
import { salesDuocVao } from "@/lib/phien";
import { prisma } from "@/lib/prisma";
import { logout } from "../actions";

const menu = [
  { href: "/admin", label: "Tổng quan", icon: LayoutDashboard },
  { href: "/admin/giao-dien", label: "Giao diện trang chủ", icon: Palette },
  { href: "/admin/dich-vu", label: "Thẻ dịch vụ", icon: Globe },
  { href: "/admin/trang-dich-vu", label: "Trang dịch vụ", icon: FileText },
  { href: "/admin/bang-gia", label: "Bảng giá", icon: Tag },
  { href: "/admin/thu-vien", label: "Thư viện ảnh", icon: Images },
  { href: "/admin/bai-viet", label: "Bài viết", icon: Newspaper },
  { href: "/admin/chuyen-muc", label: "Chuyên mục", icon: FolderOpen },
  { href: "/admin/chat", label: "Chat với khách", icon: MessagesSquare },
  { href: "/admin/zalo-oa", label: "Zalo OA", icon: MessageCircle },
  { href: "/admin/lead", label: "Yêu cầu báo giá", icon: Inbox },
  { href: "/admin/tu-khoa", label: "Từ khoá Google", icon: Search },
  { href: "/admin/tinh-cuoc", label: "Lượt tính cước", icon: Calculator },
  { href: "/admin/don-hang", label: "Đơn hàng", icon: Package },
  { href: "/admin/tai-khoan", label: "Tài khoản", icon: Users },
];

export default async function PanelLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const nd = await layNguoiDung();
  if (!nd) redirect("/admin/login");
  // Sales chỉ vào Chat với khách + Yêu cầu báo giá. proxy.ts đã chặn sớm theo cookie; đây kiểm lại theo vai trò
  // trong DB. Không biết đường (thiếu x-mt-duong) thì coi như không được vào — đóng chặt hơn là mở nhầm.
  const laSales = nd.vaiTro === "sales";
  if (laSales && !salesDuocVao((await headers()).get("x-mt-duong") ?? "")) redirect("/admin/chat");
  const menuCuaToi = laSales ? menu.filter((m) => m.href === "/admin/chat" || m.href === "/admin/lead") : menu;

  const newLeadCount = await prisma.lead.count({ where: { status: "Mới", ...(laSales ? { salesId: nd.id } : {}) } });
  const chatChuaXem = await demCuocChuaXem(nd);
  const dem: Record<string, number> = { "/admin/lead": newLeadCount, "/admin/chat": chatChuaXem };

  return (
    <div className="flex min-h-screen bg-brand-50/40">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-brand-50 bg-white p-5 md:flex">
        <Link href={laSales ? "/admin/chat" : "/admin"} className="flex items-center gap-2.5">
          <span className="flex items-center -space-x-1.5">
            <span className="h-3.5 w-3.5 rounded-full bg-coral-500" />
            <span className="h-3.5 w-3.5 rounded-full bg-sun-400" />
            <span className="h-3.5 w-3.5 rounded-full bg-brand-500" />
          </span>
          <span className="font-black text-brand-600">Quản trị</span>
        </Link>
        <p className="mt-2 text-sm text-ink-muted">
          Đang đăng nhập: <span className="font-semibold text-ink">{nd.ten}</span>
        </p>
        <nav className="mt-8 flex flex-1 flex-col gap-1">
          {menuCuaToi.map((m) => (
            <Link
              key={m.href}
              href={m.href}
              className="flex items-center gap-3 rounded-xl px-3 py-2.5 font-medium text-ink-soft transition hover:bg-brand-50 hover:text-brand-700"
            >
              <m.icon className="h-5 w-5" /> {m.label}
              {(dem[m.href] ?? 0) > 0 && (
                <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-coral-500 px-1.5 text-xs font-bold text-white">
                  {dem[m.href]}
                </span>
              )}
            </Link>
          ))}
        </nav>
        <a
          href="/"
          target="_blank"
          className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm text-ink-muted hover:text-brand-600"
        >
          <ExternalLink className="h-4 w-4" /> Xem website
        </a>
        <form action={logout}>
          <button className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-coral-600 hover:bg-coral-50">
            <LogOut className="h-4 w-4" /> Đăng xuất
          </button>
        </form>
      </aside>

      {/* min-w-0: thanh menu điện thoại cuộn ngang trong khung của nó, không đẩy cả trang rộng ra. */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between border-b border-brand-50 bg-white px-6 py-3 md:hidden">
          <span className="font-black text-brand-600">{laSales ? nd.ten : "Quản trị Minh Thiện"}</span>
          <form action={logout}>
            <button className="text-sm font-medium text-coral-600">Đăng xuất</button>
          </form>
        </div>
        <nav className="flex gap-1 overflow-x-auto border-b border-brand-50 bg-white px-4 py-2 md:hidden">
          {menuCuaToi.map((m) => (
            <Link key={m.href} href={m.href} className="flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium text-ink-soft">
              {m.label}
              {(dem[m.href] ?? 0) > 0 && (
                <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-coral-500 px-1 text-[10px] font-bold text-white">
                  {dem[m.href]}
                </span>
              )}
            </Link>
          ))}
        </nav>
        <main className="p-6">{children}</main>
      </div>
    </div>
  );
}
