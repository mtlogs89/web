"use server";

import { ArticleCard } from "@/components/site/article-card";
import { getCategories, getPublishedArticles } from "@/lib/articles";

const MOI_LAN = 24;

/** Nút "Xem thêm bài" ở /kien-thuc: trả về thẻ bài kế tiếp (render sẵn trên server). */
export async function taiThemBai(cat: string | undefined, daCo: number) {
  const skip = Math.max(0, Math.min(5000, Math.floor(Number(daCo) || 0)));
  // Chỉ nhận đúng tên chuyên mục đang có — không cho truyền chuỗi tuỳ ý vào truy vấn.
  if (cat && !(await getCategories()).some((c) => c.name === cat)) return { the: null, so: 0 };
  const bai = await getPublishedArticles({ category: cat || undefined, take: MOI_LAN, skip });
  return {
    so: bai.length,
    the: (
      <>
        {bai.map((a, i) => (
          <ArticleCard key={a.id} article={a} index={skip + i} />
        ))}
      </>
    ),
  };
}
