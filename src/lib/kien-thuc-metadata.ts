import { RSS_ALTERNATE } from "./rss";
import type { Metadata } from "next";
import { site } from "@/lib/site";
import { KT_PATH, categoryHref, categoryLabel } from "@/lib/kien-thuc";

/** Mỗi trang con là trụ cột riêng: tiêu đề + canonical riêng. Không còn trang ?page= (đã 301 về gốc). */
export function kienThucMetadata(cat: string | undefined): Metadata {
  const canonical = `${site.url}${cat ? categoryHref(cat) : KT_PATH}`;
  if (!cat) {
    return {
      title: `Kiến thức gửi hàng quốc tế: kinh nghiệm từng nước`,
      description:
        "Kiến thức, kinh nghiệm và hướng dẫn gửi hàng đi Mỹ, Úc, Canada, Châu Âu, Nhật, Hàn, Singapore, Malaysia, Thái Lan và nhập hàng Trung Quốc từ Minh Thiện Logistics.",
      alternates: { canonical, types: RSS_ALTERNATE },
    };
  }
  return {
    title: `${categoryLabel(cat)}: thủ tục hải quan, hàng cấm, thời gian`,
    description: `Tổng hợp bài hướng dẫn ${cat.toLowerCase()}: thời gian, cách đóng gói, hàng được và không được gửi, thủ tục hải quan — Minh Thiện Logistics, hotline ${site.phoneDisplay}.`,
    alternates: { canonical, types: RSS_ALTERNATE },
  };
}
