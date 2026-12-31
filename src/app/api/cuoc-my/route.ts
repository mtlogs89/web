import { NextResponse } from "next/server";
import { getDestinations } from "@/lib/price-tables";

export const dynamic = "force-dynamic";

/**
 * Bảng cước đi Mỹ (đi tiết kiệm, đã bao thuế) cho ô "Ước tính cước" ở landing tĩnh
 * public/van-chuyen-hang-di-my. Lấy cùng nguồn với công cụ tính cước của web
 * (/admin/bang-gia), nên đổi giá ở admin là landing đổi theo. Trước 31/12/2026 landing
 * nhân thẳng 79.000đ/kg — giá đi tàu cho lô trên 500kg — nên kiện 5kg ra 395.000đ.
 */
export async function GET() {
  const vung = (await getDestinations())
    .filter((d) => d.key === "my" || d.parent === "my")
    .flatMap((d) =>
      d.table.type === "steps" && d.table.prices.length
        ? [{ ten: d.regionLabel ?? d.label, gia: d.table.prices, tren20: d.table.over20PerKg, ngay: d.transit, phuThu: d.surcharge }]
        : [],
    );
  if (!vung.length) return NextResponse.json({ error: "Chưa có bảng giá" }, { status: 503 });
  return NextResponse.json(
    {
      ngay: vung[0].ngay,
      vung: vung.map(({ ten, gia, tren20 }) => ({ ten, gia, tren20 })),
      phuThu: { thuoc: vung[0].phuThu.thuoc_tpcn ?? 0, mypham: vung[0].phuThu.my_pham ?? 0 },
    },
    { headers: { "Cache-Control": "public, max-age=300" } },
  );
}
