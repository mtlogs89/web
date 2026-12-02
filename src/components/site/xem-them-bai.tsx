"use client";

import { useState, useTransition, type ReactNode } from "react";
import { taiThemBai } from "@/components/site/xem-them-bai-action";

/** Bấm là tải thêm bài ngay trên trang — thay cho số trang ?page=2,3… */
export function XemThemBai({ cat, daCo, tong }: { cat?: string; daCo: number; tong: number }) {
  const [khoi, setKhoi] = useState<ReactNode[]>([]);
  const [soDaCo, setSoDaCo] = useState(daCo);
  const [loi, setLoi] = useState(false);
  const [dangTai, startTransition] = useTransition();

  const bam = () =>
    startTransition(async () => {
      try {
        const kq = await taiThemBai(cat, soDaCo);
        setLoi(false);
        if (kq.so === 0) return setSoDaCo(tong);
        setKhoi((k) => [...k, kq.the]);
        setSoDaCo((n) => n + kq.so);
      } catch {
        setLoi(true);
      }
    });

  const conLai = Math.max(0, tong - soDaCo);
  return (
    <>
      {khoi.map((k, i) => (
        <div key={i} className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
          {k}
        </div>
      ))}
      <div className="mt-12 flex flex-col items-center gap-3">
        {conLai > 0 && (
          <button
            type="button"
            onClick={bam}
            disabled={dangTai}
            className="rounded-full bg-brand-500 px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-brand-600 disabled:opacity-60"
          >
            {dangTai ? "Đang tải…" : `Xem thêm bài (còn ${conLai})`}
          </button>
        )}
        {loi && <p className="text-sm text-red-600">Chưa tải được, bấm lại giúp nhé.</p>}
        <p className="text-sm text-ink-muted">
          Đang xem {Math.min(soDaCo, tong)} / {tong} bài viết
        </p>
      </div>
    </>
  );
}
