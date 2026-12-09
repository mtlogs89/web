"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ImageIcon, RotateCcw, SendHorizontal, Smile } from "lucide-react";
import { useKhachZaloThu } from "@/components/admin/khach-zalo-thu";

/**
 * Chỉ trên máy: nhắn như một khách Zalo để xem trợ lý trả lời ra sao. Tin đi đúng đường tin Zalo thật
 * (webhook có chữ ký), chỉ khác là trợ lý "gửi" thì ghi log chứ không gửi ra Zalo.
 */
export function ThuNhanNhuKhach({ batTraLoi }: { batTraLoi: boolean }) {
  const [ten, setTen] = useState("Chị Lan (khách thử)");
  const { tin, cuocId, trangThai, loi, dangGui, dangCho, gui, khachMoi } = useKhachZaloThu(ten);
  const [nhap, setNhap] = useState("");
  const cuon = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = cuon.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [tin.length, dangCho]);

  return (
    <div>
      {!batTraLoi && (
        <p className="mb-3 rounded-2xl bg-sun-50 px-4 py-2.5 text-sm text-ink-soft">
          Trợ lý đang tắt tự trả lời — tin thử vẫn vào màn Chat với khách, nhưng trợ lý không nhắn lại. Bật ở trên để thử.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-2 font-semibold text-ink-soft">
          Tên khách thử
          <input value={ten} onChange={(e) => setTen(e.target.value)} className="rounded-xl border border-slate-200 px-2.5 py-1.5 font-normal" />
        </label>
        <button onClick={khachMoi} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 font-medium text-ink-soft hover:bg-slate-50">
          <RotateCcw className="h-4 w-4" /> Khách mới
        </button>
        {cuocId && (
          <Link href={`/admin/chat/${cuocId}`} className="font-medium text-brand-600 underline">
            Mở cuộc này ở màn nhân viên
          </Link>
        )}
        {trangThai === "nhan-vien" && <span className="text-ink-muted">Nhân viên đang chat — trợ lý im.</span>}
      </div>

      {/* Khung giống Zalo: tin khách bên phải (mình đang đóng vai khách), tin OA bên trái. */}
      <div ref={cuon} className="mt-3 h-[420px] space-y-2 overflow-y-auto rounded-3xl bg-[#e2e9f1] p-4">
        {!tin.length && <p className="pt-32 text-center text-sm text-ink-muted">Nhắn thử như khách, ví dụ: “gửi 5kg đồ khô đi Cali bao nhiêu”.</p>}
        {tin.map((t) =>
          t.noiDung.split(/\n\s*\n/).map((bb, i) => (
            <div key={`${t.id}-${i}`} className={`flex ${t.vai === "khach" ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[80%] whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-[15px] shadow-sm ${
                  t.vai === "khach" ? "bg-[#d5e9ff] text-ink" : "bg-white text-ink"
                }`}
              >
                {i === 0 && t.vai !== "khach" && (
                  <div className="mb-0.5 text-[11px] font-semibold text-ink-muted">
                    Minh Thiện Logistics {t.vai === "ai" ? "· trợ lý" : `· ${t.tenNguoi ?? "nhân viên"}`}
                  </div>
                )}
                {bb.trim()}
              </div>
            </div>
          )),
        )}
        {dangCho && batTraLoi && <p className="text-sm text-ink-muted">Minh Thiện đang trả lời…</p>}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const nd = nhap.trim();
          if (!nd || dangGui) return;
          setNhap("");
          void gui("text", nd);
        }}
        className="mt-3 flex items-center gap-2"
      >
        <button type="button" title="Gửi một hình thử" onClick={() => void gui("image", "")} className="rounded-xl border border-slate-200 p-2.5 text-ink-soft hover:bg-slate-50">
          <ImageIcon className="h-5 w-5" />
        </button>
        <button type="button" title="Gửi sticker thử" onClick={() => void gui("sticker", "")} className="rounded-xl border border-slate-200 p-2.5 text-ink-soft hover:bg-slate-50">
          <Smile className="h-5 w-5" />
        </button>
        <input
          value={nhap}
          onChange={(e) => setNhap(e.target.value)}
          placeholder="Nhắn như khách Zalo…"
          className="flex-1 rounded-2xl border border-slate-200 px-3 py-2.5 outline-none focus:border-brand-500"
        />
        <button disabled={dangGui || !nhap.trim()} className="flex items-center gap-2 rounded-2xl bg-brand-500 px-4 py-2.5 font-semibold text-white disabled:opacity-40">
          <SendHorizontal className="h-5 w-5" /> Gửi
        </button>
      </form>
      {loi && <p className="mt-2 text-sm text-coral-600">{loi}</p>}
    </div>
  );
}
