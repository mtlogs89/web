import type { Metadata } from "next";
import { PageHero } from "@/components/site/page-hero";
import { GalleryGrid } from "@/components/site/gallery-grid";
import { getGalleryItems } from "@/lib/gallery";
import { site } from "@/lib/site";

export const dynamic = "force-dynamic";

const url = `${site.url}/thu-vien`;

export const metadata: Metadata = {
  // Không khai thì ăn theo layout: canonical trỏ về trang chủ, Google coi trang này là bản trùng.
  alternates: { canonical: url },
  openGraph: {
    type: "website",
    locale: "vi_VN",
    siteName: site.name,
    title: "Thư viện hàng thật khách đã gửi",
    url,
    images: [{ url: "/images/og-cover.jpg", width: 1200, height: 630, alt: site.name }],
  },
  title: "Thư viện hàng thật khách đã gửi",
  description: `Hình ảnh thực tế các kiện hàng khách đã gửi đi quốc tế qua ${site.name}: thực phẩm, đặc sản, quà tặng, hàng kinh doanh được đóng gói chuẩn.`,
};

export default async function GalleryPage() {
  const items = await getGalleryItems();
  return (
    <>
      <PageHero
        title="Hàng thật khách đã gửi"
        subtitle="Hình ảnh thực tế các kiện hàng được Minh Thiện đóng gói và gửi đi quốc tế mỗi ngày — minh bạch và đáng tin."
        crumbs={[{ name: "Thư viện", href: "/thu-vien" }]}
      />
      <section className="mx-auto max-w-7xl px-6 py-12">
        <GalleryGrid items={items} eager={8} />
      </section>
    </>
  );
}
