"use client";

import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { LoaderCircle, Phone, SendHorizontal, X } from "lucide-react";
import { CallAction } from "./call-action";
import { trackConversion } from "@/lib/google-ads";
import { useHotline } from "./so-trang-uc";

/**
 * Khung chat trợ lý AI. Gửi câu hỏi tới /api/tro-ly, nhận chữ chảy dần (NDJSON).
 * Cuộc chat lưu trên máy chủ (chủ chốt 23/11/2026: nhân viên vào trả lời ngay trong khung): trình duyệt
 * giữ id + khoa của cuộc trong localStorage, tải lại trang vẫn thấy chat cũ, và hỏi định kỳ để hiện
 * tin nhân viên gửi. sessionStorage chỉ để hiện nhanh lúc mở lại.
 */

type TinNhan = { role: "user" | "assistant"; text: string; loi?: boolean; id?: string; nv?: string };
type SuKien =
  | { t: "text" | "tool" | "error"; v: string }
  | { t: "lead" | "done" }
  | { t: "cuoc"; id: string; khoa: string }
  | { t: "nhan-vien"; ten: string | null };
type TinMayChu = { id: string; vai: "khach" | "ai" | "nhan-vien"; noiDung: string; tenNguoi: string | null; createdAt: string };
type CuocLuu = { id: string; khoa: string };

const doiTin = (t: TinMayChu): TinNhan => ({
  id: t.id,
  role: t.vai === "khach" ? "user" : "assistant",
  text: t.noiDung,
  ...(t.vai === "nhan-vien" ? { nv: t.tenNguoi ?? "Nhân viên" } : {}),
});

const KHOA = "mt-tro-ly-v1";
/** Bản thử lưu riêng — dán key xong, Claude thật không nhận lại câu của bản thử. */
const KHOA_THU = "mt-tro-ly-thu-v1";

const GOI_Y = [
  "Gửi 5kg đi Mỹ hết bao nhiêu?",
  "Gửi yến sào đi Úc được không?",
  "Hàng cồng kềnh tính cước sao?",
  "Có lấy hàng tận nhà không?",
];

const DANG_LAM: Record<string, string> = {
  get_shipping_quote: "Đang tính giá…",
  check_item: "Đang kiểm tra mặt hàng…",
  list_destinations: "Đang xem tuyến và thời gian…",
  get_company_info: "Đang lấy thông tin công ty…",
  request_callback: "Đang gửi thông tin cho nhân viên…",
};

/** In đậm **…**, link URL và số điện thoại bấm gọi được — dựng bằng React, không dùng innerHTML. */
const MAU = /(\*\*[^*\n]+\*\*|https?:\/\/[^\s)]+|0\d{2,3}[.\s]?\d{2,3}[.\s]?\d{2,3}[.\s]?\d{2,3})/g;

function Dong({ s }: { s: string }) {
  return (
    <>
      {s.split(MAU).map((p, i) => {
        if (!p) return null;
        if (p.startsWith("**") && p.endsWith("**") && p.length > 4) return <strong key={i}>{p.slice(2, -2)}</strong>;
        if (/^https?:\/\//.test(p)) {
          return (
            <a key={i} href={p} target="_blank" rel="noopener noreferrer" className="break-all underline">
              {p.replace(/^https?:\/\/(www\.)?/, "")}
            </a>
          );
        }
        if (/^0\d/.test(p)) {
          return (
            <a key={i} href={`tel:${p.replace(/\D/g, "")}`} className="font-semibold underline">
              {p}
            </a>
          );
        }
        return <Fragment key={i}>{p}</Fragment>;
      })}
    </>
  );
}

function NoiDung({ text }: { text: string }) {
  return (
    <>
      {text.split("\n").map((dong, i) => {
        if (!dong.trim()) return <div key={i} className="h-1.5" />;
        const bo = dong.replace(/^\s*[-*•]\s+/, "");
        const gach = bo !== dong;
        return (
          <p key={i} className={gach ? "relative pl-4" : undefined}>
            {gach && <span className="absolute left-1 top-0">•</span>}
            <Dong s={gach ? bo : dong} />
          </p>
        );
      })}
    </>
  );
}

function BongBong({ role, loi, children }: { role: TinNhan["role"]; loi?: boolean; children: ReactNode }) {
  const khach = role === "user";
  return (
    <div className={`flex ${khach ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[85%] space-y-1 rounded-2xl px-3.5 py-2.5 ${
          khach
            ? "rounded-br-md bg-brand-600 text-white"
            : loi
              ? "rounded-bl-md bg-amber-50 text-ink ring-1 ring-amber-200"
              : "rounded-bl-md bg-white text-ink shadow-sm ring-1 ring-black/5"
        }`}
      >
        {children}
      </div>
    </div>
  );
}

/**
 * nhung: đặt khung chat nằm gọn trong một khung cha (trang /admin/xem-thu trên máy, khung điện thoại) thay vì nổi
 * trên trang web — cùng code, cùng cách chat; không nút đóng, không tự giành con trỏ.
 */
export default function TroLyKhung({
  mo,
  dong,
  banThu = false,
  nhung = false,
}: {
  mo: boolean;
  dong: () => void;
  banThu?: boolean;
  nhung?: boolean;
}) {
  const hotline = useHotline();
  const khoa = banThu ? KHOA_THU : KHOA;
  const [tin, setTin] = useState<TinNhan[]>(() => {
    try {
      const s = sessionStorage.getItem(khoa);
      return s ? (JSON.parse(s) as TinNhan[]) : [];
    } catch {
      return [];
    }
  });
  const [nhap, setNhap] = useState("");
  const [dangTra, setDangTra] = useState(false);
  const [dangLam, setDangLam] = useState<string | null>(null);
  const [daGuiSo, setDaGuiSo] = useState(false);
  const [nvDangChat, setNvDangChat] = useState(false);
  const cuon = useRef<HTMLDivElement>(null);
  const khoaCuoc = banThu ? "mt-tro-ly-cuoc-thu-v1" : "mt-tro-ly-cuoc-v1";
  /** Thời điểm tin mới nhất đã lấy từ máy chủ — hỏi tin mới "sau" mốc này. */
  const mocCuoi = useRef<string | null>(null);
  /** Đang gửi / đang đồng bộ sau khi gửi: tạm không hỏi tin mới để khỏi trùng. */
  const banRef = useRef(false);

  const docCuoc = (): CuocLuu | null => {
    try {
      const v = localStorage.getItem(khoaCuoc);
      return v ? (JSON.parse(v) as CuocLuu) : null;
    } catch {
      return null;
    }
  };

  /** Lấy tin từ máy chủ: toanBo = thay cả danh sách (sau khi gửi, lúc mở); không thì chỉ thêm tin mới (tin nhân viên). */
  async function dongBo(toanBo: boolean) {
    const c = docCuoc();
    if (!c) return;
    const q = new URLSearchParams({ id: c.id, khoa: c.khoa });
    if (!toanBo && mocCuoi.current) q.set("sau", mocCuoi.current);
    const r = await fetch(`/api/tro-ly/cuoc?${q}`, { cache: "no-store" }).catch(() => null);
    if (!r) return;
    if (r.status === 404) {
      try {
        localStorage.removeItem(khoaCuoc);
      } catch {
        // bỏ qua
      }
      return;
    }
    if (!r.ok) return;
    const j = (await r.json()) as { trangThai: string; tin: TinMayChu[] };
    setNvDangChat(j.trangThai === "nhan-vien");
    if (j.tin.length) mocCuoi.current = j.tin[j.tin.length - 1].createdAt;
    if (toanBo) {
      if (j.tin.length) setTin(j.tin.map(doiTin));
      return;
    }
    if (banRef.current || !j.tin.length) return;
    setTin((ds) => {
      const co = new Set(ds.map((m) => m.id).filter(Boolean));
      const moi = j.tin.filter((t) => !co.has(t.id)).map(doiTin);
      return moi.length ? [...ds, ...moi] : ds;
    });
  }

  // Mở trang: lấy lại cuộc chat cũ từ máy chủ (nếu có). Đang mở khung: 4 giây hỏi tin mới một lần.
  useEffect(() => {
    const t = setTimeout(() => void dongBo(true), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!mo) return;
    const t = setInterval(() => void dongBo(false), 4000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mo]);
  const oNhap = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    try {
      sessionStorage.setItem(khoa, JSON.stringify(tin.slice(-30)));
    } catch {
      // trình duyệt chặn lưu (ẩn danh…) — vẫn chat bình thường
    }
  }, [tin, khoa]);

  useEffect(() => {
    const el = cuon.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [tin, dangLam, daGuiSo, mo]);

  useEffect(() => {
    if (!mo || nhung) return;
    oNhap.current?.focus();
    const phim = (e: KeyboardEvent) => {
      if (e.key === "Escape") dong();
    };
    window.addEventListener("keydown", phim);
    return () => window.removeEventListener("keydown", phim);
  }, [mo, dong, nhung]);

  const goiGap = `Dạ em đang trục trặc, mình gọi hoặc nhắn Zalo ${hotline.display} giúp em ạ.`;

  async function gui(noiDung: string) {
    const text = noiDung.trim().slice(0, 1000);
    if (!text || dangTra) return;
    banRef.current = true;
    let nvChat = false;
    setTin((ds) => [...ds, { role: "user", text }, { role: "assistant", text: "" }]);
    setNhap("");
    setDangTra(true);
    setDangLam(null);

    let traLoi = "";
    let tachDoan = false;
    const datCuoi = (s: string, loi?: boolean) =>
      setTin((ds) => [...ds.slice(0, -1), { role: "assistant", text: s, ...(loi ? { loi } : {}) }]);

    try {
      const res = await fetch("/api/tro-ly", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ luu: true, text, cuoc: docCuoc(), trang: nhung ? "/" : window.location.pathname }),
      });
      if (!res.ok || !res.body) {
        const j = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(j?.error || "");
      }
      const doc = res.body.getReader();
      const giaiMa = new TextDecoder();
      let dem = "";
      for (;;) {
        const { value, done } = await doc.read();
        if (done) break;
        dem += giaiMa.decode(value, { stream: true });
        let i: number;
        while ((i = dem.indexOf("\n")) >= 0) {
          const chuoi = dem.slice(0, i).trim();
          dem = dem.slice(i + 1);
          if (!chuoi) continue;
          const ev = JSON.parse(chuoi) as SuKien;
          if (ev.t === "cuoc") {
            try {
              localStorage.setItem(khoaCuoc, JSON.stringify({ id: ev.id, khoa: ev.khoa }));
            } catch {
              // trình duyệt chặn lưu — vẫn chat được trong lượt này
            }
          } else if (ev.t === "nhan-vien") {
            // Nhân viên đang trả lời: AI im, khách chờ nhân viên đọc tin.
            nvChat = true;
            setNvDangChat(true);
          } else if (ev.t === "text") {
            traLoi = (tachDoan && traLoi ? traLoi.trimEnd() + "\n\n" : traLoi) + ev.v;
            tachDoan = false;
            setDangLam(null);
            datCuoi(traLoi);
          } else if (ev.t === "tool") {
            tachDoan = true;
            setDangLam(DANG_LAM[ev.v] ?? "Đang tra cứu…");
          } else if (ev.t === "lead") {
            setDaGuiSo(true);
          } else if (ev.t === "error") {
            traLoi = (traLoi ? traLoi.trimEnd() + "\n\n" : "") + ev.v;
            datCuoi(traLoi, true);
          }
        }
      }
    } catch (e) {
      traLoi = (traLoi ? traLoi.trimEnd() + "\n\n" : "") + (e instanceof Error && e.message ? e.message : goiGap);
      datCuoi(traLoi, true);
    } finally {
      if (!traLoi && nvChat) setTin((ds) => (ds[ds.length - 1]?.text === "" ? ds.slice(0, -1) : ds));
      else if (!traLoi) datCuoi(goiGap, true);
      setDangTra(false);
      setDangLam(null);
      // Lấy lại bản trên máy chủ (có mã từng tin) rồi mới cho hỏi tin mới — khỏi hiện trùng.
      await dongBo(true).catch(() => {});
      banRef.current = false;
    }
  }

  const cuoi = tin[tin.length - 1];
  const choTraLoi = dangTra && (Boolean(dangLam) || !cuoi?.text);

  return (
    <div
      role="dialog"
      aria-label="Trợ lý AI Minh Thiện"
      className={
        nhung
          ? "flex h-full w-full flex-col overflow-hidden bg-white"
          : `${mo ? "flex" : "hidden"} fixed inset-0 z-[60] flex-col overflow-hidden bg-white sm:inset-auto sm:bottom-5 sm:right-24 sm:h-[600px] sm:max-h-[calc(100dvh-2.5rem)] sm:w-[380px] sm:rounded-2xl sm:shadow-2xl sm:ring-1 sm:ring-black/10`
      }
    >
      <div className="flex items-center gap-3 bg-gradient-to-br from-brand-600 to-brand-800 px-4 py-3 text-white">
        {/* eslint-disable-next-line @next/next/no-img-element -- cùng ảnh mascot 8 KB với nút nổi */}
        <img
          src="/images/mascot/tro-ly-mat.webp"
          alt=""
          width={36}
          height={36}
          decoding="async"
          className="h-9 w-9 shrink-0 rounded-[50%_50%_14%_50%] bg-brand-50 ring-2 ring-white/70"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[15px] font-bold leading-tight">
            Trợ lý AI Minh Thiện
            {banThu && (
              <span className="rounded bg-amber-300 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-950">
                Bản thử
              </span>
            )}
          </div>
          <div className="text-xs text-white/75">
            {nvDangChat ? "Nhân viên Minh Thiện đang chat với bạn" : banThu ? "Chạy trên máy · chưa nối AI thật" : "Báo giá, tư vấn gửi hàng 24/7"}
          </div>
        </div>
        {!nhung && (
          <button type="button" onClick={dong} aria-label="Đóng" className="rounded-full p-2 transition hover:bg-white/15">
            <X className="h-5 w-5" />
          </button>
        )}
      </div>

      <div ref={cuon} className="flex-1 space-y-3 overflow-y-auto bg-slate-50 px-3 py-4 text-[14.5px] leading-relaxed">
        <BongBong role="assistant">
          <p>Dạ em chào mình 👋 Em là trợ lý AI của Minh Thiện Logistics ạ.</p>
          <p>Mình cần gửi hàng gì, đi nước nào, khoảng bao nhiêu kg ạ?</p>
          {banThu && (
            <p className="text-[12.5px] text-ink-muted">
              (Bản thử: chưa có key AI nên em trả lời theo mẫu, chỉ hiểu câu ngắn. Giá, mặt hàng và thông tin công
              ty vẫn lấy từ dữ liệu thật của web.)
            </p>
          )}
        </BongBong>

        {tin.length === 0 && (
          <div className="flex flex-wrap gap-2 pl-1">
            {GOI_Y.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => gui(g)}
                className="rounded-full border border-brand-200 bg-white px-3 py-1.5 text-[13px] font-medium text-brand-700 transition hover:bg-brand-50"
              >
                {g}
              </button>
            ))}
          </div>
        )}

        {tin.map((m, i) => {
          if (!m.text) return null;
          // Trợ lý nhắn từng tin ngắn như nhân viên trên Zalo: mỗi đoạn (cách dòng trống) là một bong bóng.
          const doan = m.role === "assistant" && !m.loi && !m.nv ? m.text.split(/\n\s*\n/).filter((d) => d.trim()) : [m.text];
          return doan.map((d, j) => (
            <BongBong key={`${m.id ?? i}-${j}`} role={m.role} loi={m.loi}>
              {m.nv && <div className="text-[11px] font-semibold text-brand-700">Nhân viên Minh Thiện · {m.nv}</div>}
              <NoiDung text={d} />
            </BongBong>
          ));
        })}

        {nvDangChat && dangTra && (
          <div className="pl-1 text-[13px] text-ink-muted">Nhân viên đã nhận tin, đang trả lời bạn…</div>
        )}

        {choTraLoi && !nvDangChat && (
          <div className="flex items-center gap-2 pl-1 text-[13px] text-ink-muted">
            <LoaderCircle className="h-4 w-4 animate-spin" />
            {dangLam ?? "Đang trả lời…"}
          </div>
        )}

        {daGuiSo && (
          <div className="rounded-xl bg-emerald-50 px-3 py-2 text-[13px] text-emerald-800 ring-1 ring-emerald-200">
            ✓ Đã báo nhân viên — nhân viên sẽ vào chat với bạn ngay trong khung này.
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          gui(nhap);
        }}
        className="border-t border-slate-200 bg-white p-3"
      >
        <div className="flex items-end gap-2">
          <textarea
            ref={oNhap}
            rows={1}
            value={nhap}
            maxLength={1000}
            onChange={(e) => setNhap(e.target.value)}
            onKeyDown={(e) => {
              // isComposing: đang gõ Telex/VNI thì Enter là chốt chữ, chưa gửi.
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                gui(nhap);
              }
            }}
            placeholder="Hỏi giá, vd: gửi 3kg yến đi Mỹ"
            aria-label="Câu hỏi cho trợ lý AI"
            className="max-h-28 min-h-[44px] flex-1 resize-none rounded-xl border border-slate-200 px-3 py-2.5 text-[16px] text-ink outline-none transition placeholder:text-ink-muted focus:border-brand-500 focus:ring-4 focus:ring-brand-500/15 sm:text-[15px]"
          />
          <button
            type="submit"
            disabled={dangTra || !nhap.trim()}
            aria-label="Gửi"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white transition hover:bg-brand-700 disabled:opacity-40"
          >
            {dangTra ? <LoaderCircle className="h-5 w-5 animate-spin" /> : <SendHorizontal className="h-5 w-5" />}
          </button>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 text-[11.5px] text-ink-muted">
          <span>
            {banThu ? "Bản thử không AI · giá lấy từ bảng giá thật" : "AI có thể nhầm · giá tham khảo, chốt khi kiểm hàng"}
          </span>
          <div className="flex shrink-0 gap-1.5">
            <CallAction
              id="tro-ly-call"
              phone={hotline.phone}
              ariaLabel={`Gọi ${hotline.name} ${hotline.display}`}
              conversionLabel="VzBiCL7SkdUcEKnr1_49"
              className="inline-flex items-center gap-1 rounded-full bg-coral-500 px-2.5 py-1 font-semibold text-white"
            >
              <Phone className="h-3 w-3" />
              Gọi
            </CallAction>
            <a
              href={hotline.zalo}
              onClick={() => trackConversion("G8fXCJ6D_NQcEKnr1_49")}
              className="rounded-full bg-[#0068FF] px-2.5 py-1 font-semibold text-white"
            >
              Zalo
            </a>
          </div>
        </div>
      </form>
    </div>
  );
}
