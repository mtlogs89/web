import type { MetadataRoute } from "next";
import { services, site } from "@/lib/site";
import { categoryHref } from "@/lib/kien-thuc";
import { POLICY_PAGES } from "@/lib/chinh-sach";
import { getServicePageConfigs } from "@/lib/service-pages";
import { prisma } from "@/lib/prisma";
import { EMPTY_BODY } from "@/lib/articles";
import { TUYEN_HANG } from "@/lib/hang-tuyen";
import { TRANG_MAT_HANG_MY } from "@/lib/trang-mat-hang-my";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();

  const staticRoutes = ["", "/gioi-thieu", "/gui-hang", "/nhap-hang", "/thu-vien", "/kien-thuc", "/tra-cuu", "/lien-he", "/hang-gui-duoc", "/thoi-gian-giao-thuc-te", "/van-chuyen-hang-di-my",
    // Landing mặt hàng có 2 bản: /tin-tuc/<slug> (Ms Min — bản cho Google xếp hạng) và
    // /tin-tuc/<slug>-dung (Dũng — CHỈ chạy quảng cáo, canonical trỏ về bản Ms Min; chủ chốt 16/11/2026).
    // Link ngắn /<slug> vẫn 301 sang bản Dũng cho quảng cáo — sitemap không khai link ngắn đó.
    ...TRANG_MAT_HANG_MY.map((t) => `/tin-tuc/${t.slug}`), ...POLICY_PAGES.map((p) => `/${p.slug}`)].map(
    (path) => ({
      url: `${site.url}${path}`,
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: path === "" ? 1 : 0.8,
    })
  );

  const hangRoutes = TUYEN_HANG.map((t) => ({
    url: `${site.url}/hang-gui-duoc/${t.slug}`,
    lastModified: now,
    changeFrequency: "monthly" as const,
    priority: 0.7,
  }));

  const serviceRoutes = services.map((s) => ({
    url: `${site.url}/dich-vu/${s.slug}`,
    lastModified: now,
    changeFrequency: "monthly" as const,
    priority: 0.7,
  }));

  let articleRoutes: MetadataRoute.Sitemap = [];
  try {
    const articles = await prisma.article.findMany({
      where: { published: true, NOT: { content: EMPTY_BODY } },
      select: { slug: true, updatedAt: true },
      orderBy: { publishedAt: "desc" },
    });
    // Bài nhúng nguyên văn vào trang dịch vụ đã canonical về /dich-vu/... → không khai trong sitemap.
    const nhung = new Set(Object.values(await getServicePageConfigs()).map((c) => c.article));
    articleRoutes = articles.filter((a) => !nhung.has(a.slug)).map((a) => ({
      url: `${site.url}/tin-tuc/${a.slug}`,
      lastModified: a.updatedAt,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    }));
  } catch {
    // DB chưa sẵn sàng (vd lúc build) — bỏ qua, vẫn có route tĩnh
  }

  // Trang chuyên mục (/kien-thuc/<slug>) là trang trụ cột của từng tuyến — cho Google/AI biết.
  let categoryRoutes: MetadataRoute.Sitemap = [];
  try {
    const cats = await prisma.article.groupBy({
      by: ["category"],
      where: { published: true },
      _max: { updatedAt: true },
      _count: { _all: true },
    });
    categoryRoutes = cats
      .filter((c) => c._count._all >= 3)
      .map((c) => ({
        url: `${site.url}${categoryHref(c.category)}`,
        lastModified: c._max.updatedAt ?? now,
        changeFrequency: "weekly" as const,
        priority: 0.7,
      }));
  } catch {
    // như trên
  }

  return [...staticRoutes, ...hangRoutes, ...serviceRoutes, ...categoryRoutes, ...articleRoutes];
}
