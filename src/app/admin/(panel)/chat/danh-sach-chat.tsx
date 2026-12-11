"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type Cuoc = {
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
  /** Tên sales phụ trách — chỉ admin nhận được (sales chỉ thấy khách của mình). */
  phuTrach?: string | null;
};

const NHAN: Record<string, { chu: string; mau: string }> = {
  ai: { chu: "AI đang trả lời", mau: "bg-slate-100 text-slate-700" },
  cho: { chu: "Chờ nhân viên", mau: "bg-coral-500 text-white" },
  "nhan-vien": { chu: "Nhân viên đang chat", mau: "bg-brand-500 text-white" },
  xong: { chu: "Xong", mau: "bg-slate-100 text-slate-500" },
};

/** gon: bản nhỏ đặt trong trang xem thử (/admin/xem-thu); tabMoi: bấm vào mở cuộc chat ở tab mới. */
export function DanhSachChat({ gon = false, tabMoi = false }: { gon?: boolean; tabMoi?: boolean } = {}) {
  const [ds, setDs] = useState<Cuoc[] | null>(null);

  useEffect(() => {
    let dung = false;
    const tai = async () => {
      const r = await fetch("/api/admin/chat", { cache: "no-store" }).catch(() => null);
      if (r?.ok && !dung) setDs(((await r.json()) as { cuoc: Cuoc[] }).cuoc);
    };
    void tai();
    const t = setInterval(tai, 5000);
    return () => {
      dung = true;
      clearInterval(t);
    };
  }, []);

  if (!ds) return <p className={`${gon ? "" : "mt-6"} text-ink-muted`}>Đang tải…</p>;
  if (!ds.length)
    return (
      <p className={`${gon ? "p-6 text-sm" : "mt-6 rounded-3xl border border-brand-50 bg-white p-10"} text-center text-ink-muted`}>
        Chưa có ai nhắn trong 7 ngày qua.
      </p>
    );

  return (
    <div className={gon ? "space-y-2" : "mt-6 space-y-3"}>
      {ds.map((c) => {
        const n = c.aiTat ? { chu: `AI tắt · ${c.nhanVien ?? "nhân viên"} nhắn`, mau: "bg-amber-500 text-white" } : (NHAN[c.trangThai] ?? NHAN.ai);
        return (
          <Link
            key={c.id}
            href={`/admin/chat/${c.id}`}
            target={tabMoi ? "_blank" : undefined}
            className={`block border bg-white transition hover:border-brand-300 ${
              gon
                ? `rounded-xl border-l-4 p-3 text-sm ${c.kenh === "zalo-oa" ? "border-l-[#0068ff]" : "border-l-brand-500"}`
                : "rounded-3xl p-5 shadow-sm"
            } ${c.chuaXem ? "border-coral-300" : "border-brand-50"}`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${n.mau}`}>{n.chu}</span>
              {c.phuTrach && (
                <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-700">Phụ trách: {c.phuTrach}</span>
              )}
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${c.kenh === "zalo-oa" ? "bg-[#0068ff] text-white" : "bg-brand-50 text-brand-700"}`}>
                {c.kenh === "zalo-oa" ? "Zalo OA" : "Web"}
              </span>
              {c.chuaXem && <span className="rounded-full bg-coral-50 px-2.5 py-0.5 text-xs font-bold text-coral-600">Khách nhắn, chưa xem</span>}
              {c.ten && <span className="font-bold text-ink">{c.ten}</span>}
              {c.sdt && <span className="font-semibold text-brand-600">{c.sdt}</span>}
              <span className="ml-auto text-sm text-ink-muted">{new Date(c.capNhat).toLocaleString("vi-VN")}</span>
            </div>
            {c.diaChi && <p className="mt-2 text-sm text-ink-soft">📍 {c.diaChi}</p>}
            <p className="mt-2 line-clamp-2 text-ink-soft [overflow-wrap:anywhere]">“{c.cauCuoi ?? c.cauDau}”</p>
            <p className="mt-1 text-xs text-ink-muted">
              {[c.nhanVien && `Nhân viên: ${c.nhanVien}`, c.trang && `Trang: ${c.trang}`].filter(Boolean).join(" · ")}
            </p>
          </Link>
        );
      })}
    </div>
  );
}
