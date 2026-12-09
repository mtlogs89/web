"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Bot, BotOff, SendHorizontal } from "lucide-react";

type Tin = { id: string; vai: "khach" | "ai" | "nhan-vien"; noiDung: string; tenNguoi: string | null; createdAt: string };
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
};

/** Nhân viên đọc và trả lời một cuộc chat. Tự làm mới 3 giây một lần để thấy tin khách mới. */
export function CuocChatAdmin({ id }: { id: string }) {
  const [cuoc, setCuoc] = useState<Cuoc | null>(null);
  const [tin, setTin] = useState<Tin[]>([]);
  const [loi, setLoi] = useState<string | null>(null);
  const [nhap, setNhap] = useState("");
  const [dangGui, setDangGui] = useState(false);
  const cuon = useRef<HTMLDivElement>(null);

  async function tai() {
    const r = await fetch(`/api/admin/chat/${id}`, { cache: "no-store" }).catch(() => null);
    if (!r) return;
    if (!r.ok) return setLoi(r.status === 404 ? "Không có cuộc chat này." : "Không tải được.");
    const j = (await r.json()) as { cuoc: Cuoc; tin: Tin[] };
    setCuoc(j.cuoc);
    setTin(j.tin);
  }

  useEffect(() => {
    const dau = setTimeout(tai, 0);
    const t = setInterval(tai, 3000);
    return () => {
      clearTimeout(dau);
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    const el = cuon.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [tin.length]);

  async function gui(body: object) {
    setDangGui(true);
    try {
      const r = await fetch(`/api/admin/chat/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const j = (await r.json().catch(() => null)) as { loiGui?: string | null } | null;
      if (j?.loiGui) setLoi(`Tin đã lưu nhưng chưa tới Zalo của khách: ${j.loiGui}. Trả lời khách trong OA Admin của Zalo.`);
      else if (!r.ok) setLoi("Gửi không được, thử lại.");
      else setLoi(null);
      await tai();
    } finally {
      setDangGui(false);
    }
  }

  if (loi && !cuoc) return <p className="text-coral-600">{loi}</p>;
  if (!cuoc) return <p className="text-ink-muted">Đang tải…</p>;

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/admin/chat" className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600">
        <ArrowLeft className="h-4 w-4" /> Tất cả cuộc chat
      </Link>
      <div className="mt-3 rounded-3xl border border-brand-50 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="text-lg font-bold text-ink">{cuoc.ten ?? "Khách chưa cho tên"}</span>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${cuoc.kenh === "zalo-oa" ? "bg-[#0068ff] text-white" : "bg-brand-50 text-brand-700"}`}>
            {cuoc.kenh === "zalo-oa" ? "Zalo OA" : "Web"}
          </span>
          {cuoc.sdt && (
            <a href={`tel:${cuoc.sdt.replace(/[^\d+]/g, "")}`} className="font-semibold text-brand-600">
              {cuoc.sdt}
            </a>
          )}
          <span className="text-sm text-ink-muted">
            {cuoc.aiTat ? `AI đã tắt · ${cuoc.nhanVien ?? "nhân viên"} đang nhắn` : cuoc.trangThai === "nhan-vien" ? `Đang chat: ${cuoc.nhanVien ?? "nhân viên"} (AI im)` : cuoc.trangThai === "cho" ? "Khách chờ nhân viên" : cuoc.trangThai === "xong" ? "Đã xong" : "AI đang trả lời"}
          </span>
        </div>
        {cuoc.diaChi && <p className="mt-1 text-ink-soft">📍 {cuoc.diaChi}</p>}
        {cuoc.trang && <p className="mt-1 text-xs text-ink-muted">Khách mở chat ở trang: {cuoc.trang}</p>}
        {cuoc.kenh === "zalo-oa" && <p className="mt-1 text-xs text-ink-muted">Khách nhắn qua Zalo OA — tin bạn gửi ở đây đi thẳng về Zalo của khách.</p>}
      </div>

      <div ref={cuon} className="mt-4 max-h-[60vh] space-y-2 overflow-y-auto rounded-3xl bg-slate-50 p-4">
        {tin.map((t) => (
          <div key={t.id} className={`flex ${t.vai === "khach" ? "justify-start" : "justify-end"}`}>
            <div
              className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-[15px] ${
                t.vai === "khach" ? "bg-white text-ink ring-1 ring-black/5" : t.vai === "ai" ? "bg-slate-200 text-ink" : "bg-brand-600 text-white"
              }`}
            >
              <div className="mb-0.5 text-[11px] font-semibold opacity-70">
                {t.vai === "khach" ? "Khách" : t.vai === "ai" ? "Trợ lý AI" : (t.tenNguoi ?? "Nhân viên")} ·{" "}
                {new Date(t.createdAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}
              </div>
              <div className="whitespace-pre-wrap">{t.noiDung}</div>
            </div>
          </div>
        ))}
      </div>

      {!cuoc.aiTat && cuoc.trangThai !== "xong" ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-amber-50 px-4 py-3 ring-1 ring-amber-200">
          <p className="text-sm text-amber-900">
            {cuoc.trangThai === "nhan-vien"
              ? "AI đang im vì bạn đã trả lời, nhưng sẽ tự trả lời lại nếu bạn bỏ cuộc này quá 12 giờ."
              : "Trợ lý AI đang trả lời khách này. Muốn tự nhắn thì tắt AI trước để hai bên không cùng nhắn."}
          </p>
          <button
            onClick={() => gui({ hanhDong: "tat-ai" })}
            disabled={dangGui}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-sm font-bold text-white hover:bg-amber-600 disabled:opacity-40"
          >
            <BotOff className="h-4 w-4" /> Tắt AI, tôi nhắn
          </button>
        </div>
      ) : cuoc.aiTat ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-100 px-4 py-3">
          <p className="text-sm text-ink-soft">AI đã tắt cho khách này. Chỉ bạn nhắn, AI không chen vào tới khi bạn bật lại.</p>
          <button
            onClick={() => gui({ hanhDong: "tra-ai" })}
            disabled={dangGui}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-ink hover:bg-slate-50 disabled:opacity-40"
          >
            <Bot className="h-4 w-4" /> Bật lại AI
          </button>
        </div>
      ) : null}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const nd = nhap.trim();
          if (!nd || dangGui) return;
          setNhap("");
          void gui({ noiDung: nd });
        }}
        className="mt-4 flex items-end gap-2"
      >
        <textarea
          value={nhap}
          onChange={(e) => setNhap(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          rows={2}
          placeholder="Nhập trả lời cho khách… (Enter để gửi)"
          className="flex-1 resize-none rounded-2xl border border-slate-200 px-3 py-2.5 outline-none focus:border-brand-500"
        />
        <button
          disabled={dangGui || !nhap.trim()}
          className="flex h-12 items-center gap-2 rounded-2xl bg-brand-500 px-5 font-semibold text-white disabled:opacity-40"
        >
          <SendHorizontal className="h-5 w-5" /> Gửi
        </button>
      </form>
      {loi && <p className="mt-2 text-sm text-coral-600">{loi}</p>}
      <div className="mt-3 flex flex-wrap gap-2 text-sm">
        {cuoc.trangThai === "nhan-vien" && !cuoc.aiTat && (
          <button onClick={() => gui({ hanhDong: "tra-ai" })} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 font-medium text-ink-soft hover:bg-slate-50">
            <Bot className="h-4 w-4" /> Trả lại cho trợ lý AI
          </button>
        )}
        {cuoc.trangThai !== "xong" && (
          <button onClick={() => gui({ hanhDong: "xong" })} className="rounded-xl border border-slate-200 px-3 py-2 font-medium text-ink-soft hover:bg-slate-50">
            Đánh dấu xong
          </button>
        )}
      </div>
    </div>
  );
}
