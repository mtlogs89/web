"use client";

import dynamic from "next/dynamic";
import { useCallback, useState } from "react";
import { X } from "lucide-react";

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
        className={`relative flex h-12 w-12 items-center justify-center transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 active:scale-95 sm:h-[54px] sm:w-[54px] ${
          mo
            ? "rounded-full bg-brand-700 text-white shadow-lg shadow-brand-700/40"
            : "rounded-[50%_50%_14%_50%] bg-brand-50 shadow-lg shadow-brand-700/30 ring-2 ring-white hover:-translate-y-0.5"
        }`}
      >
        {mo ? (
          <X className="h-6 w-6" />
        ) : (
          // Gương mặt mascot Minh Thiện trong khung bong bóng chat (đuôi nhọn góc dưới phải), thay icon "lấp lánh AI"
          // cho khác hai nút tròn Gọi, Zalo bên dưới (chủ muốn biểu tượng khác hơn, 09/12/2026).
          // eslint-disable-next-line @next/next/no-img-element -- ảnh 8 KB đã cắt sẵn 128px, khỏi qua bộ tối ưu ảnh
          <img
            src="/images/mascot/tro-ly-mat.webp"
            alt=""
            width={54}
            height={54}
            decoding="async"
            className="h-full w-full rounded-[inherit] object-cover"
          />
        )}
        {!mo && (
          <span className="pointer-events-none absolute right-full mr-2 hidden whitespace-nowrap rounded-full bg-ink px-3 py-1.5 text-xs font-semibold text-white shadow-md sm:block">
            Trợ lý AI
          </span>
        )}
      </button>
      {daTai && <TroLyKhung mo={mo} dong={dong} banThu={banThu} />}
    </>
  );
}
