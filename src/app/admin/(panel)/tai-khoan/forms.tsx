"use client";

import { useActionState } from "react";
import { KeyRound, Trash2, UserPlus } from "lucide-react";
import { datLaiMatKhau, doiVaiTro, taoTaiKhoan, xoaTaiKhoan, type KetQua } from "./actions";

const inputCls =
  "mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 font-medium outline-none focus:border-brand-500";

/** Kết quả thao tác; có mật khẩu mới thì hiện rõ một lần để chủ chép gửi cho sales. */
function KetQuaHien({ kq }: { kq: KetQua }) {
  if (!kq) return null;
  if (!kq.ok) return <p className="mt-3 text-sm font-medium text-coral-600">{kq.message}</p>;
  return (
    <div className="mt-3 rounded-2xl bg-brand-50 px-4 py-3 text-sm text-ink">
      <p className="font-semibold text-brand-700">{kq.message}</p>
      {kq.matKhau && (
        <>
          <p className="mt-2">
            Tên đăng nhập: <span className="select-all font-mono font-bold">{kq.tenDangNhap}</span>
          </p>
          <p>
            Mật khẩu: <span className="select-all font-mono font-bold">{kq.matKhau}</span>
          </p>
          <p className="mt-2 text-ink-muted">
            Chép gửi cho người dùng ngay. Mật khẩu chỉ hiện lần này; quên thì bấm Đặt lại mật khẩu. Trang đăng nhập:
            minhthienlogs.com/admin/login
          </p>
        </>
      )}
    </div>
  );
}

export function TaoTaiKhoan() {
  const [kq, hanhDong, dangLam] = useActionState<KetQua, FormData>(taoTaiKhoan, null);
  return (
    <form action={hanhDong} className="rounded-3xl border border-brand-50 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-bold text-ink">Tạo tài khoản</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium text-ink-soft">
          Tên đăng nhập
          <input name="username" required placeholder="vd sales4" autoComplete="off" className={inputCls} />
        </label>
        <label className="text-sm font-medium text-ink-soft">
          Tên hiện (khách và màn chat thấy tên này)
          <input name="name" required placeholder="vd Sales 4" className={inputCls} />
        </label>
        <label className="text-sm font-medium text-ink-soft">
          Vai trò
          <select name="vaiTro" defaultValue="sales" className={inputCls}>
            <option value="sales">Sales — chỉ Chat với khách + Yêu cầu báo giá, được chia khách</option>
            <option value="admin">Admin — toàn quyền như chủ</option>
          </select>
        </label>
        <label className="text-sm font-medium text-ink-soft">
          Mật khẩu
          <input name="matKhau" type="text" placeholder="Để trống: web tự tạo" autoComplete="new-password" className={inputCls} />
        </label>
      </div>
      <button
        disabled={dangLam}
        className="mt-4 inline-flex items-center gap-2 rounded-xl bg-brand-500 px-5 py-2.5 font-semibold text-white hover:bg-brand-600 disabled:opacity-50"
      >
        <UserPlus className="h-4 w-4" /> {dangLam ? "Đang tạo…" : "Tạo tài khoản"}
      </button>
      <KetQuaHien kq={kq} />
    </form>
  );
}

/** Các nút trên một dòng tài khoản: đặt lại mật khẩu, đổi vai trò, xoá. */
export function ThaoTacTaiKhoan({ id, ten, vaiTro, laToi }: { id: string; ten: string; vaiTro: string; laToi: boolean }) {
  const [kqMk, datMk, dangDatMk] = useActionState<KetQua, FormData>(datLaiMatKhau, null);
  const [kqVt, doiVt, dangDoiVt] = useActionState<KetQua, FormData>(doiVaiTro, null);
  const [kqXoa, xoa, dangXoa] = useActionState<KetQua, FormData>(xoaTaiKhoan, null);
  const nut = "inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-ink-soft hover:bg-slate-50 disabled:opacity-50";
  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-2">
        <form action={datMk}>
          <input type="hidden" name="id" value={id} />
          <button disabled={dangDatMk} className={nut}>
            <KeyRound className="h-4 w-4" /> {dangDatMk ? "Đang đặt…" : "Đặt lại mật khẩu"}
          </button>
        </form>
        {!laToi && (
          <form action={doiVt} className="flex items-center gap-2">
            <input type="hidden" name="id" value={id} />
            <select name="vaiTro" defaultValue={vaiTro} className="rounded-xl border border-slate-200 px-2 py-2 text-sm">
              <option value="sales">Sales</option>
              <option value="admin">Admin</option>
            </select>
            <button disabled={dangDoiVt} className={nut}>
              {dangDoiVt ? "Đang lưu…" : "Lưu vai trò"}
            </button>
          </form>
        )}
        {!laToi && (
          <form
            action={xoa}
            onSubmit={(e) => {
              if (!confirm(`Xoá tài khoản ${ten}? Người này không đăng nhập được nữa; khách đã chia vẫn còn cho admin xem.`)) {
                e.preventDefault();
              }
            }}
          >
            <input type="hidden" name="id" value={id} />
            <button disabled={dangXoa} className={`${nut} text-coral-600`}>
              <Trash2 className="h-4 w-4" /> {dangXoa ? "Đang xoá…" : "Xoá"}
            </button>
          </form>
        )}
      </div>
      <KetQuaHien kq={kqMk} />
      <KetQuaHien kq={kqVt} />
      <KetQuaHien kq={kqXoa} />
    </div>
  );
}
