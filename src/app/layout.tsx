import type { Metadata } from "next";
import Script from "next/script";
import { Be_Vietnam_Pro } from "next/font/google";
import "./globals.css";
import { GTM_ID, GTM_SCRIPT } from "@/lib/gtm";
import { openaiPixelInstallScript } from "@/lib/openai-pixel";
import { site } from "@/lib/site";

const beVietnam = Be_Vietnam_Pro({
  variable: "--font-be-vietnam",
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700", "800", "900"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: {
    default: `${site.name} — Gửi hàng đi Mỹ, Úc, Canada, Châu Âu từ TP.HCM`,
    template: `%s | ${site.name}`,
  },
  description: site.description,
  keywords: [
    "gửi hàng đi Mỹ",
    "gửi hàng đi Úc",
    "vận chuyển quốc tế",
    "nhập hàng Trung Quốc",
    "Minh Thiện Logistics",
  ],
  // Thẻ chia sẻ Facebook/Zalo: KHÔNG khai title, description ở đây, Next tự lấy của từng trang.
  // Khai cứng thì trang nào chia sẻ cũng hiện thành trang chủ. "./" là địa chỉ của chính trang đó.
  openGraph: {
    type: "website",
    locale: "vi_VN",
    siteName: site.name,
    url: "./",
    images: [{ url: "/images/og-cover.jpg", width: 1200, height: 630, alt: site.name }],
  },
  twitter: { card: "summary_large_image" },
  alternates: { canonical: site.url },
  robots: { index: true, follow: true },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="vi" className={`${beVietnam.variable} h-full antialiased`}>
      <head>
        {/*
          ChatGPT Ads pixel — đúng snippet Ads Manager, một lần mỗi lần tải trang.
          Đặt ở <head> để bắt oppref lúc trình duyệt đọc HTML, trước React.
          next/script beforeInteractive trên bản Next này chỉ xếp mã vào hàng
          đợi __next_s và chạy sau khi tải bundle, nên không dùng cho pixel.
          GTM bên dưới giữ nguyên, chạy song song.
        */}
        <script id="openai-ads-pixel" dangerouslySetInnerHTML={{ __html: openaiPixelInstallScript() }} />
      </head>
      <body className="flex min-h-full flex-col bg-white text-ink">
        {/* Google Tag Manager (noscript) — ngay sau <body> */}
        <noscript>
          <iframe
            src={`https://www.googletagmanager.com/ns.html?id=${GTM_ID}`}
            height="0"
            width="0"
            style={{ display: "none", visibility: "hidden" }}
          />
        </noscript>
        {/* Google Tag Manager — tải trễ cho nhẹ trang, xem lib/gtm.ts */}
        <Script id="gtm" strategy="afterInteractive">
          {GTM_SCRIPT}
        </Script>
        {children}
      </body>
    </html>
  );
}
