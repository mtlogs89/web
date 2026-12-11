import Link from "next/link";
import { CheckCircle2, CircleDashed } from "lucide-react";
import { site } from "@/lib/site";
import { cheDoTu, layKetNoi } from "@/lib/zalo-oa";
import { batTatTraLoi } from "./actions";
import { KhoaForm, RefreshForm } from "./forms";
import { ThuNhanNhuKhach } from "./thu-nhan";
import { chiAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

const gio = (d: Date | null) =>
  d ? d.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" }) : "chưa có";

function Dong({ dat, children }: { dat: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      {dat ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-brand-500" /> : <CircleDashed className="mt-0.5 h-5 w-5 shrink-0 text-slate-400" />}
      <span>{children}</span>
    </li>
  );
}

export default async function ZaloOaPage() {
  await chiAdmin(); // chỉ admin (chủ): tài khoản sales chỉ vào Chat + Yêu cầu báo giá (10/12/2026)
  const k = await layKetNoi();
  const cheDo = cheDoTu(k);
  const webhook = `${site.url}/api/zalo-oa/webhook`;
  const refreshHetHan = k.refreshLuc ? new Date(k.refreshLuc.getTime() + 90 * 86_400_000) : null;

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-black text-ink">Zalo OA</h1>
        <p className="mt-1 text-ink-muted">
          Khách nhắn vào Zalo OA của Minh Thiện được trợ lý trả lời giống khung chat trên web (báo giá, tư vấn theo cách của Min),
          tin hiện chung ở <b>Chat với khách</b>, và báo nhân viên qua Telegram / nhóm Zalo. Nhân viên trả lời ở màn chat thì tin đi thẳng về Zalo của khách.
        </p>
      </div>

      <section className="rounded-3xl border border-brand-50 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <span
            className={`rounded-full px-3 py-1 text-sm font-bold ${
              cheDo === "that" ? "bg-brand-500 text-white" : cheDo === "gia" ? "bg-sun-400 text-ink" : "bg-slate-100 text-slate-600"
            }`}
          >
            {cheDo === "that" ? "Đang chạy thật" : cheDo === "gia" ? "Chạy thử trên máy — không gửi gì ra Zalo" : "Chưa kết nối đủ"}
          </span>
          <form action={batTatTraLoi} className="ml-auto flex items-center gap-3">
            <span className="text-sm text-ink-soft">
              Trợ lý tự trả lời: <b className={k.batTraLoi ? "text-brand-700" : "text-coral-600"}>{k.batTraLoi ? "đang bật" : "đang tắt"}</b>
            </span>
            <input type="hidden" name="bat" value={k.batTraLoi ? "0" : "1"} />
            <button className={`rounded-xl px-3.5 py-2 text-sm font-semibold ${k.batTraLoi ? "border border-slate-200 text-ink-soft hover:bg-slate-50" : "bg-brand-500 text-white"}`}>
              {k.batTraLoi ? "Tắt" : "Bật"}
            </button>
          </form>
        </div>
        <p className="mt-2 text-sm text-ink-muted">Tắt thì tin khách vẫn vào màn chat và vẫn báo nhân viên, chỉ là trợ lý không tự nhắn lại.</p>
        <ul className="mt-4 space-y-1.5 text-[15px] text-ink-soft">
          <Dong dat={Boolean(k.appId && k.appSecret)}>App ID và khoá bí mật của ứng dụng</Dong>
          <Dong dat={Boolean(k.oaSecretKey)}>OA Secret Key (để kiểm tin đúng là Zalo gửi)</Dong>
          <Dong dat={Boolean(k.refreshToken)}>
            Mã truy cập: {k.hetHanLuc ? `còn hạn tới ${gio(k.hetHanLuc)} (tự làm mới)` : "chưa có"}
            {refreshHetHan && <span className="text-ink-muted"> · chuỗi mã sống tới khoảng {gio(refreshHetHan)} nếu không ai nhắn</span>}
          </Dong>
          <Dong dat={Boolean(k.suKienLuc)}>Tin Zalo gửi tới gần nhất: {gio(k.suKienLuc)}</Dong>
          <Dong dat={Boolean(k.guiLuc)}>Gửi ra Zalo thành công gần nhất: {gio(k.guiLuc)}</Dong>
        </ul>
        {k.loi && (
          <p className="mt-3 rounded-2xl bg-coral-50 px-4 py-2.5 text-sm text-coral-700">
            Lỗi gần nhất ({gio(k.loiLuc)}): {k.loi}
          </p>
        )}
      </section>

      {cheDo === "gia" && (
        <section className="rounded-3xl border border-brand-50 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-ink">Thử nhắn như khách Zalo</h2>
          <p className="mt-1 text-sm text-ink-muted">Chỉ có trên máy. Tin đi đúng đường tin Zalo thật đi; trợ lý trả lời thì hiện ở đây thay vì gửi ra Zalo.</p>
          <Link href="/admin/xem-thu" className="mt-2 inline-block text-sm font-semibold text-brand-600 underline">
            Xem web và Zalo OA đặt cạnh nhau, kèm màn nhân viên
          </Link>
          <div className="mt-4">
            <ThuNhanNhuKhach batTraLoi={k.batTraLoi} />
          </div>
        </section>
      )}

      <section className="rounded-3xl border border-brand-50 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-bold text-ink">Kết nối</h2>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-[15px] text-ink-soft">
          <li>OA đã xác thực và mua gói có Open API (gói Tăng trưởng trở lên).</li>
          <li>
            Vào developers.zalo.me → tạo ứng dụng → liên kết với OA Minh Thiện. Xin các quyền: gửi tin và thông báo qua OA, quản lý thông tin người dùng,
            nhận sự kiện quản lý tin nhắn.
          </li>
          <li>
            Mục Webhook: dán đường dẫn <code className="rounded bg-slate-100 px-1.5 py-0.5 text-sm">{webhook}</code>, bật các sự kiện “người dùng gửi tin
            nhắn” (chữ, hình, tệp, vị trí, sticker) và “OA gửi tin nhắn”.
          </li>
          <li>Chép App ID, Khoá bí mật của ứng dụng, OA Secret Key vào ô bên dưới.</li>
          <li>Vào Công cụ &amp; Hỗ trợ → API Explorer → chọn ứng dụng, loại mã “OA Access Token”, chọn OA → Cho phép → chép refresh token dán vào ô cuối.</li>
          <li>Nhắn thử từ một Zalo cá nhân vào OA, xem tin hiện ở Chat với khách, rồi mới bật “Trợ lý tự trả lời”.</li>
        </ol>
        <div className="mt-5 grid gap-6 md:grid-cols-2">
          <KhoaForm co={{ appId: Boolean(k.appId), appSecret: Boolean(k.appSecret), oaSecretKey: Boolean(k.oaSecretKey) }} />
          <RefreshForm />
        </div>
        <p className="mt-4 text-sm text-ink-muted">
          Khoá đã lưu không hiện lại ở đâu. Refresh token Zalo chỉ cho dùng một lần và sống 3 tháng — web tự đổi mã mới mỗi lần cần; nếu báo lỗi làm mới
          thì lấy refresh token mới ở API Explorer dán lại.
        </p>
      </section>
    </div>
  );
}
