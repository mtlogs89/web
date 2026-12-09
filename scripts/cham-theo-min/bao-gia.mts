/**
 * Hỏi đúng công cụ báo giá trợ lý dùng (lib/cong-ai.ts get_shipping_quote), đọc DB ở máy.
 * Bộ chấm gọi: npx tsx --conditions=react-server --env-file=.env scripts/cham-theo-min/bao-gia.ts '<json mảng tham số>'
 * In ra mảng total_vnd (null nếu không có giá).
 */
import { CONG_CU, chayCongCu } from "@/lib/cong-ai";

const cc = CONG_CU.find((c) => c.name === "get_shipping_quote")!;
const ds = JSON.parse(process.argv[2] ?? "[]") as Record<string, unknown>[];
const ctx = { ip: "127.0.0.1", userAgent: "cham-theo-min", via: "api" as const };
const ra: (number | null)[] = [];
for (const p of ds) {
  try {
    const d = (await chayCongCu(cc, p, ctx)) as { price?: { total_vnd?: number } };
    ra.push(d?.price?.total_vnd ?? null);
  } catch {
    ra.push(null);
  }
}
console.log("KQ" + JSON.stringify(ra));
process.exit(0);
