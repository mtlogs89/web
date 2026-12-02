import type { Metadata } from "next";
import { KienThucListing } from "@/components/site/kien-thuc-listing";
import { kienThucMetadata } from "@/lib/kien-thuc-metadata";
import { permanentRedirect } from "next/navigation";
import { KT_PATH } from "@/lib/kien-thuc";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ page?: string }> };

export async function generateMetadata(): Promise<Metadata> {
  return kienThucMetadata(undefined);
}

export default async function KienThucPage({ searchParams }: Props) {
  const { page } = await searchParams;
  // Hết phân trang (02/12/2026): link cũ ?page=N → 301 về /kien-thuc.
  if (page !== undefined) permanentRedirect(KT_PATH);
  return <KienThucListing />;
}
