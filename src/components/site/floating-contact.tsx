"use client";

import { Phone } from "lucide-react";
import { CallAction } from "./call-action";
import { trackConversion } from "@/lib/google-ads";
import { useHotline } from "./so-trang-uc";

/** Logo Zalo (bong bóng chat trắng + chữ "Zalo" xanh) — để khách nhận ra ngay là Zalo. */
function ZaloIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <path
        fill="#fff"
        d="M14 7h20a9 9 0 0 1 9 9v14a9 9 0 0 1-9 9H21.5l-8.7 5.2a1 1 0 0 1-1.5-.9V38.4A9 9 0 0 1 5 30V16a9 9 0 0 1 9-9Z"
      />
      <text
        x="24"
        y="29"
        textAnchor="middle"
        fontFamily="Arial, Helvetica, sans-serif"
        fontSize="14"
        fontWeight="800"
        fill="#0068FF"
      >
        Zalo
      </text>
    </svg>
  );
}

/**
 * Một nút gọi: chỉ vòng tròn điện thoại, không hiện số (chủ chốt 01/11/2026 — khách bấm là gọi).
 * Số và tên người trực vẫn nằm trong aria-label để trình đọc màn hình đọc được.
 */
function HotlineButton({
  id,
  phone,
  display,
  name,
  circleClass,
}: {
  id: string;
  phone: string;
  display: string;
  name: string;
  circleClass: string;
}) {
  return (
    <CallAction
      id={id}
      phone={phone}
      ariaLabel={`Gọi ${name} ${display}`}
      className="flex items-center"
      conversionLabel="VzBiCL7SkdUcEKnr1_49"
    >
      <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-white shadow-lg sm:h-[54px] sm:w-[54px] ${circleClass}`}>
        <Phone className="h-5 w-5 sm:h-6 sm:w-6" />
      </span>
    </CallAction>
  );
}

// Mỗi trang chỉ 1 hotline: trang Úc -> Ms Vy, còn lại -> Ms Min (xem so-trang-uc).
// children: nút thêm ở đầu cột — hiện là nút trợ lý AI khi bật TRO_LY_AI (xem layout).
export function FloatingContact({ children }: { children?: React.ReactNode }) {
  const hotline = useHotline();
  return (
    <div id="floating-contact" className="fixed bottom-4 right-3 z-50 flex flex-col items-end gap-2 sm:bottom-5 sm:right-5 sm:gap-3">
      {children}
      <HotlineButton
        id="floating-call"
        phone={hotline.phone}
        display={hotline.display}
        name={`Hotline · ${hotline.name}`}
        circleClass="bg-coral-500 shadow-coral-500/40"
      />
      <a
        id="floating-zalo"
        href={hotline.zalo}
        aria-label="Chat Zalo"
        className="flex h-12 w-12 items-center justify-center rounded-full bg-[#0068FF] shadow-lg shadow-[#0068FF]/40 sm:h-[54px] sm:w-[54px]"
        onClick={() => trackConversion("G8fXCJ6D_NQcEKnr1_49")}
      >
        <ZaloIcon className="h-7 w-7 sm:h-8 sm:w-8" />
      </a>
    </div>
  );
}
