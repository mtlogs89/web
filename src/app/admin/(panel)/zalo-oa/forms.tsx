"use client";

import { useActionState } from "react";
import { Check, AlertTriangle } from "lucide-react";
import { luuKhoaZalo, luuRefreshToken, type KetQuaForm } from "./actions";

function ThongBao({ kq }: { kq: KetQuaForm }) {
  if (!kq) return null;
  return (
    <p className={`mt-3 flex items-center gap-1.5 text-sm font-medium ${kq.ok ? "text-brand-700" : "text-coral-600"}`}>
      {kq.ok ? <Check className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />} {kq.message}
    </p>
  );
}

const O_NHAP = "mt-1 w-full rounded-2xl border border-slate-200 px-3 py-2.5 outline-none focus:border-brand-500";

export function KhoaForm({ co }: { co: { appId: boolean; appSecret: boolean; oaSecretKey: boolean } }) {
  const [kq, action, dang] = useActionState<KetQuaForm, FormData>(luuKhoaZalo, null);
  const nhan = (x: boolean) => (x ? "đã lưu — để trống là giữ nguyên" : "chưa có");
  return (
    <form action={action} className="space-y-3">
      <label className="block text-sm font-semibold text-ink-soft">
        App ID <span className="font-normal text-ink-muted">({nhan(co.appId)})</span>
        <input name="appId" inputMode="numeric" autoComplete="off" className={O_NHAP} />
      </label>
      <label className="block text-sm font-semibold text-ink-soft">
        Khoá bí mật của ứng dụng <span className="font-normal text-ink-muted">({nhan(co.appSecret)})</span>
        <input name="appSecret" type="password" autoComplete="off" className={O_NHAP} />
      </label>
      <label className="block text-sm font-semibold text-ink-soft">
        OA Secret Key (mục Webhook) <span className="font-normal text-ink-muted">({nhan(co.oaSecretKey)})</span>
        <input name="oaSecretKey" type="password" autoComplete="off" className={O_NHAP} />
      </label>
      <button disabled={dang} className="rounded-2xl bg-brand-500 px-5 py-2.5 font-semibold text-white disabled:opacity-40">
        Lưu khoá
      </button>
      <ThongBao kq={kq} />
    </form>
  );
}

export function RefreshForm() {
  const [kq, action, dang] = useActionState<KetQuaForm, FormData>(luuRefreshToken, null);
  return (
    <form action={action}>
      <label className="block text-sm font-semibold text-ink-soft">
        Refresh token (lấy ở Zalo API Explorer)
        <input name="refreshToken" type="password" autoComplete="off" className={O_NHAP} />
      </label>
      <button disabled={dang} className="mt-3 rounded-2xl bg-brand-500 px-5 py-2.5 font-semibold text-white disabled:opacity-40">
        {dang ? "Đang thử kết nối…" : "Lưu và thử kết nối"}
      </button>
      <ThongBao kq={kq} />
    </form>
  );
}
