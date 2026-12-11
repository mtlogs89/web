import { chiAdmin } from "@/lib/auth";
import { dauNgayVN } from "@/lib/chia-sales";
import { prisma } from "@/lib/prisma";
import { TaoTaiKhoan, ThaoTacTaiKhoan } from "./forms";

export const dynamic = "force-dynamic";

/** Chủ tự tạo / sửa / xoá tài khoản quản trị (chủ xin 11/12/2026). Chỉ admin. */
export default async function TaiKhoanPage() {
  const toi = await chiAdmin();
  const tu = dauNgayVN();
  const [ds, chatHomNay, leadHomNay] = await Promise.all([
    prisma.adminUser.findMany({
      orderBy: [{ vaiTro: "asc" }, { name: "asc" }],
      select: { id: true, username: true, name: true, vaiTro: true, createdAt: true },
    }),
    prisma.chatCuoc.groupBy({ by: ["salesId"], where: { createdAt: { gte: tu }, salesId: { not: null } }, _count: { _all: true } }),
    prisma.lead.groupBy({ by: ["salesId"], where: { createdAt: { gte: tu }, salesId: { not: null }, cuocId: null }, _count: { _all: true } }),
  ]);
  const homNay = new Map<string, number>();
  for (const r of [...chatHomNay, ...leadHomNay]) if (r.salesId) homNay.set(r.salesId, (homNay.get(r.salesId) ?? 0) + r._count._all);

  return (
    <div>
      <h1 className="text-2xl font-black text-ink">Tài khoản</h1>
      <p className="mt-1 max-w-3xl text-ink-muted">
        Tài khoản Sales chỉ vào được Chat với khách và Yêu cầu báo giá, chỉ thấy khách chia cho mình. Khách mới (chat hay để số)
        tự chia đều cho các tài khoản Sales; xoá tài khoản thì khách mới không chia cho người đó nữa.
      </p>

      <div className="mt-6">
        <TaoTaiKhoan />
      </div>

      <div className="mt-6 space-y-3">
        {ds.map((u) => (
          <div key={u.id} className="rounded-3xl border border-brand-50 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-lg font-bold text-ink">{u.name}</span>
              <span className="font-mono text-sm text-ink-soft">{u.username}</span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                  u.vaiTro === "sales" ? "bg-brand-50 text-brand-700" : "bg-ink text-white"
                }`}
              >
                {u.vaiTro === "sales" ? "Sales" : "Admin"}
              </span>
              {u.id === toi.id && <span className="text-xs font-semibold text-ink-muted">(bạn)</span>}
              {u.vaiTro === "sales" && (
                <span className="text-sm text-ink-soft">Hôm nay được chia: {homNay.get(u.id) ?? 0} khách</span>
              )}
            </div>
            <ThaoTacTaiKhoan id={u.id} ten={u.name} vaiTro={u.vaiTro} laToi={u.id === toi.id} />
          </div>
        ))}
      </div>
    </div>
  );
}
