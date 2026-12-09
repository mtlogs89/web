"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * CHỈ TRÊN MÁY — đóng vai một khách nhắn Zalo OA: gửi tin qua /api/admin/zalo-oa/thu (đi đúng đường webhook có chữ
 * ký như tin Zalo thật) và đọc lại cuộc chat. Dùng ở /admin/zalo-oa và /admin/xem-thu.
 */

export type TinThu = { id: string; vai: "khach" | "ai" | "nhan-vien"; noiDung: string; tenNguoi: string | null; createdAt: string };

const KHOA = "mt-zalo-oa-khach-thu";

function maMoi() {
  return `thu-${Math.random().toString(36).slice(2, 12)}`;
}

export function useKhachZaloThu(ten: string) {
  const [zaloId, setZaloId] = useState<string | null>(null);
  const [tin, setTin] = useState<TinThu[]>([]);
  const [cuocId, setCuocId] = useState<string | null>(null);
  const [trangThai, setTrangThai] = useState<string | null>(null);
  const [loi, setLoi] = useState<string | null>(null);
  const [dangGui, setDangGui] = useState(false);
  const [bayGio, setBayGio] = useState(() => Date.now());

  useEffect(() => {
    const cu = localStorage.getItem(KHOA);
    const id = cu && /^thu-[a-z0-9]{4,32}$/.test(cu) ? cu : maMoi();
    localStorage.setItem(KHOA, id);
    const dau = setTimeout(() => setZaloId(id), 0);
    return () => clearTimeout(dau);
  }, []);

  useEffect(() => {
    if (!zaloId) return;
    let dung = false;
    const tai = async () => {
      setBayGio(Date.now());
      const r = await fetch(`/api/admin/zalo-oa/thu?zaloId=${zaloId}`, { cache: "no-store" }).catch(() => null);
      if (!r?.ok || dung) return;
      const j = (await r.json()) as { cuoc: { id: string; trangThai: string } | null; tin: TinThu[] };
      setTin(j.tin);
      setCuocId(j.cuoc?.id ?? null);
      setTrangThai(j.cuoc?.trangThai ?? null);
    };
    void tai();
    const t = setInterval(tai, 1500);
    return () => {
      dung = true;
      clearInterval(t);
    };
  }, [zaloId]);

  const gui = useCallback(
    async (loai: "text" | "image" | "sticker", text: string) => {
      if (!zaloId) return;
      setDangGui(true);
      try {
        const r = await fetch("/api/admin/zalo-oa/thu", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ zaloId, ten, text, loai }),
        });
        setLoi(r.ok ? null : (((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? "Gửi không được."));
      } finally {
        setDangGui(false);
      }
    },
    [zaloId, ten],
  );

  const khachMoi = useCallback(() => {
    const id = maMoi();
    localStorage.setItem(KHOA, id);
    setZaloId(id);
    setTin([]);
    setCuocId(null);
    setTrangThai(null);
  }, []);

  // Tin cuối là của khách, chưa ai trả lời, trong 90 giây: trợ lý đang gom tin / đang soạn.
  const cuoi = tin[tin.length - 1];
  const dangCho =
    Boolean(cuoi && cuoi.vai === "khach" && trangThai !== "nhan-vien" && !cuoi.noiDung.startsWith("[Sticker]")) &&
    bayGio - new Date(cuoi.createdAt).getTime() < 90_000;

  return { zaloId, tin, cuocId, trangThai, loi, dangGui, dangCho, gui, khachMoi };
}
