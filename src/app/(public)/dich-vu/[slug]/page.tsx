import type { Metadata } from "next";
import Link from "next/link";
import Image from "@/components/site/anh-nen";
import { notFound } from "next/navigation";
import { Check, Phone, ArrowRight, BookOpen } from "lucide-react";
import Database from "better-sqlite3";
import { PageHero } from "@/components/site/page-hero";
import { CallAction } from "@/components/site/call-action";
import { ServiceMedia } from "@/components/site/service-media";
import { services, site } from "@/lib/site";
import { serviceContent, serviceImages } from "@/lib/service-content";
import { parseFaq } from "@/lib/articles";
import { GalleryGrid } from "@/components/site/gallery-grid";
import { ServiceArticleDetail } from "@/components/site/service-article-detail";
import { ContactOverride } from "@/components/site/contact-override";
import { getCustomCard } from "@/lib/service-cards";
import { SERVICE_PAGES, getServicePageConfig } from "@/lib/service-pages";
import { gallery } from "@/lib/gallery";
import { getDestinations } from "@/lib/price-tables";
import { ROUTE_TRANSIT, SERVICE_ROUTE } from "@/lib/transit";
import { cauPhanConLai, laySoGiao, dongTheoTuyen, cauTomTat } from "@/lib/delivery-stats";
import {
  JsonLd,
  serviceJsonLd,
  faqJsonLd,
  breadcrumbJsonLd,
  entityGraphJsonLd,
  webPageJsonLd,
} from "@/lib/structured-data";
import { SERVICE_ANSWER, buildServiceAnswer } from "@/lib/service-answer";
import { ServiceAnswerBox } from "@/components/site/service-answer-box";
import { GuiTaiNoi } from "@/components/site/gui-tai-noi";
import { LICH_BAY } from "@/lib/lich-bay";
import { RSS_ALTERNATE } from "@/lib/rss";

const AREA_SERVED: Record<string, object> = {
  "gui-hang-di-my": { "@type": "Country", name: "United States" },
  "gui-hang-di-uc": { "@type": "Country", name: "Australia" },
  "gui-hang-di-canada": { "@type": "Country", name: "Canada" },
  "gui-hang-di-chau-au": { "@type": "Place", name: "European Union" },
  "gui-hang-di-nhat": { "@type": "Country", name: "Japan" },
  "gui-hang-di-han": { "@type": "Country", name: "South Korea" },
  "nhap-hang-mua-ho": { "@type": "Country", name: "Vietnam" },
};

export function generateStaticParams() {
  return services.map((s) => ({ slug: s.slug }));
}

export const revalidate = 3600; // làm mới mỗi giờ để bài mới kịp có link

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const service = services.find((s) => s.slug === slug);
  if (service) {
    const detail = serviceContent[slug];
    const cfg = SERVICE_ANSWER[slug];
    const ans = cfg
      ? buildServiceAnswer(cfg, (await getDestinations()).find((d) => d.key === cfg.destKey), SERVICE_ROUTE[slug] ?? "")
      : null;
    const title = ans?.seoTitle || service.title;
    const description = ans?.metaDescription || detail?.intro || service.short;
    return {
      title,
      description,
      alternates: { canonical: `${site.url}/dich-vu/${slug}`, types: RSS_ALTERNATE },
      // Khai openGraph ở trang thì Next.js bỏ hẳn khối openGraph của layout, mất luôn ảnh.
      // Thiếu dòng images thì gửi link trang dịch vụ qua Zalo/Facebook sẽ không có ảnh (lỗi 22/11–23/11).
      openGraph: {
        type: "website",
        title,
        description,
        url: `${site.url}/dich-vu/${slug}`,
        images: [{ url: "/images/og-cover.jpg", width: 1200, height: 630, alt: site.name }],
      },
    };
  }
  const custom = await getCustomCard(slug);
  if (custom) {
    return {
      title: `Gửi hàng đi ${custom.country}`,
      description: custom.intro || custom.short,
      alternates: { canonical: `${site.url}/dich-vu/${slug}` },
    };
  }
  return { title: "Không tìm thấy dịch vụ" };
}

/**
 * Bài mới nhất của tuyến, để trang dịch vụ luôn có link tới bài vừa đăng.
 *
 * Lý do: 26/09/2026 hỏi Search Console thì Google trả lời các bài mới "Đã phát hiện –
 * hiện chưa được lập chỉ mục", chưa hề crawl; trong khi /hang-gui-duoc được link từ
 * chân trang mọi trang thì đã lập chỉ mục. Khác biệt là LINK NỘI BỘ. Trang dịch vụ là
 * trang khách vào nhiều nhất nên link từ đây có sức nặng nhất.
 */
type Guide = { slug: string; title: string; coverImage: string };

function getLatestGuides(category: string, exclude: string[], take = 8) {
  if (!category) return [];
  try {
    const db = new Database(`${process.cwd()}/prisma/dev.db`);
    const rows = db.prepare(
      `SELECT slug, title, coverImage FROM Article
       WHERE published = 1 AND category = ? AND content <> ''
       ORDER BY publishedAt DESC LIMIT ?`
    ).all(category, take + exclude.length) as Guide[];
    db.close();
    return rows
      .filter((r) => !exclude.includes(r.slug))
      .slice(0, take)
      // 4 bài cũ lưu ảnh bìa dạng https://minhthienlogs.com/uploads/... — next/image chỉ
      // cho Unsplash ở remotePatterns, nên đổi về đường dẫn tương đối kẻo ảnh lỗi 400.
      .map((r) => ({ ...r, coverImage: (r.coverImage || "").replace(/^https?:\/\/(www\.)?minhthienlogs\.com/, "") }));
  } catch {
    return [];
  }
}

/** Thẻ có ảnh bìa cho khối "Cẩm nang mới nhất" — dùng chung cho cả nhánh rich lẫn nhánh thường. */
function GuideGrid({ guides }: { guides: Guide[] }) {
  return (
    <ul className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
      {guides.map((g) => (
        <li key={g.slug}>
          <Link
            href={`/tin-tuc/${g.slug}`}
            className="group block h-full overflow-hidden rounded-2xl border border-brand-50 bg-white shadow-sm transition hover:shadow-lg"
          >
            <div className="relative aspect-[16/10] w-full overflow-hidden bg-brand-50">
              {g.coverImage ? (
                <Image
                  src={g.coverImage}
                  alt={g.title}
                  fill
                  sizes="(min-width: 1024px) 280px, 50vw"
                  loading="lazy"
                  className="object-cover transition group-hover:scale-105"
                />
              ) : (
                <BookOpen className="absolute left-1/2 top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2 text-brand-300" />
              )}
            </div>
            <h3 className="line-clamp-3 p-3 text-sm font-bold leading-snug text-ink group-hover:text-brand-600 sm:p-4 sm:text-base">
              {g.title}
            </h3>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function getRelatedArticles(articleSlugs: string[]) {
  if (articleSlugs.length === 0) return [];

  try {
    const db = new Database(`${process.cwd()}/prisma/dev.db`);
    const placeholders = articleSlugs.map(() => "?").join(",");
    const rows = db.prepare(
      `SELECT slug, title, excerpt, coverImage FROM Article WHERE slug IN (${placeholders})`
    ).all(...articleSlugs) as Array<{ slug: string; title: string; excerpt: string; coverImage: string }>;
    db.close();
    // Giữ đúng thứ tự đã cấu hình trong /admin/trang-dich-vu.
    const bySlug = new Map(rows.map((r) => [r.slug, r]));
    return articleSlugs.map((s) => bySlug.get(s)).filter((r) => r != null);
  } catch (e) {
    console.error("Failed to fetch articles:", e);
    return [];
  }
}


type ArticleBody = {
  html: string;
  faqs: { q: string; a: string }[];
  phone: string | null;
  publishedAt: Date | null;
  updatedAt: Date | null;
};

function getArticleBody(articleSlug: string): ArticleBody | null {
  try {
    const db = new Database(`${process.cwd()}/prisma/dev.db`);
    const row = db.prepare(
      "SELECT content, faqJson, phone, publishedAt, updatedAt FROM Article WHERE slug = ? AND published = 1"
    ).get(articleSlug) as
      | { content: string; faqJson: string | null; phone: string | null; publishedAt: string | number | null; updatedAt: string | number | null }
      | undefined;
    db.close();
    if (!row) return null;
    const faqs = parseFaq(row.faqJson);
    const ngay = (v: string | number | null) => {
      if (v == null) return null;
      const d = new Date(typeof v === "string" && /^\d+$/.test(v) ? Number(v) : v);
      return Number.isNaN(d.getTime()) ? null : d;
    };
    return {
      html: row.content,
      faqs,
      phone: row.phone || null,
      publishedAt: ngay(row.publishedAt),
      updatedAt: ngay(row.updatedAt),
    };
  } catch (e) {
    console.error("Failed to fetch article content:", e);
    return null;
  }
}

export default async function ServicePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  // Thẻ nước tự thêm (admin) → trang chi tiết tự sinh, tái dùng ServiceArticleDetail.
  const custom = await getCustomCard(slug);
  if (custom) {
    const cUrl = `${site.url}/dich-vu/${slug}`;
    const cTitle = `Gửi hàng đi ${custom.country}`;
    const cBody = custom.articleSlug ? getArticleBody(custom.articleSlug) : null;
    return (
      <>
        <JsonLd data={serviceJsonLd({ name: cTitle, description: custom.intro || custom.short, url: cUrl })} />
        {cBody?.faqs.length ? <JsonLd data={faqJsonLd(cBody.faqs)} /> : null}
        <JsonLd
          data={breadcrumbJsonLd([
            { name: "Trang chủ", url: site.url },
            { name: "Dịch vụ", url: `${site.url}/gui-hang` },
            { name: cTitle, url: cUrl },
          ])}
        />
        <PageHero
          title={cTitle}
          subtitle={custom.intro || custom.short}
          crumbs={[
            { name: "Gửi hàng đi", href: "/gui-hang" },
            { name: cTitle, href: cUrl },
          ]}
        />
        {cBody?.phone && <ContactOverride phone={cBody.phone} />}
        <ServiceArticleDetail
          slug={slug}
          country={custom.country}
          destKey={custom.destKey}
          articleHtml={cBody?.html ?? null}
          phone={cBody?.phone ?? null}
        />
      </>
    );
  }

  const service = services.find((s) => s.slug === slug);
  const detail = serviceContent[slug];
  if (!service || !detail) notFound();

  const url = `${site.url}/dich-vu/${slug}`;
  const others = services.filter((s) => s.slug !== slug).slice(0, 3);

  // Bài nhúng + bài liên quan lấy từ /admin/trang-dich-vu (mặc định trong lib/service-pages).
  const cfg = await getServicePageConfig(slug);
  const meta = SERVICE_PAGES.find((p) => p.slug === slug);
  const rich = cfg && meta ? { ...meta, article: cfg.article } : null;
  const articleBody = rich ? getArticleBody(rich.article) : null;
  // Bài đã nhúng ở thân trang thì bỏ khỏi mục "Bài viết liên quan" để không lặp.
  const relatedArticles = getRelatedArticles(cfg?.related ?? []).filter(
    (a) => a.slug !== rich?.article,
  );
  // Số đo thật của đúng tuyến này, nếu đã đủ dữ liệu.
  const tenTuyenNgan = ROUTE_TRANSIT[SERVICE_ROUTE[slug] ?? ""]?.name ?? "";
  const dongGiao = dongTheoTuyen(await laySoGiao(), tenTuyenNgan);

  const latestGuides = getLatestGuides(
    SERVICE_ROUTE[slug] ?? "",
    [rich?.article ?? "", ...relatedArticles.map((a) => a.slug)].filter(Boolean),
  );

  // Tuyến đồng giá theo kg (Hàn): khối trả lời nhanh + bảng giá dựng từ lib/pricing.ts.
  const answerCfg = SERVICE_ANSWER[slug];
  const answer = answerCfg
    ? buildServiceAnswer(
        answerCfg,
        (await getDestinations()).find((d) => d.key === answerCfg.destKey),
        SERVICE_ROUTE[slug] ?? "",
      )
    : null;

  // FAQ hiển thị trên các trang rich là FAQ trong bài, nên schema phải lấy đúng bộ đó.
  // Có bảng giá thì 2 câu giá lấy từ bảng (một nguồn), bỏ câu giá cũ trong bài để khỏi lệch số.
  const faqGoc = articleBody?.faqs.length ? articleBody.faqs : detail.faqs;
  const faqsForSchema = answer
    ? [...answer.faqs, ...faqGoc.filter((f) => !/giá|bao nhiêu tiền|cước/i.test(f.q))]
    : faqGoc;
  // Hỏi–đáp khai ra schema thì PHẢI hiện cho người đọc, nếu không Google không tính.
  // Thân bài nhúng của trang Mỹ đã có sẵn mục này; 5 trang còn lại thì chưa nên phải tự vẽ.
  const faqDaCoTrongBai = !answer && /Câu hỏi thường gặp/i.test(articleBody?.html ?? "");
  const faqCanVe = faqDaCoTrongBai ? [] : faqsForSchema;

  // Giá cho schema lấy đúng bảng của công cụ tính trên trang (chỉ tuyến có bảng theo mốc cân).
  const dest = rich ? (await getDestinations()).find((d) => d.key === rich.destKey) : undefined;
  const schemaPrice =
    dest && dest.table.type === "steps"
      ? {
          low: dest.table.prices[0],
          high: dest.table.prices[dest.table.prices.length - 1],
          note: `Cước trọn gói tham khảo từ 0,5kg đến 20kg${dest.baoThue ? ", đã bao thuế" : ""}${ROUTE_TRANSIT[SERVICE_ROUTE[slug]] ? `; thời gian: ${ROUTE_TRANSIT[SERVICE_ROUTE[slug]].text}` : ""}. Hàng trên 20kg liên hệ.`,
        }
      : undefined;

  // Ngày cập nhật thật của nội dung trang = ngày sửa bài nhúng (hoặc hôm chủ chốt giá tuyến).
  const giaNgay = answerCfg?.giaCapNhat ? new Date(`${answerCfg.giaCapNhat}T00:00:00+07:00`) : null;
  const updated = [articleBody?.updatedAt, giaNgay].filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0] ?? new Date();
  const metaDescription = answer?.metaDescription || detail.intro;

  return (
    <>
      <JsonLd data={entityGraphJsonLd()} />
      <JsonLd
        data={webPageJsonLd({
          url,
          name: answer?.seoTitle || service.title,
          description: metaDescription,
          datePublished: articleBody?.publishedAt?.toISOString(),
          dateModified: updated.toISOString(),
          mainEntityId: `${url}#service`,
        })}
      />
      <JsonLd
        data={serviceJsonLd({
          name: service.title,
          description: metaDescription,
          url,
          areaServed: AREA_SERVED[slug],
          price: schemaPrice,
          unitPrice: answer ? { perKg: answer.perKg, note: answer.note } : undefined,
        })}
      />
      <JsonLd data={faqJsonLd(faqsForSchema)} />
      <JsonLd
        data={breadcrumbJsonLd([
          { name: "Trang chủ", url: site.url },
          { name: "Dịch vụ", url: `${site.url}/gui-hang` },
          { name: service.title, url },
        ])}
      />

      <PageHero
        title={service.title}
        subtitle={detail.intro}
        crumbs={[
          { name: service.group === "nhap-hang" ? "Nhập hàng" : "Gửi hàng đi", href: service.group === "nhap-hang" ? "/nhap-hang" : "/gui-hang" },
          { name: service.title, href: url },
        ]}
      />

      {rich ? (
        <>
          {articleBody?.phone && <ContactOverride phone={articleBody.phone} />}
          {answer ? (
            <>
              <ServiceAnswerBox answer={answer} updated={updated} hangGuiDuocHref={`/hang-gui-duoc/${answerCfg?.tuyenHang}`} />
              <GuiTaiNoi
                country={answerCfg?.country ?? rich.country}
                lich={answerCfg ? LICH_BAY[answerCfg.lichBay] : undefined}
                baiTheoNoi={answerCfg?.baiTheoNoi}
              />
            </>
          ) : (
            <p className="mx-auto max-w-4xl px-4 pt-8 text-sm text-ink-muted sm:px-6">
              Cập nhật <time dateTime={updated.toISOString()}>{updated.toLocaleDateString("vi-VN")}</time>
              {" · "}Biên soạn:{" "}
              <Link href="/gioi-thieu" rel="author" className="author font-semibold text-brand-700 hover:underline">
                đội ngũ {site.name}
              </Link>
            </p>
          )}
          <ServiceArticleDetail
            slug={slug}
            country={rich.country}
            destKey={rich.destKey}
            articleHtml={articleBody?.html ?? null}
            phone={articleBody?.phone ?? null}
          />

          {relatedArticles.length > 0 && (
            <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
              <h2 className="flex items-center gap-2 text-2xl font-black text-ink">
                <BookOpen className="h-6 w-6" /> Bài viết liên quan
              </h2>
              <p className="mt-2 text-ink-soft">Đọc thêm kinh nghiệm, tư vấn chuyên sâu về dịch vụ này.</p>
              <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {relatedArticles.map((article) => (
                  <Link
                    key={article.slug}
                    href={`/tin-tuc/${article.slug}`}
                    className="group overflow-hidden rounded-3xl border border-brand-50 bg-white shadow-sm transition hover:shadow-lg"
                  >
                    {article.coverImage && (
                      <div className="relative h-40 w-full overflow-hidden">
                        <Image
                          src={article.coverImage}
                          alt={article.title}
                          fill
                          sizes="(min-width: 1024px) 380px, (min-width: 640px) 45vw, 100vw"
                          loading="lazy"
                          className="object-cover transition group-hover:scale-105"
                        />
                      </div>
                    )}
                    <div className="p-5">
                      <h3 className="line-clamp-2 font-bold text-ink group-hover:text-brand-600">{article.title}</h3>
                      <p className="mt-2 line-clamp-2 text-sm text-ink-soft">{article.excerpt}</p>
                      <div className="mt-4 flex items-center gap-1.5 font-semibold text-brand-600">
                        Đọc bài <ArrowRight className="h-4 w-4" />
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {dongGiao.length > 0 && (
            <section className="mx-auto max-w-6xl px-4 pt-4 sm:px-6">
              <div className="rounded-3xl border border-brand-100 bg-brand-50/60 p-6">
                <h2 className="text-xl font-black text-ink">Thời gian giao thực tế tuyến {tenTuyenNgan}</h2>
                <p className="mt-2 text-ink-soft">{cauTomTat(dongGiao, tenTuyenNgan)}</p>
                <ul className="mt-3 space-y-1 text-sm text-ink-soft">
                  {dongGiao.map((d) => (
                    <li key={d.nhom}>
                      <strong className="text-ink">{d.tenNhom}:</strong> trung vị {d.trungVi} ngày làm việc trên {d.soKien} kiện đã giao,{" "}
                      {d.trongHan}% giao trong vòng {d.henHi} ngày. {cauPhanConLai(d)}
                    </li>
                  ))}
                </ul>
                <Link href="/thoi-gian-giao-thuc-te" className="mt-3 inline-block font-semibold text-brand-600 hover:underline">
                  Xem cách đo và số liệu đầy đủ →
                </Link>
              </div>
            </section>
          )}

          {faqCanVe.length > 0 && (
            <section className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
              <h2 className="text-2xl font-black text-ink">Câu hỏi thường gặp</h2>
              <div className="mt-6 space-y-3">
                {faqCanVe.map((f) => (
                  <details key={f.q} className="group rounded-2xl border border-brand-50 bg-white p-5 shadow-sm">
                    <summary className="cursor-pointer list-none font-bold text-ink marker:hidden group-open:text-brand-600">
                      <h3 className="inline text-base font-bold">{f.q}</h3>
                    </summary>
                    <p className="mt-3 text-ink-soft">{f.a}</p>
                  </details>
                ))}
              </div>
            </section>
          )}

          {latestGuides.length > 0 && (
            <section className="mx-auto max-w-6xl px-4 pb-14 sm:px-6">
              <h2 className="text-2xl font-black text-ink">Cẩm nang mới nhất</h2>
              <p className="mt-2 text-ink-soft">Kinh nghiệm, thủ tục và bảng so sánh cập nhật cho tuyến này.</p>
              <GuideGrid guides={latestGuides} />
            </section>
          )}
        </>
      ) : (
      <section className="mx-auto max-w-7xl px-6 py-12">
        {serviceImages[slug] && (
          <div className="relative mb-8 h-56 w-full overflow-hidden rounded-3xl shadow-lg shadow-brand-500/10 md:h-72">
            <Image
              src={serviceImages[slug]}
              alt={service.title}
              fill
              priority
              sizes="100vw"
              className="object-cover"
            />
          </div>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {detail.highlights.map((h) => (
            <div key={h.title} className="rounded-3xl border border-brand-50 bg-white p-6 shadow-sm">
              <div className="font-black text-brand-600">{h.title}</div>
              <p className="mt-1 text-sm text-ink-soft">{h.desc}</p>
            </div>
          ))}
        </div>

        <div className="mt-10 grid grid-cols-1 gap-10 lg:grid-cols-[1.4fr_1fr]">
          <div>
            <h2 className="text-2xl font-black text-ink">Nhận gửi những mặt hàng gì?</h2>
            <ul className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {detail.items.map((it) => (
                <li key={it} className="flex items-center gap-3 rounded-2xl bg-brand-50 px-4 py-3">
                  <Check className="h-5 w-5 shrink-0 text-brand-600" />
                  <span className="font-medium text-ink">{it}</span>
                </li>
              ))}
            </ul>

            <h2 className="mt-10 text-2xl font-black text-ink">Câu hỏi thường gặp</h2>
            <div className="mt-5 space-y-3">
              {detail.faqs.map((f, i) => (
                <details key={i} className="rounded-2xl border border-brand-50 bg-white p-5 shadow-sm">
                  <summary className="cursor-pointer font-bold text-ink">{f.q}</summary>
                  <p className="mt-2 text-ink-soft">{f.a}</p>
                </details>
              ))}
            </div>
          </div>

          <aside>
            <div className="sticky top-24 rounded-3xl p-7 text-white shadow-xl shadow-brand-500/30" style={{ background: "linear-gradient(135deg,#1FB6A2,#0f7568)" }}>
              <ServiceMedia service={service} />
              <h3 className="mt-4 text-xl font-black">Báo giá {service.title.toLowerCase()}</h3>
              <p className="mt-2 text-white/80">Tư vấn miễn phí, báo giá chính xác trong 5 phút.</p>
              <CallAction
                phone={site.phone}
                className="mt-5 flex items-center justify-center gap-2 rounded-xl bg-white py-3.5 font-bold text-brand-700"
              >
                <Phone className="h-5 w-5" /> {site.phoneDisplay}
              </CallAction>
              <Link
                href="/lien-he"
                className="mt-3 flex items-center justify-center gap-2 rounded-xl bg-coral-500 py-3.5 font-semibold text-white hover:bg-coral-600"
              >
                Gửi yêu cầu báo giá
              </Link>
            </div>
          </aside>
        </div>

        {latestGuides.length > 0 && (
          <div className="mt-14">
            <h2 className="text-2xl font-black text-ink">Cẩm nang mới nhất</h2>
            <p className="mt-2 text-ink-soft">Kinh nghiệm, thủ tục và bảng so sánh cập nhật cho tuyến này.</p>
            <GuideGrid guides={latestGuides} />
          </div>
        )}

        {relatedArticles.length > 0 && (
          <div className="mt-14">
            <h2 className="flex items-center gap-2 text-2xl font-black text-ink">
              <BookOpen className="h-6 w-6" /> Bài viết liên quan
            </h2>
            <p className="mt-2 text-ink-soft">Đọc thêm kinh nghiệm, tư vấn chuyên sâu về tuyến này.</p>
            <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {relatedArticles.map((article) => (
                <Link
                  key={article.slug}
                  href={`/tin-tuc/${article.slug}`}
                  className="group overflow-hidden rounded-3xl border border-brand-50 bg-white shadow-sm transition hover:shadow-lg"
                >
                  {article.coverImage && (
                    <div className="relative h-40 w-full overflow-hidden">
                      <Image
                        src={article.coverImage}
                        alt={article.title}
                        fill
                        sizes="(min-width: 1024px) 380px, (min-width: 640px) 45vw, 100vw"
                        loading="lazy"
                        className="object-cover transition group-hover:scale-105"
                      />
                    </div>
                  )}
                  <div className="p-5">
                    <h3 className="line-clamp-2 font-bold text-ink group-hover:text-brand-600">{article.title}</h3>
                    <p className="mt-2 line-clamp-2 text-sm text-ink-soft">{article.excerpt}</p>
                    <div className="mt-4 flex items-center gap-1.5 font-semibold text-brand-600">
                      Đọc bài <ArrowRight className="h-4 w-4" />
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}

        <div className="mt-14">
          <h2 className="text-2xl font-black text-ink">Hàng thực tế khách đã gửi</h2>
          <p className="mt-2 text-ink-soft">Hình ảnh thật tại kho Minh Thiện — minh bạch, đáng tin.</p>
          <div className="mt-5">
            <GalleryGrid items={gallery.slice(0, 4)} />
          </div>
          <div className="mt-4">
            <Link href="/thu-vien" className="inline-flex items-center gap-1.5 font-semibold text-brand-600">
              Xem thêm hàng đã gửi <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>

        {relatedArticles.length > 0 && (
          <div className="mt-14">
            <h2 className="flex items-center gap-2 text-2xl font-black text-ink">
              <BookOpen className="h-6 w-6" /> Bài viết liên quan
            </h2>
            <p className="mt-2 text-ink-soft">Đọc thêm kinh nghiệm, tư vấn chuyên sâu về dịch vụ này.</p>
            <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {relatedArticles.map((article) => (
                <Link
                  key={article.slug}
                  href={`/tin-tuc/${article.slug}`}
                  className="group overflow-hidden rounded-3xl border border-brand-50 bg-white shadow-sm transition hover:shadow-lg"
                >
                  {article.coverImage && (
                    <div className="relative h-40 w-full overflow-hidden">
                      <Image
                        src={article.coverImage}
                        alt={article.title}
                        fill
                        sizes="(min-width: 1024px) 380px, (min-width: 640px) 45vw, 100vw"
                        loading="lazy"
                        className="object-cover transition group-hover:scale-105"
                      />
                    </div>
                  )}
                  <div className="p-5">
                    <h3 className="line-clamp-2 font-bold text-ink group-hover:text-brand-600">{article.title}</h3>
                    <p className="mt-2 line-clamp-2 text-sm text-ink-soft">{article.excerpt}</p>
                    <div className="mt-4 flex items-center gap-1.5 font-semibold text-brand-600">
                      Đọc bài <ArrowRight className="h-4 w-4" />
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}

        <div className="mt-14">
          <h2 className="text-2xl font-black text-ink">Dịch vụ khác</h2>
          <div className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-3">
            {others.map((s) => (
              <Link
                key={s.slug}
                href={`/dich-vu/${s.slug}`}
                className="group flex items-center justify-between rounded-3xl border border-brand-50 bg-white p-6 shadow-sm transition hover:-translate-y-1 hover:shadow-lg"
              >
                <div className="flex items-center gap-3">
                  <ServiceMedia service={s} size="sm" />
                  <span className="font-bold text-ink">{s.title}</span>
                </div>
                <ArrowRight className="h-5 w-5 text-brand-600 transition group-hover:translate-x-1" />
              </Link>
            ))}
          </div>
        </div>
      </section>
      )}
    </>
  );
}
