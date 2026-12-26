import { Fragment } from "react";
import { QuoteCalculator } from "./quote-calculator";
import type { Destination } from "@/lib/pricing";

/**
 * Nội dung bài viết (HTML từ trình soạn thảo) có hỗ trợ mã chèn.
 *
 * Gõ `[[tinh-cuoc]]` vào một dòng riêng trong bài là công cụ tính cước hiện
 * đúng chỗ đó — chủ web tự đặt được vào bất kỳ bài nào, không cần sửa code.
 */
export const QUOTE_TOKEN = "[[tinh-cuoc]]";

// TipTap bọc dòng riêng thành <p>…</p>; bắt cả trường hợp mã nằm lẫn trong đoạn.
const TOKEN_RE = /<p>\s*\[\[tinh-cuoc\]\]\s*<\/p>|\[\[tinh-cuoc\]\]/g;

/** Ảnh trong bài chỉ tải khi khách cuộn tới. */
const lazyImg = (html: string) => html.replace(/<img /g, '<img loading="lazy" decoding="async" ');

const chuThuan = (html: string) => html.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();

/**
 * Dọn HTML bài viết lúc hiện ra, không đụng dữ liệu gốc:
 * - Trang đã có H1 là tên bài → H1 trống trong thân bài thì bỏ, H1 có chữ thì hạ xuống H2.
 * - Ảnh thiếu mô tả (hoặc alt trống) → lấy tiêu đề mục đứng ngay trước ảnh, không có thì dùng `moTa`.
 * - Bảng → bọc khung tự cuộn (.bang-cuon trong globals.css). Bảng rộng hơn màn hình mà không có khung thì cả
 *   trang trượt ngang trên điện thoại, đẩy nút Gọi và Zalo ra ngoài màn hình (114 bài bị tới 26/12/2026).
 */
function donHtml(html: string, moTa: string): string {
  let muc = "";
  return html
    .replace(/<table\b[\s\S]*?<\/table>/gi, (bang) => `<div class="bang-cuon">${bang}</div>`)
    .replace(/<h1\b([^>]*)>([\s\S]*?)<\/h1>/gi, (_m, attr, chu) =>
      chuThuan(chu) || /<img\b/i.test(chu) ? `<h2${attr}>${chu}</h2>` : "",
    )
    .replace(/<h[2-4]\b[^>]*>([\s\S]*?)<\/h[2-4]>|<img\b[^>]*>/gi, (m, chu) => {
      if (chu !== undefined) {
        muc = chuThuan(chu) || muc;
        return m;
      }
      if (/\salt=("[^"]*[^"\s][^"]*"|'[^']*[^'\s][^']*')/i.test(m)) return m;
      const alt = (muc || moTa).replace(/"/g, "&quot;");
      return m.replace(/\salt(=("[^"]*"|'[^']*'))?(?=[\s/>])/i, "").replace(/^<img/i, () => `<img alt="${alt}"`);
    });
}

/** Chuyên mục bài → tuyến mặc định cho công cụ tính chèn giữa bài. */
export function destFromCategory(category: string): { destKey?: string; country: string } {
  const map: Record<string, string> = {
    "Gửi hàng đi Mỹ": "my",
    "Gửi hàng đi Canada": "canada",
    "Gửi hàng đi Úc": "uc",
    // Tuyến Hàn có bảng đồng giá từ 22/11/2026 (lib/pricing.ts key "han").
    "Gửi hàng đi Hàn Quốc": "han",
  };
  const country = category.replace(/^Gửi hàng đi\s+/i, "").trim();
  return { destKey: map[category], country: country && country !== category ? country : "nước ngoài" };
}

export function ArticleContent({
  html,
  proseClassName = "prose-mt",
  country,
  destKey,
  dests,
  phone,
}: {
  html: string;
  proseClassName?: string;
  country: string;
  destKey?: string;
  dests?: Destination[];
  phone?: string | null;
}) {
  // Regex không có nhóm bắt nên split trả về đúng các đoạn nằm giữa các mã.
  const parts = donHtml(html, `Gửi hàng đi ${country}`).split(TOKEN_RE);

  return (
    <>
      {parts.map((part, i) => (
        <Fragment key={i}>
          {part.trim() && (
            <div className={proseClassName} dangerouslySetInnerHTML={{ __html: lazyImg(part) }} />
          )}
          {i < parts.length - 1 && (
            <div
              className="-mx-2 my-8 rounded-[24px] p-[2px] shadow-xl shadow-brand-500/10 sm:mx-0"
              style={{ background: "linear-gradient(135deg,#EC5E5E 0%,#F2A93C 50%,#1FB6A2 100%)" }}
            >
              <div className="rounded-[22px] bg-white p-3.5 sm:p-6">
                <div className="mb-3 text-center">
                  <p className="text-xs font-bold uppercase tracking-wider text-coral-500">
                    Tự tính trước chi phí
                  </p>
                  <p className="mt-1 text-xl font-black leading-snug text-ink sm:text-2xl">
                    Gửi hàng đi {country} hết bao nhiêu tiền?
                  </p>
                  <p className="mt-1 text-sm text-ink-soft">
                    Nhập cân nặng — xem giá ngay, gọi liền được giảm thêm.
                  </p>
                </div>
                <QuoteCalculator defaultDestKey={destKey} dests={dests} phone={phone} source="giua-bai" />
              </div>
            </div>
          )}
        </Fragment>
      ))}
    </>
  );
}
