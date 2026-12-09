"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ImageIcon, MessagesSquare, RotateCcw, SendHorizontal, Smile, BellRing } from "lucide-react";
import { useKhachZaloThu } from "@/components/admin/khach-zalo-thu";
import { DanhSachChat } from "../(panel)/chat/danh-sach-chat";

// Đúng khung chat khách thấy trên minhthienlogs.com (cùng code), chỉ đặt nằm trong khung điện thoại.
const TroLyKhung = dynamic(() => import("@/components/site/tro-ly-khung"), {
  ssr: false,
  loading: () => <p className="p-6 text-sm text-ink-muted">Đang mở khung chat…</p>,
});
const khongLamGi = () => {};

type CheDoWeb = "that" | "thu" | "tat";

/** Màu là kênh: chỗ nào có màu xanh ngọc là tin từ web, xanh Zalo là tin từ Zalo OA. */
const WEB = "#1fb6a2";
const ZALO = "#0068ff";

export function XemThu({ batTraLoiZalo, cheDoWeb }: { batTraLoiZalo: boolean; cheDoWeb: CheDoWeb }) {
  return (
    <main className="min-h-screen bg-[#eef2f6] text-ink">
      <header className="mx-auto max-w-[1420px] px-5 pt-7 sm:px-8">
        <Link href="/admin/zalo-oa" className="text-sm font-medium text-ink-muted hover:text-ink">
          Quay lại trang Zalo OA
        </Link>
        <h1 className="mt-3 text-[28px] font-extrabold leading-[1.15] tracking-[-0.01em] sm:text-[36px]">Web và Zalo OA dùng chung một trợ lý</h1>
        <p className="mt-3 max-w-[66ch] text-[15px] leading-relaxed text-ink-soft sm:text-base">
          Khách nhắn ở khung chat trên web hay nhắn vào Zalo OA đều do cùng một trợ lý trả lời: cùng cách tư vấn của Min, cùng bảng giá, cùng
          luật anh chốt. Tin của cả hai bên hiện chung ở màn nhân viên và cùng báo cho sales. Anh nhắn thử ở hai điện thoại bên dưới.
        </p>
        <SoDo />
      </header>

      <section className="mx-auto mt-8 grid max-w-[1420px] grid-cols-1 justify-items-center gap-x-8 gap-y-10 px-5 pb-16 sm:px-8 md:grid-cols-2 xl:grid-cols-[360px_360px_minmax(0,1fr)] xl:justify-items-stretch">
        <DienThoaiWeb cheDo={cheDoWeb} />
        <DienThoaiZalo bat={batTraLoiZalo} />
        <div className="w-full max-w-[760px] md:col-span-2 xl:col-span-1 xl:max-w-none">
          <ManNhanVien />
        </div>
      </section>
    </main>
  );
}

// ─── Sơ đồ: hai cửa vào → một trợ lý → màn nhân viên + báo sales ─────────────────

function SoDo() {
  return (
    <figure
      aria-label="Tin khách từ web và từ Zalo OA cùng đi vào một trợ lý, rồi ra màn nhân viên và tin báo cho sales"
      className="mt-6 grid items-stretch gap-3 rounded-[22px] bg-white p-4 ring-1 ring-ink/5 md:grid-cols-[minmax(0,1fr)_56px_minmax(0,1.15fr)_56px_minmax(0,1fr)] md:gap-0 md:p-5"
    >
      <div className="grid gap-2.5">
        <Cua mau={WEB} chu="Khách nhắn ở khung chat trên web" />
        <Cua mau={ZALO} chu="Khách nhắn vào Zalo OA Minh Thiện" />
      </div>
      <svg viewBox="0 0 56 100" preserveAspectRatio="none" className="hidden h-full w-full md:block" aria-hidden>
        <path d="M0 25 C 30 25, 26 50, 56 50" fill="none" stroke={WEB} strokeWidth="3" vectorEffect="non-scaling-stroke" />
        <path d="M0 75 C 30 75, 26 50, 56 50" fill="none" stroke={ZALO} strokeWidth="3" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="flex flex-col justify-center rounded-2xl bg-ink px-5 py-4 text-white">
        <div className="text-[18px] font-bold">Một trợ lý trả lời</div>
        <p className="mt-1 text-sm leading-relaxed text-white/80">
          Cách tư vấn của Min, bảng giá trên web, luật anh chốt. Sửa một chỗ là web và Zalo cùng đổi.
        </p>
      </div>
      <svg viewBox="0 0 56 100" preserveAspectRatio="none" className="hidden h-full w-full md:block" aria-hidden>
        <path d="M0 50 C 30 50, 26 25, 56 25" fill="none" stroke="#14323a" strokeWidth="3" vectorEffect="non-scaling-stroke" />
        <path d="M0 50 C 30 50, 26 75, 56 75" fill="none" stroke="#ec5e5e" strokeWidth="3" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="grid gap-2.5">
        <Ra icon={<MessagesSquare className="h-5 w-5 shrink-0 text-ink" />} chu="Màn Chat với khách: nhân viên đọc cả hai kênh, trả lời, vào thay trợ lý" />
        <Ra icon={<BellRing className="h-5 w-5 shrink-0 text-coral-500" />} chu="Báo sales qua Telegram và nhóm Zalo khi có khách nhắn, khi cần người" />
      </div>
    </figure>
  );
}

function Cua({ mau, chu }: { mau: string; chu: string }) {
  return (
    <div className="flex items-center rounded-xl border-l-[6px] bg-[#f6f8fa] px-3.5 py-3 text-[15px] font-semibold" style={{ borderLeftColor: mau }}>
      {chu}
    </div>
  );
}

function Ra({ icon, chu }: { icon: React.ReactNode; chu: string }) {
  return (
    <div className="flex items-center gap-2.5 rounded-xl bg-[#f6f8fa] px-3.5 py-3 text-[15px] leading-snug">
      {icon}
      <span>{chu}</span>
    </div>
  );
}

// ─── Khung điện thoại ────────────────────────────────────────────────────────

function DienThoai({ mau, nhan, goiY, nut, children }: { mau: string; nhan: string; goiY: React.ReactNode; nut?: React.ReactNode; children: React.ReactNode }) {
  return (
    <figure className="flex w-[360px] max-w-full flex-col">
      <figcaption className="mb-3 flex items-center gap-2 text-[16px] font-bold">
        <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: mau }} aria-hidden />
        <span className="flex-1">{nhan}</span>
        {nut}
      </figcaption>
      <div className="h-[680px] overflow-hidden rounded-[42px] border-[10px] border-ink bg-white shadow-[0_28px_60px_-24px_rgba(20,50,58,0.55)]">
        {children}
      </div>
      <p className="mt-3 text-sm leading-relaxed text-ink-muted">{goiY}</p>
    </figure>
  );
}

function DienThoaiWeb({ cheDo }: { cheDo: CheDoWeb }) {
  const [lan, setLan] = useState(0);
  return (
    <DienThoai
      mau={WEB}
      nhan="Khách chat trên web"
      nut={
        <button
          type="button"
          onClick={() => {
            ["mt-tro-ly-v1", "mt-tro-ly-thu-v1"].forEach((k) => sessionStorage.removeItem(k));
            ["mt-tro-ly-cuoc-v1", "mt-tro-ly-cuoc-thu-v1"].forEach((k) => localStorage.removeItem(k));
            setLan((n) => n + 1);
          }}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-ink-soft ring-1 ring-ink/10 hover:bg-white"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Khách mới
        </button>
      }
      goiY={
        cheDo === "tat"
          ? "Trợ lý trên web đang tắt (TRO_LY_AI), nên trang web không hiện khung chat."
          : "Đúng khung chat khách thấy trên minhthienlogs.com, đặt vào điện thoại cho dễ nhìn. Trên web, khách bấm nút ngôi sao ở góc dưới để mở khung này."
      }
    >
      {cheDo === "tat" ? (
        <p className="p-6 text-sm text-ink-muted">Trợ lý web đang tắt.</p>
      ) : (
        <TroLyKhung key={lan} mo dong={khongLamGi} banThu={cheDo === "thu"} nhung />
      )}
    </DienThoai>
  );
}

function DienThoaiZalo({ bat }: { bat: boolean }) {
  const { tin, loi, dangGui, dangCho, gui, khachMoi } = useKhachZaloThu("Khách Zalo thử");
  const [nhap, setNhap] = useState("");
  const cuon = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = cuon.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [tin.length, dangCho]);

  return (
    <DienThoai
      mau={ZALO}
      nhan="Khách nhắn Zalo OA"
      nut={
        <button
          type="button"
          onClick={khachMoi}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-ink-soft ring-1 ring-ink/10 hover:bg-white"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Khách mới
        </button>
      }
      goiY={
        bat
          ? "Thử trên máy: tin đi đúng đường tin Zalo thật đi (có chữ ký của Zalo), trợ lý trả lời hiện ở đây, chưa gửi ra Zalo."
          : "Trợ lý tự trả lời Zalo đang tắt: tin vẫn vào màn nhân viên và báo sales, nhưng trợ lý không nhắn lại. Bật ở trang Zalo OA."
      }
    >
      <div className="flex h-full flex-col bg-[#e2e9f1]">
        <div className="flex items-center gap-2.5 bg-[#0068ff] px-3 pb-3 pt-5 text-white">
          <ChevronLeft className="h-6 w-6 shrink-0" aria-hidden />
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-[13px] font-extrabold text-[#0068ff]">MT</div>
          <div className="min-w-0">
            <div className="truncate text-[15px] font-bold">Minh Thiện Logistics</div>
            <div className="text-xs text-white/85">Tài khoản chính thức</div>
          </div>
        </div>

        <div ref={cuon} className="flex-1 space-y-1.5 overflow-y-auto px-2.5 py-3">
          {!tin.length && (
            <p className="mx-auto mt-24 max-w-[230px] text-center text-sm leading-relaxed text-ink-muted">
              Nhắn như khách, ví dụ “gửi 5kg đồ khô đi Cali bao nhiêu”.
            </p>
          )}
          {tin.map((t) =>
            t.noiDung.split(/\n\s*\n/).map((bb, i) => (
              <div key={`${t.id}-${i}`} className={`flex ${t.vai === "khach" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[82%] whitespace-pre-wrap rounded-xl px-3 py-2 text-[14px] leading-snug shadow-[0_1px_1px_rgba(0,0,0,0.06)] ${
                    t.vai === "khach" ? "bg-[#e5efff]" : "bg-white"
                  }`}
                >
                  {i === 0 && t.vai === "nhan-vien" && <div className="mb-0.5 text-[11px] font-semibold text-[#0068ff]">{t.tenNguoi ?? "Nhân viên"}</div>}
                  {bb.trim()}
                </div>
              </div>
            )),
          )}
          {dangCho && bat && (
            <div className="flex justify-start">
              <div className="rounded-xl bg-white px-3 py-2 text-[13px] text-ink-muted">Minh Thiện đang trả lời…</div>
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const nd = nhap.trim();
            if (!nd || dangGui) return;
            setNhap("");
            void gui("text", nd);
          }}
          className="flex items-center gap-1 border-t border-black/5 bg-white px-2 py-2"
        >
          <button type="button" aria-label="Gửi sticker thử" onClick={() => void gui("sticker", "")} className="rounded-lg p-2 text-ink-muted hover:bg-slate-100">
            <Smile className="h-5 w-5" />
          </button>
          <input
            value={nhap}
            onChange={(e) => setNhap(e.target.value)}
            placeholder="Tin nhắn"
            aria-label="Nhắn như khách Zalo"
            className="min-w-0 flex-1 rounded-lg px-2 py-2 text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-[#0068ff]/40"
          />
          <button type="button" aria-label="Gửi hình thử" onClick={() => void gui("image", "")} className="rounded-lg p-2 text-ink-muted hover:bg-slate-100">
            <ImageIcon className="h-5 w-5" />
          </button>
          <button disabled={dangGui || !nhap.trim()} aria-label="Gửi" className="rounded-lg p-2 text-[#0068ff] disabled:opacity-30">
            <SendHorizontal className="h-5 w-5" />
          </button>
        </form>
        {loi && <p className="bg-white px-3 pb-2 text-xs text-coral-600">{loi}</p>}
      </div>
    </DienThoai>
  );
}

// ─── Phía nhân viên: danh sách cuộc chat + tin báo sales ─────────────────────

function ManNhanVien() {
  return (
    <div className="flex flex-col gap-6">
      <section className="overflow-hidden rounded-[22px] bg-white ring-1 ring-ink/5">
        <header className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-ink/5 px-5 py-4">
          <div className="flex-1">
            <h2 className="text-[17px] font-bold">Màn nhân viên</h2>
            <p className="text-sm text-ink-muted">Quản trị, mục Chat với khách. Bấm một cuộc để đọc và trả lời.</p>
          </div>
          <div className="flex items-center gap-3 text-sm text-ink-soft">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: WEB }} aria-hidden /> Web
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: ZALO }} aria-hidden /> Zalo OA
            </span>
          </div>
        </header>
        <div className="max-h-[430px] overflow-y-auto bg-[#f6f8fa] p-3">
          <DanhSachChat gon tabMoi />
        </div>
      </section>
      <BaoSales />
    </div>
  );
}

type Bao = { luc: string; viec: string; text: string };

function BaoSales() {
  const [ds, setDs] = useState<Bao[] | null>(null);

  useEffect(() => {
    let dung = false;
    const tai = async () => {
      const r = await fetch("/api/admin/chat/bao-thu", { cache: "no-store" }).catch(() => null);
      if (r?.ok && !dung) setDs(((await r.json()) as { bao: Bao[] }).bao);
    };
    void tai();
    const t = setInterval(tai, 2000);
    return () => {
      dung = true;
      clearInterval(t);
    };
  }, []);

  return (
    <section className="overflow-hidden rounded-[22px] bg-[#17212b] text-white">
      <header className="border-b border-white/10 px-5 py-4">
        <h2 className="text-[17px] font-bold">Tin báo cho sales</h2>
        <p className="text-sm text-white/60">Trên web thật gửi vào Telegram và nhóm Zalo của sales. Trên máy chỉ hiện ở đây.</p>
      </header>
      <div className="max-h-[420px] space-y-2.5 overflow-y-auto bg-[#0e1621] p-3">
        {ds && !ds.length && <p className="px-2 py-6 text-center text-sm text-white/60">Chưa có tin báo. Nhắn thử ở một trong hai điện thoại.</p>}
        {ds?.slice(0, 20).map((b) => (
          <div key={b.luc + b.viec} className="max-w-[560px] rounded-xl rounded-tl-sm bg-[#182533] px-3.5 py-2.5">
            <div className="whitespace-pre-wrap text-[14px] leading-relaxed [overflow-wrap:anywhere]">{b.text}</div>
            <div className="mt-1 text-right text-[11px] text-white/45">
              {new Date(b.luc).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
