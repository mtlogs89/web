"use client";

import dynamic from "next/dynamic";
import { useCallback, useState } from "react";
import { Sparkles, X } from "lucide-react";

// Khung chat chỉ tải khi khách bấm nút — trang web không nặng thêm lúc mở.
const TroLyKhung = dynamic(() => import("./tro-ly-khung"), { ssr: false });

/**
 * Nút "Hỏi AI" trong cột nút nổi (trên nút Gọi, Zalo). Chỉ hiện khi bật TRO_LY_AI (xem layout).
 * banThu: máy dev chưa có key AI — khung chat ghi rõ là bản thử không AI.
 */
export function TroLyNut({ banThu = false }: { banThu?: boolean }) {
  const [mo, setMo] = useState(false);
  const [daTai, setDaTai] = useState(false);
  const dong = useCallback(() => setMo(false), []);

  return (
    <>
      <button
        type="button"
        id="floating-ai"
        aria-label={mo ? "Đóng trợ lý AI" : "Hỏi trợ lý AI báo giá"}
        aria-expanded={mo}
        onClick={() => {
          setDaTai(true);
          setMo((v) => !v);
        }}
        className="relative flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-lg shadow-brand-600/40 transition hover:brightness-110 active:scale-95 sm:h-[54px] sm:w-[54px]"
      >
        {mo ? <X className="h-6 w-6" /> : <Sparkles className="h-6 w-6" />}
        {!mo && (
          <span className="pointer-events-none absolute right-full mr-2 hidden whitespace-nowrap rounded-full bg-ink px-3 py-1.5 text-xs font-semibold text-white shadow-md sm:block">
            Hỏi giá AI 24/7
          </span>
        )}
      </button>
      {daTai && <TroLyKhung mo={mo} dong={dong} banThu={banThu} />}
    </>
  );
}
