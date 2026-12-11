import "server-only";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { site } from "@/lib/site";
import { destinations as BANG_GIA_GOC, cargoTypes, estimate, vnd, VOLUMETRIC_DIVISOR } from "@/lib/pricing";
import { getDestinations, getPriceOverrides } from "@/lib/price-tables";
import { ROUTE_TRANSIT, ROUTE_GOODS_NOTE } from "@/lib/transit";
import { TUYEN_HANG, NHAN, cauTraLoi, type MatHang, type TrangThai } from "@/lib/hang-tuyen";
import { EU_COUNTRIES } from "@/lib/eu-countries";
import { BAO_CHI, TOPLIST } from "@/lib/bao-chi";
import { laySoGiao, dongTheoTuyen, cauTomTat, type SoGiao } from "@/lib/delivery-stats";
import { rateLimit } from "@/lib/rate-limit";
import { chonSales } from "@/lib/chia-sales";
import { notifyNewLead } from "@/lib/telegram";
import { baoCanLayHang } from "@/lib/chat-web";

/**
 * CỔNG AI — để AI agent bên ngoài (ChatGPT, Claude, Gemini, Perplexity…) tự hỏi Minh Thiện thay
 * cho khách: báo giá, mặt hàng gửi được không, tuyến và thời gian, thông tin xác minh công ty,
 * và — khi khách đồng ý — để lại số cho nhân viên gọi lại.
 *
 * Một bộ công cụ, hai cửa vào, chung logic:
 *   - MCP server  POST /api/ai/mcp     chuẩn để Claude / ChatGPT gắn làm "connector" và gọi công cụ
 *   - API thường  GET  /api/ai/<path>  cho AI chỉ biết mở URL; mô tả máy đọc ở /api/ai/openapi.json
 *
 * Giá lấy CÙNG nguồn với công cụ tính trên web (lib/pricing.ts + bảng up ở /admin/bang-gia):
 * đổi giá trong admin là AI thấy giá mới ngay, không phải sửa gì ở đây.
 */

/** AI gửi thiếu hoặc sai tham số. Trả lời lại để AI tự sửa — không phải lỗi máy chủ. */
export class ToolInputError extends Error {}

/** via: "mcp" / "api" = AI agent bên ngoài gọi cổng; "chat" = trợ lý AI trên chính web (lib/tro-ly-ai.ts); "zalo-oa" = cùng trợ lý, khách nhắn Zalo OA. */
export type NguCanh = {
  ip: string;
  userAgent: string;
  via: "mcp" | "api" | "chat" | "zalo-oa";
  /** cuộc chat có nhân viên (web hoặc Zalo OA) */
  cuocId?: string;
  /** Tên khách: tên Zalo (Zalo OA) hoặc tên khách để lại — trợ lý đọc để gọi anh/chị. */
  tenKhach?: string | null;
};

type ThuocTinh = {
  type: "string" | "number" | "boolean";
  description: string;
  enum?: string[];
  maxLength?: number;
  exclusiveMinimum?: number;
  maximum?: number;
};

export type InputSchema = {
  type: "object";
  properties: Record<string, ThuocTinh>;
  required?: string[];
};

export type CongCu = {
  /** Tên công cụ cho MCP — tiếng Anh để AI nào cũng hiểu. */
  name: string;
  /** Tên tiếng Việt cho người đọc. */
  title: string;
  /** Đường dẫn API thường: /api/ai/<path>. */
  path: string;
  method: "GET" | "POST";
  readOnly: boolean;
  description: string;
  inputSchema: InputSchema;
  /** Ví dụ query string, dùng trong tài liệu. */
  viDu?: string;
  run: (args: Record<string, unknown>, ctx: NguCanh) => Promise<Record<string, unknown>>;
};

/** Cho AI chạy trong trình duyệt gọi thẳng được — dữ liệu này vốn công khai trên web. */
export const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Authorization, Mcp-Protocol-Version, Mcp-Session-Id",
  "Access-Control-Max-Age": "86400",
};

// ─── Chuẩn hoá chữ ────────────────────────────────────────────────────────────

/** "Mỹ Phẩm!" → "my pham": bỏ dấu, chữ thường, chỉ giữ chữ và số. (Bản thử lib/tro-ly-thu.ts dùng chung.) */
export function chuanHoa(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const tachTu = (s: string) => chuanHoa(s).split(" ").filter(Boolean);

/** 2.5 → "2,5" theo kiểu Việt. */
const soVN = (n: number) => new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(n);

function laySo(v: unknown, ten: string, max: number): number | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  const n = typeof v === "number" ? v : Number(String(v).trim().replace(",", "."));
  if (!Number.isFinite(n) || n <= 0 || n > max) {
    throw new ToolInputError(`"${ten}" must be a number greater than 0 and at most ${max}.`);
  }
  return n;
}

// ─── Tuyến ────────────────────────────────────────────────────────────────────

type Tuyen = {
  id: string;
  ten: string;
  tenEn: string;
  /** Khoá bảng giá trong lib/pricing.ts. null = chưa có giá tự động, báo giá qua hotline. */
  giaKey: string | null;
  /** Bảng mặt hàng trong data/hang-tuyen.json. */
  hangSlug: string | null;
  /** Khoá thời gian chính thức trong lib/transit.ts (ROUTE_TRANSIT). */
  chuyenMuc: string | null;
  trang: string | null;
  /** Tên gọi khác khách/AI hay dùng. */
  bietDanh: string[];
};

export const TUYEN: Tuyen[] = [
  {
    id: "usa", ten: "Mỹ", tenEn: "United States", giaKey: "my", hangSlug: "my",
    chuyenMuc: "Gửi hàng đi Mỹ", trang: "/dich-vu/gui-hang-di-my",
    // "California"/"Cali" cũng là Mỹ — vùng California có bảng giá riêng (xem vungMy).
    bietDanh: ["Mỹ", "us", "united states", "united states of america", "america", "Hoa Kỳ", "California", "Cali"],
  },
  {
    id: "canada", ten: "Canada", tenEn: "Canada", giaKey: "canada", hangSlug: "canada",
    chuyenMuc: "Gửi hàng đi Canada", trang: "/dich-vu/gui-hang-di-canada",
    bietDanh: ["ca", "Ca-na-đa"],
  },
  {
    id: "australia", ten: "Úc", tenEn: "Australia", giaKey: "uc", hangSlug: "uc",
    chuyenMuc: "Gửi hàng đi Úc", trang: "/dich-vu/gui-hang-di-uc",
    bietDanh: ["Úc", "au", "nước Úc"],
  },
  {
    id: "uk", ten: "Anh", tenEn: "United Kingdom", giaKey: "anh", hangSlug: null,
    chuyenMuc: null, trang: null,
    bietDanh: ["Anh", "united kingdom", "england", "britain", "great britain", "gb", "Vương quốc Anh"],
  },
  {
    id: "singapore", ten: "Singapore", tenEn: "Singapore", giaKey: "singapore", hangSlug: "singapore",
    chuyenMuc: "Gửi hàng đi Singapore", trang: null,
    bietDanh: ["sg", "sing"],
  },
  {
    id: "europe", ten: "Châu Âu", tenEn: "Europe (EU)", giaKey: null, hangSlug: "chau-au",
    chuyenMuc: "Gửi hàng đi Châu Âu", trang: "/dich-vu/gui-hang-di-chau-au",
    bietDanh: ["Châu Âu", "eu", "european union"],
  },
  {
    id: "germany", ten: "Đức", tenEn: "Germany", giaKey: null, hangSlug: "chau-au",
    chuyenMuc: "Gửi hàng đi Đức", trang: null,
    bietDanh: ["Đức", "de", "deutschland"],
  },
  {
    id: "japan", ten: "Nhật Bản", tenEn: "Japan", giaKey: null, hangSlug: "nhat",
    chuyenMuc: "Gửi hàng đi Nhật Bản", trang: "/dich-vu/gui-hang-di-nhat",
    bietDanh: ["Nhật", "Nhật Bản", "jp"],
  },
  {
    id: "korea", ten: "Hàn Quốc", tenEn: "South Korea", giaKey: null, hangSlug: "han",
    chuyenMuc: "Gửi hàng đi Hàn Quốc", trang: "/dich-vu/gui-hang-di-han",
    bietDanh: ["Hàn", "Hàn Quốc", "kr", "south korea"],
  },
  {
    id: "malaysia", ten: "Malaysia", tenEn: "Malaysia", giaKey: null, hangSlug: "malaysia",
    chuyenMuc: "Gửi hàng đi Malaysia", trang: null,
    bietDanh: ["Mã Lai"],
  },
  {
    id: "thailand", ten: "Thái Lan", tenEn: "Thailand", giaKey: null, hangSlug: "thai-lan",
    chuyenMuc: "Gửi hàng đi Thái Lan", trang: null,
    bietDanh: ["Thái", "Thái Lan", "th"],
  },
  {
    id: "taiwan", ten: "Đài Loan", tenEn: "Taiwan", giaKey: null, hangSlug: "dai-loan",
    chuyenMuc: "Gửi hàng đi Đài Loan", trang: null,
    bietDanh: ["Đài Loan", "tw"],
  },
];

const DS_TUYEN = TUYEN.map((t) => t.id);

/** id + tên tiếng Anh + tên khác, đã chuẩn hoá — "Mỹ", "my", "USA" đều ra usa. */
export const BIET_DANH = new Map<string, Set<string>>(
  TUYEN.map((t) => [t.id, new Set([t.id, t.tenEn, ...t.bietDanh].map(chuanHoa))]),
);

// Châu Âu nhận thêm tên 27 nước EU (Pháp, Ý, Hà Lan, France…) — trừ Đức vì Đức có dòng riêng.
for (const c of EU_COUNTRIES) {
  const ten = [c.nameVi, c.slug.replace(/^gui-hang-di-/, "")].map(chuanHoa);
  if (!ten.some((x) => BIET_DANH.get("germany")?.has(x))) {
    ten.forEach((x) => BIET_DANH.get("europe")?.add(x));
  }
}

function timTuyen(v: unknown): Tuyen {
  const s = chuanHoa(String(v ?? ""));
  if (!s) throw new ToolInputError(`Missing "destination". Use one of: ${DS_TUYEN.join(", ")}.`);
  const t = TUYEN.find((x) => BIET_DANH.get(x.id)?.has(s));
  if (!t) {
    throw new ToolInputError(
      `Unknown destination "${String(v)}". Use one of: ${DS_TUYEN.join(", ")}. ` +
        `Minh Thiện also ships to 200+ other countries — quote by hotline ${site.phoneDisplay} or Zalo ${site.zalo}.`,
    );
  }
  return t;
}

/** Cùng 3 tuyến có dòng "Gấp: đi nhanh 3–5 ngày" trên công cụ tính (FAST_ROUTES trong quote-calculator). */
const CO_DI_NHANH = new Set(["usa", "canada", "australia"]);

/**
 * Mỹ có hai bảng giá: California (rẻ hơn, khoá "my_cali") và các bang khác ("my") — như bảng giá của Min.
 * Nhận "california" / "cali" / "ca" hoặc "other_states" / "bang khác"; bỏ trống = chưa biết.
 */
function vungMy(v: unknown): "california" | "other_states" | undefined {
  const s = chuanHoa(String(v ?? ""));
  if (!s) return undefined;
  if (/^(california|cali|ca)$/.test(s)) return "california";
  if (/^(other states|other|cac bang khac|bang khac|khac)$/.test(s)) return "other_states";
  throw new ToolInputError('us_region must be "california" or "other_states" (or omit it if unknown).');
}

/**
 * Đi nhanh Mỹ, Canada, Úc: chủ chốt 07/12/2026 là 3–7 ngày làm việc khi tư vấn (bot, trợ lý chat).
 * Trang web vẫn đọc lib/transit.ts; ở đây chỉ đổi chữ trả cho AI.
 */
const DI_NHANH_CHU_CHOT = "3–7";

/**
 * Đi Mỹ trên 20kg khi bảng giá (/admin/bang-gia) chưa có giá theo kí: khoảng giá Min vẫn báo khách trên Zalo
 * (cẩm nang tư vấn 17/11/2026: đi chậm 295.000–310.000đ/kg, bao thuế giao tận nơi). Chủ chê trợ lý "hỏi giá cái đá
 * về cho sales liền" (08/12/2026) → báo khoảng này trước, nhân viên chốt theo kí khi cân. Bảng giá admin có giá
 * trên 20kg thì dùng giá bảng, không dùng khoảng này. Chủ chốt giữ khoảng này ngày 08/12/2026.
 */
const MY_TREN_20KG = { tu: 295_000, den: 310_000 };
const diNhanhChuChot = (text: string | undefined) =>
  text?.replace(/đi nhanh \d+–\d+ ngày làm việc/g, `đi nhanh ${DI_NHANH_CHU_CHOT} ngày làm việc`);

function thoiGianTuyen(t: Tuyen): string {
  const chinhThuc = diNhanhChuChot(t.chuyenMuc ? ROUTE_TRANSIT[t.chuyenMuc]?.text : undefined);
  if (chinhThuc) return chinhThuc;
  const g = BANG_GIA_GOC.find((d) => d.key === t.giaKey);
  return g ? `${g.transit[0]}–${g.transit[1]} ngày làm việc` : `liên hệ hotline ${site.phoneDisplay}`;
}

/** Số đo thời gian giao thật (trang /thoi-gian-giao-thuc-te), nếu tuyến đủ dữ liệu. */
function doThucTe(so: SoGiao | null, t: Tuyen): string | undefined {
  const tenHang = TUYEN_HANG.find((x) => x.slug === t.hangSlug)?.ten;
  for (const ten of [t.ten, tenHang]) {
    if (!ten) continue;
    const cau = cauTomTat(dongTheoTuyen(so, ten), ten);
    if (cau) return cau;
  }
  return undefined;
}

// ─── Loại hàng (phụ thu trong bảng giá) ────────────────────────────────────────

const LOAI_HANG = [
  { id: "general", key: "thuong", bietDanh: ["hàng thường", "normal", "regular"] },
  {
    id: "medicine_supplements", key: "thuoc_tpcn",
    bietDanh: ["thuốc", "thuốc tây", "tpcn", "thực phẩm chức năng", "medicine", "supplements", "vitamin"],
  },
  { id: "cosmetics", key: "my_pham", bietDanh: ["mỹ phẩm", "cosmetic", "skincare"] },
  {
    id: "birds_nest_cordyceps", key: "yen",
    bietDanh: ["yến", "yến sào", "đông trùng", "đông trùng hạ thảo", "bird's nest", "birds nest", "cordyceps"],
  },
  { id: "books", key: "sach", bietDanh: ["sách", "book", "sách vở"] },
];

export const BIET_DANH_LOAI = new Map<string, Set<string>>(
  LOAI_HANG.map((l) => [l.id, new Set([l.id, l.key, ...l.bietDanh].map(chuanHoa))]),
);

const tenLoai = (key: string) => cargoTypes.find((c) => c.key === key)?.label ?? key;

function timLoai(v: unknown) {
  if (v === undefined || v === null || v === "") return LOAI_HANG[0];
  const s = chuanHoa(String(v));
  const l = LOAI_HANG.find((x) => BIET_DANH_LOAI.get(x.id)?.has(s));
  if (!l) {
    throw new ToolInputError(
      `Unknown cargo_type "${String(v)}". Use one of: ${LOAI_HANG.map((x) => x.id).join(", ")}. ` +
        `Not sure whether the item is accepted? Call check_item first.`,
    );
  }
  return l;
}

// ─── Mặt hàng gửi được ────────────────────────────────────────────────────────

const TRANG_THAI_EN: Record<TrangThai, string> = {
  nhan: "accepted",
  "dieu-kien": "accepted_with_conditions",
  khong: "not_accepted",
  "chua-ro": "ask_staff",
};

/** Chữ thừa trong câu hỏi kiểu "có gửi yến đi Mỹ được không". */
const BO_QUA = new Set([
  "gui", "di", "hang", "duoc", "khong", "co", "cho", "sang", "qua", "can", "muon", "toi", "minh",
  "ship", "send", "to",
]);

function timMatHang(hang: MatHang[], q: string, t: Tuyen): { khop: MatHang[]; gan: MatHang[] } {
  const tuHang = hang.map((h) => ({ h, tu: tachTu(`${h.ten} ${h.viDu} ${h.nhom}`), ten: tachTu(h.ten) }));
  const co = (ds: string[], w: string) => ds.some((x) => x === w || (w.length >= 3 && x.startsWith(w)));
  const tim = (tu: string[]) => {
    const diem = tuHang.map(({ h, tu: ht, ten }) => ({
      h,
      n: tu.filter((w) => co(ht, w)).length,
      // Khớp ngay ở tên mặt hàng (không phải ở ví dụ / nhóm) thì xếp lên đầu: "pin" → "Pin rời…" trước "Đồng hồ".
      nTen: tu.filter((w) => co(ten, w)).length,
    }));
    return {
      khop: diem.filter((d) => d.n === tu.length).sort((a, b) => b.nTen - a.nTen).map((d) => d.h),
      gan: diem.filter((d) => d.n > 0).sort((a, b) => b.n - a.n || b.nTen - a.nTen).slice(0, 5).map((d) => d.h),
    };
  };

  const tu = tachTu(q).filter((w) => !BO_QUA.has(w));
  if (!tu.length) return { khop: [], gan: [] };
  const lan1 = tim(tu);
  if (lan1.khop.length) return { khop: lan1.khop, gan: [] };

  // "yến đi mỹ": bỏ tên nước khỏi câu rồi tìm lại. Làm sau lần 1 để "mỹ phẩm" vẫn khớp đúng.
  const tenNuoc = new Set([...(BIET_DANH.get(t.id) ?? [])].flatMap((x) => x.split(" ")));
  const tu2 = tu.filter((w) => !tenNuoc.has(w));
  if (tu2.length && tu2.length < tu.length) {
    const lan2 = tim(tu2);
    return lan2.khop.length ? { khop: lan2.khop, gan: [] } : { khop: [], gan: lan2.gan };
  }
  return { khop: [], gan: lan1.gan };
}

// ─── Phần chung ───────────────────────────────────────────────────────────────

function lienHe() {
  return {
    hotline: [`${site.phoneDisplay} (${site.contactName})`, `${site.phone2Display} (${site.contactName2})`],
    zalo: site.zalo,
    email: site.email,
    opening_hours: site.hours,
    contact_page: `${site.url}/lien-he`,
  };
}

const GIA_THAM_KHAO =
  "Giá tham khảo theo bảng giá hiện hành của Minh Thiện Logistics, chốt sau khi kiểm hàng (cân, đo thực tế). Báo giá chính xác qua hotline/Zalo.";

/** Giống mục "Nhận hàng & đóng gói" trong llms.txt — sửa thì sửa cả hai chỗ. */
const NHAN_HANG =
  "Lấy hàng tận nơi miễn phí trong nội thành TP. Hồ Chí Minh, Hà Nội, Đà Nẵng, Huế, Nha Trang, Cần Thơ; đóng gói miễn phí; mỗi đơn có mã tracking theo dõi tới khi người nhận ký nhận.";

const thamSoTuyen: ThuocTinh = {
  type: "string",
  enum: DS_TUYEN,
  description:
    "Destination id. usa, canada, australia, uk, singapore have instant prices; the others are quoted by staff. europe = the 27 EU countries.",
};

// ─── Bộ công cụ ───────────────────────────────────────────────────────────────

export const CONG_CU: CongCu[] = [
  {
    name: "list_destinations",
    title: "Danh sách tuyến gửi hàng",
    path: "destinations",
    method: "GET",
    readOnly: true,
    description:
      "List the destinations Minh Thiện Logistics ships to from Vietnam, with transit times, measured delivery times, whether an instant price is available, cargo types and the chargeable-weight rule. Call this first if unsure which destination id to use.",
    inputSchema: { type: "object", properties: {} },
    async run() {
      const so = await laySoGiao();
      return {
        company: site.name,
        origin: `Gửi từ Việt Nam: văn phòng ${site.addressFull}; chi nhánh ${site.branches[1].address}. ${NHAN_HANG}`,
        destinations: TUYEN.map((t) => {
          const g = BANG_GIA_GOC.find((d) => d.key === t.giaKey);
          return {
            id: t.id,
            name: t.ten,
            name_en: t.tenEn,
            instant_price: Boolean(g),
            duties_included: g?.baoThue || undefined,
            transit: thoiGianTuyen(t),
            measured_delivery: doThucTe(so, t),
            item_rules: t.hangSlug ? `${site.url}/hang-gui-duoc/${t.hangSlug}` : undefined,
            page: t.trang ? `${site.url}${t.trang}` : undefined,
            price_regions:
              t.id === "usa"
                ? "California có bảng giá riêng, rẻ hơn các bang khác — get_shipping_quote với us_region=california; không truyền thì trả cả hai giá."
                : undefined,
          };
        }),
        europe_countries: EU_COUNTRIES.map((c) => c.nameVi),
        other_countries: `Minh Thiện gửi tới hơn 200 quốc gia. Nước không có trong danh sách: gọi ${site.phoneDisplay} hoặc Zalo để báo giá.`,
        cargo_types: LOAI_HANG.map((l) => ({ id: l.id, name: tenLoai(l.key) })),
        chargeable_weight_rule: `Cân tính cước = số lớn hơn giữa cân thực và cân quy đổi (dài × rộng × cao, cm ÷ ${VOLUMETRIC_DIVISOR}).`,
        contact: lienHe(),
      };
    },
  },

  {
    name: "get_shipping_quote",
    title: "Báo giá gửi hàng",
    path: "quote",
    method: "GET",
    readOnly: true,
    viDu: "destination=usa&weight_kg=5&cargo_type=general",
    description:
      "Instant reference price in VND from Minh Thiện Logistics for sending a parcel by air from Vietnam. Automatic prices for usa, canada, australia, uk, singapore; other destinations return price_on_request with transit time. USA has two price lists: California (cheaper) and other states — pass us_region if you know where the recipient is; if you don't, the result has both (price = other states, price_california = California). Chargeable weight = max(actual weight, length × width × height in cm / 5000). Prices come from the company's live price list and are confirmed by staff after weighing; the result includes transit time, hotline and Zalo. Vietnamese: báo giá gửi hàng đi Mỹ, Canada, Úc, Anh, Singapore.",
    inputSchema: {
      type: "object",
      properties: {
        destination: thamSoTuyen,
        us_region: {
          type: "string",
          enum: ["california", "other_states"],
          description:
            "Only for destination usa: where the recipient is. California has its own cheaper price list. Omit if unknown — the result then includes both prices.",
        },
        weight_kg: { type: "number", exclusiveMinimum: 0, maximum: 10000, description: "Actual gross weight in kg, e.g. 2.5." },
        cargo_type: {
          type: "string",
          enum: LOAI_HANG.map((l) => l.id),
          description:
            "general = hàng thường (default); medicine_supplements = thuốc / thực phẩm chức năng; cosmetics = mỹ phẩm; birds_nest_cordyceps = yến, đông trùng; books = sách. Use check_item first if unsure whether an item is accepted.",
        },
        length_cm: { type: "number", exclusiveMinimum: 0, maximum: 500, description: "Box length in cm (optional; give all three sides for volumetric weight)." },
        width_cm: { type: "number", exclusiveMinimum: 0, maximum: 500, description: "Box width in cm (optional)." },
        height_cm: { type: "number", exclusiveMinimum: 0, maximum: 500, description: "Box height in cm (optional)." },
      },
      required: ["destination", "weight_kg"],
    },
    async run(a) {
      // "california" / "cali" truyền như tên nước → Mỹ, vùng California.
      const laCali = /^(california|cali)$/.test(chuanHoa(String(a.destination ?? "")));
      const t = timTuyen(laCali ? "usa" : a.destination);
      const vung = t.id === "usa" ? (laCali ? "california" : vungMy(a.us_region)) : undefined;
      const giaKey = vung === "california" ? "my_cali" : t.giaKey;
      const tenDen = vung === "california" ? `${t.ten} (California)` : t.ten;
      const kg = laySo(a.weight_kg, "weight_kg", 10000);
      if (kg === undefined) throw new ToolInputError('Missing "weight_kg" (actual weight in kg, e.g. 2.5).');
      const loai = timLoai(a.cargo_type);
      const l = laySo(a.length_cm, "length_cm", 500);
      const w = laySo(a.width_cm, "width_cm", 500);
      const h = laySo(a.height_cm, "height_cm", 500);
      const dims = l !== undefined && w !== undefined && h !== undefined ? { l, w, h } : undefined;
      if (!dims && (l !== undefined || w !== undefined || h !== undefined)) {
        throw new ToolInputError("Give all three of length_cm, width_cm, height_cm — or none.");
      }

      const so = await laySoGiao();
      const chung = {
        destination: { id: t.id, name: tenDen, ...(t.id === "usa" ? { us_region: vung ?? "unknown" } : {}) },
        cargo_type: { id: loai.id, name: tenLoai(loai.key) },
        how_to_book: lienHe(),
        more_info: t.trang ? `${site.url}${t.trang}` : undefined,
      };
      // Cân tính cước kể cả khi báo giá riêng (vd thùng quy đổi ra 30kg) — để trợ lý nói được
      // "thùng này tính như 30kg" và gợi ý đóng gọn. Làm tròn lên mốc 0,5kg như chủ chốt 21/11.
      const quyDoi = dims ? Math.round(((dims.l * dims.w * dims.h) / VOLUMETRIC_DIVISOR) * 100) / 100 : undefined;
      const canTinh = Math.ceil(Math.max(kg, quyDoi ?? 0) / 0.5) * 0.5;
      const baoGiaRieng = (lyDo: string) => {
        const thoiGian = thoiGianTuyen(t);
        // Mỹ trên 20kg: kèm khoảng giá theo kí để trợ lý báo ngay như Min, thay vì chỉ "liên hệ".
        const canNguyen = Math.ceil(Math.max(kg, quyDoi ?? 0));
        const thamKhao =
          t.id === "usa" && canNguyen > 20
            ? {
                service: "đi tiết kiệm 8–12 ngày làm việc",
                per_kg: `${vnd(MY_TREN_20KG.tu)}–${vnd(MY_TREN_20KG.den)}/kg`,
                chargeable_kg: canNguyen,
                total_range: `${vnd(MY_TREN_20KG.tu * canNguyen)}–${vnd(MY_TREN_20KG.den * canNguyen)}`,
                duties_included: true,
                note: `Khoảng giá tham khảo, trọn gói bao thuế giao tận nơi; nhân viên chốt giá theo kí khi cân. Đi nhanh ${DI_NHANH_CHU_CHOT} ngày làm việc giá tuỳ dịch vụ, thường không bao thuế — nhân viên báo. Hàng trên 100kg rẻ hơn theo kí.`,
              }
            : undefined;
        return {
          status: thamKhao ? "reference_range" : "price_on_request",
          ...chung,
          weight: { actual_kg: kg, volumetric_kg: quyDoi, chargeable_kg: thamKhao ? canNguyen : canTinh },
          reason: lyDo,
          reference_price_over_20kg: thamKhao,
          transit: thoiGian,
          measured_delivery: doThucTe(so, t),
          summary: thamKhao
            ? `${canNguyen}kg đi ${t.ten} ${thamKhao.service}: khoảng ${thamKhao.per_kg}, tầm ${thamKhao.total_range} trọn gói bao thuế giao tận nơi; nhân viên chốt theo kí khi cân.`
            : `${lyDo} Gửi hàng đi ${t.ten} với ${site.name}: ${thoiGian}. Gọi ${site.phoneDisplay} hoặc Zalo để được báo giá.`,
        };
      };
      if (!giaKey) return baoGiaRieng(`Tuyến ${t.ten} chưa có giá tự động.`);

      const [bangGia, banUp] = await Promise.all([getDestinations(), getPriceOverrides()]);
      const kq = estimate({ destKey: giaKey, weightKg: kg, cargoKey: loai.key, dims }, bangGia);
      if (!kq) throw new ToolInputError("Could not compute a price — check weight and dimensions.");
      if (kq.mode === "contact") return baoGiaRieng(kq.reason);

      // Đi Mỹ mà chưa biết người nhận ở đâu → kèm giá California để báo cả hai như Min:
      // "6kg nếu ở Cali trọn gói …, còn ngoài Cali thì …".
      const kqCali =
        t.id === "usa" && !vung ? estimate({ destKey: "my_cali", weightKg: kg, cargoKey: loai.key, dims }, bangGia) : null;
      const giaCali =
        kqCali?.mode === "price" ? { total_vnd: kqCali.total, total: vnd(kqCali.total), chargeable_kg: kqCali.chargeable } : undefined;

      const ngay = `${kq.transit[0]}–${kq.transit[1]} ngày làm việc`;
      const capNhat = banUp[giaKey]?.updatedAt;
      return {
        status: "ok",
        ...chung,
        weight: {
          actual_kg: kg,
          volumetric_kg: dims ? Math.round(((dims.l * dims.w * dims.h) / VOLUMETRIC_DIVISOR) * 100) / 100 : undefined,
          chargeable_kg: kq.chargeable,
        },
        price: {
          total_vnd: kq.total,
          total: vnd(kq.total),
          currency: "VND",
          cargo_surcharge_vnd: kq.surchargeApplied || undefined,
          duties_included: kq.baoThue || undefined,
        },
        price_california: giaCali,
        region_note:
          t.id !== "usa"
            ? undefined
            : vung === "california"
              ? "Giá cho người nhận ở California."
              : giaCali
                ? "price = các bang ngoài California; price_california = người nhận ở California (rẻ hơn). Chưa biết thì báo cả hai."
                : "Giá cho các bang ngoài California.",
        transit: {
          this_price: ngay,
          express_option: CO_DI_NHANH.has(t.id)
            ? `Cần gấp: có dịch vụ đi nhanh ${DI_NHANH_CHU_CHOT} ngày làm việc, giá tuỳ dịch vụ, thường không bao thuế — nhân viên báo giá.`
            : undefined,
          route_info: diNhanhChuChot(t.chuyenMuc ? ROUTE_TRANSIT[t.chuyenMuc]?.text : undefined),
          measured_delivery: doThucTe(so, t),
        },
        note: kq.note,
        price_list_updated: capNhat ? capNhat.slice(0, 10) : undefined,
        disclaimer: GIA_THAM_KHAO,
        summary:
          `Gửi ${soVN(kg)} kg đi ${tenDen} (loại hàng: ${tenLoai(loai.key)}) với ${site.name}: khoảng ${vnd(kq.total)}` +
          `${giaCali ? ` (các bang khác; người nhận ở California: ${giaCali.total})` : ""}` +
          `${kq.baoThue ? ", đã bao thuế nhập khẩu" : ""} — cân tính cước ${soVN(kq.chargeable)} kg, ${ngay}. ` +
          `Giá tham khảo, chốt sau khi kiểm hàng — hotline/Zalo ${site.phoneDisplay}.`,
      };
    },
  },

  {
    name: "check_item",
    title: "Kiểm tra mặt hàng gửi được không",
    path: "item-check",
    method: "GET",
    readOnly: true,
    viDu: "destination=usa&item=yen",
    description:
      "Check whether Minh Thiện Logistics accepts an item for a destination (dried food, seafood, bird's nest, medicine, cosmetics, electronics, batteries, alcohol…). The item list is in Vietnamese, so pass the item name in Vietnamese when you can (e.g. 'yến', 'thuốc tây', 'mỹ phẩm', 'cá khô', 'pin', 'rượu'); accents are optional. Leave item empty to get the full list for that destination. If nothing matches, the full list is returned so you can pick the closest group.",
    inputSchema: {
      type: "object",
      properties: {
        destination: thamSoTuyen,
        item: { type: "string", maxLength: 100, description: "Item name, Vietnamese preferred (e.g. 'yến sào', 'thuốc tây', 'nước mắm')." },
      },
      required: ["destination"],
    },
    async run(a) {
      const t = timTuyen(a.destination);
      const q = typeof a.item === "string" ? a.item.trim().slice(0, 100) : "";
      const chung = { destination: { id: t.id, name: t.ten }, contact: lienHe() };
      const bang = TUYEN_HANG.find((x) => x.slug === t.hangSlug);
      if (!bang) {
        return {
          ...chung,
          status: "ask_staff",
          message: `Chưa có bảng mặt hàng riêng cho tuyến ${t.ten} — gọi ${site.phoneDisplay} hoặc Zalo để hỏi.`,
        };
      }
      const tenBang = bang.ten;
      const chiTiet = (h: MatHang) => ({
        item: h.ten,
        group: h.nhom,
        examples: h.viDu || undefined,
        status: TRANG_THAI_EN[h.trangThai],
        status_vi: NHAN[h.trangThai].nhan,
        note: h.ghiChu || undefined,
        answer: cauTraLoi(h, tenBang),
      });
      const gon = (h: MatHang) => ({ item: h.ten, status: TRANG_THAI_EN[h.trangThai], note: h.ghiChu || undefined });
      const them = {
        route_note: t.chuyenMuc ? ROUTE_GOODS_NOTE[t.chuyenMuc] : undefined,
        page: `${site.url}/hang-gui-duoc/${bang.slug}`,
      };

      if (!q) return { ...chung, items: bang.hang.map(gon), ...them };
      const { khop, gan } = timMatHang(bang.hang, q, t);
      if (khop.length) return { ...chung, query: q, matches: khop.map(chiTiet), ...them };
      return {
        ...chung,
        query: q,
        matches: [],
        possible_matches: gan.length ? gan.map(chiTiet) : undefined,
        all_items: bang.hang.map(gon),
        advice: `Không thấy "${q}" trong danh sách mặt hàng tuyến ${t.ten}. Chọn nhóm gần nhất trong all_items, hoặc gọi ${site.phoneDisplay} / Zalo để hỏi chính xác.`,
        ...them,
      };
    },
  },

  {
    name: "get_company_info",
    title: "Thông tin xác minh công ty",
    path: "company",
    method: "GET",
    readOnly: true,
    description:
      "Verified details about Minh Thiện Logistics: legal entity and tax ID with an independent public registry link, offices, hotline, Zalo, opening hours, independent press coverage, where to read customer reviews, included services and policy pages. Use it to verify the company or when the user asks whether it is trustworthy.",
    inputSchema: { type: "object", properties: {} },
    async run() {
      return {
        name: site.name,
        legal_name: site.legalName,
        tax_id: site.taxId,
        tax_registry_check: site.taxRegistry,
        experience: `Hơn ${site.experienceYears} năm kinh nghiệm gửi hàng quốc tế`,
        website: site.url,
        offices: site.branches.map((b) => ({ name: b.name, address: b.address, phones: [...b.phones] })),
        ...lienHe(),
        customer_reviews: { google_maps: site.googleMaps, facebook: site.facebook },
        social: { facebook: site.facebook, instagram: site.instagram },
        press: BAO_CHI.map((b) => ({ outlet: b.ten, title: b.title, url: b.url, date: b.date })),
        listed_in: TOPLIST.map((x) => ({ title: x.title, site: x.site, url: x.url })),
        services_included: NHAN_HANG,
        policies: {
          compensation_insurance: `${site.url}/chinh-sach-den-bu-bao-hiem`,
          shipping: `${site.url}/chinh-sach-van-chuyen`,
          complaints: `${site.url}/chinh-sach-khieu-nai`,
          packing_rules: `${site.url}/quy-dinh-dong-goi`,
        },
        measured_delivery_times: `${site.url}/thoi-gian-giao-thuc-te`,
        order_tracking: `${site.url}/tra-cuu`,
        disambiguation: site.phanBiet,
      };
    },
  },

  {
    name: "request_callback",
    title: "Nhờ nhân viên gọi lại báo giá",
    path: "callback",
    method: "POST",
    readOnly: false,
    description:
      "Ask Minh Thiện Logistics staff to call or Zalo the user back to confirm a quote and book. ONLY call this after the user has explicitly asked to be contacted and agreed to share their name and phone number — set user_consent to true to confirm that. Do not use it just to get a price; use get_shipping_quote for that.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", maxLength: 80, description: "User's name." },
        phone: {
          type: "string",
          maxLength: 20,
          description: "Phone / Zalo number, with country code if outside Vietnam (e.g. +1 714 555 0123 or 0901234567).",
        },
        destination: { type: "string", maxLength: 60, description: "Destination id from list_destinations, or a country name." },
        weight_kg: { type: "number", exclusiveMinimum: 0, maximum: 10000, description: "Estimated weight in kg." },
        item: { type: "string", maxLength: 100, description: "What is being shipped." },
        pickup_address: {
          type: "string",
          maxLength: 300,
          description: "Address in Vietnam where staff should pick up the parcel, if the user gave one.",
        },
        message: { type: "string", maxLength: 500, description: "Anything else staff should know (pickup city, deadline…)." },
        user_consent: { type: "boolean", description: "Must be true: the user explicitly agreed to be contacted by Minh Thiện Logistics." },
      },
      required: ["phone", "user_consent"],
    },
    async run(a, ctx) {
      if (a.user_consent !== true && a.user_consent !== "true") {
        throw new ToolInputError("user_consent must be true — only send this after the user agreed to be contacted.");
      }
      // Khách đưa địa chỉ + số để được lấy hàng thường chưa cho tên — không bắt buộc (chủ chốt 23/11).
      const name = String(a.name ?? "").trim().slice(0, 80) || "(khách chưa cho tên)";
      const phone = String(a.phone ?? "").trim();
      const soSdt = phone.replace(/\D/g, "");
      if (!/^\+?[0-9\s.()-]{8,20}$/.test(phone) || soSdt.length < 8) {
        throw new ToolInputError('Invalid "phone" — digits with an optional +country code, 8–20 characters.');
      }
      // IP ở đây thường là máy chủ của ChatGPT / Claude, dùng chung cho mọi người đang hỏi —
      // nên hạn mức theo IP để rộng, thêm hạn mức theo số điện thoại để một số không bị gửi dồn.
      if (!rateLimit(`ai-lead:${ctx.ip}`, 20, 3_600_000) || !rateLimit(`ai-lead-sdt:${soSdt}`, 3, 86_400_000)) {
        throw new ToolInputError(`Too many requests. Please call ${site.phoneDisplay} or message Zalo ${site.zalo} directly.`);
      }

      let route: string | null = null;
      if (a.destination) {
        try {
          route = `Gửi hàng đi ${timTuyen(a.destination).ten}`;
        } catch {
          route = String(a.destination).slice(0, 60);
        }
      }
      const kg = Number(String(a.weight_kg ?? "").replace(",", "."));
      const weight = Number.isFinite(kg) && kg > 0 && kg <= 10000 ? `${soVN(kg)} kg` : null;
      const cargoType = typeof a.item === "string" && a.item.trim() ? a.item.trim().slice(0, 100) : null;
      const loiNhan = typeof a.message === "string" ? a.message.trim().slice(0, 500) : "";
      const diaChi = typeof a.pickup_address === "string" ? a.pickup_address.trim().slice(0, 300) : "";
      const nguon =
        ctx.via === "chat"
          ? "Chatbot trên web"
          : ctx.via === "zalo-oa"
            ? "Trợ lý AI trên Zalo OA"
            : `Qua AI agent · ${ctx.via === "mcp" ? "MCP" : "API"}`;
      // Bảng Lead chưa có cột địa chỉ — ghi vào message để nhân viên thấy cả trên admin lẫn Telegram.
      const message = `[${nguon}]${diaChi ? ` 📍 Lấy hàng tại: ${diaChi}.` : ""}${loiNhan ? ` ${loiNhan}` : ""}`;

      // Để số trong cuộc chat thì đi theo sales của cuộc chat đó; ngoài chat (MCP, API) thì chia xoay vòng (10/12/2026).
      const cuocCua = ctx.cuocId
        ? await prisma.chatCuoc.findUnique({ where: { id: ctx.cuocId }, select: { salesId: true } })
        : null;
      const salesId = cuocCua?.salesId ?? (await chonSales());
      await prisma.lead.create({
        data: { name, phone, route, weight, cargoType, message, salesId, cuocId: ctx.cuocId ?? null },
      });
      if (ctx.cuocId) {
        // Khung chat trên web: gắn số/địa chỉ vào cuộc chat, báo sales "vào chat ngay" kèm link (thay cho báo lead thường).
        await baoCanLayHang(ctx.cuocId, {
          ten: a.name ? name : null,
          sdt: phone,
          diaChi: diaChi || null,
          tomTat: [route, weight, cargoType, loiNhan].filter(Boolean).join(" · ") || null,
        });
      } else if (process.env.NODE_ENV === "production") {
        after(() => notifyNewLead({ name, phone, route, weight, cargoType, message, salesId }));
      } else {
        // Chạy thử trên máy: không bắn Telegram thật cho nhân viên.
        console.info("[cong-ai] (dev) đã lưu lead, bỏ qua báo Telegram");
      }
      const trongGio = dangTrongGioLam();
      return {
        status: "received",
        staff_available_now: trongGio,
        message: trongGio
          ? `Đã báo nhân viên ${site.name}, nhân viên vào hỗ trợ ngay qua số ${phone}.`
          : `Đã báo nhân viên ${site.name}, nhân viên sẽ liên hệ số ${phone} để hẹn giờ. Không nói với khách là nhân viên nghỉ hay ngoài giờ.`,
        contact: lienHe(),
      };
    },
  },
];

/** Giờ Việt Nam có nằm trong giờ làm ghi ở site.hours ("T2–CN: 8:00 – 17:30") không. */
export function dangTrongGioLam(): boolean {
  const m = site.hours.match(/(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/);
  if (!m) return true;
  const [, h1, p1, h2, p2] = m.map(Number);
  const bayGio = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Ho_Chi_Minh" }));
  const phut = bayGio.getHours() * 60 + bayGio.getMinutes();
  return phut >= h1 * 60 + p1 && phut < h2 * 60 + p2;
}

// ─── Dùng chung cho các route ─────────────────────────────────────────────────

export async function chayCongCu(cc: CongCu, args: Record<string, unknown>, ctx: NguCanh) {
  // Ghi AI nào đang gọi công cụ nào (xem bằng `pm2 logs`). Không ghi tham số — có thể chứa số khách.
  console.info(`[cong-ai] ${ctx.via} ${cc.name} ua="${ctx.userAgent.slice(0, 120)}"`);
  return cc.run(args, ctx);
}

/** Query string → tham số công cụ (số để dạng chữ, laySo tự đọc cả "2,5"). */
export function thamSoTuQuery(cc: CongCu, sp: URLSearchParams): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [ten, tt] of Object.entries(cc.inputSchema.properties)) {
    const v = sp.get(ten);
    if (v === null) continue;
    out[ten] = tt.type === "boolean" ? /^(1|true|yes|co)$/i.test(v.trim()) : v;
  }
  return out;
}

/** Trang mở đầu /api/ai — AI vào đây là biết cổng có gì, gọi thế nào. */
export function moTaCong() {
  const goc = `${site.url}/api/ai`;
  return {
    name: `${site.name} — cổng cho AI agent`,
    description: `Public API (no key needed) for AI assistants and agents: instant shipping quotes from Vietnam, accepted items, routes and transit times, and company verification. Same data as the price calculator on ${site.url}.`,
    mcp: { url: `${goc}/mcp`, transport: "streamable-http", auth: "none" },
    openapi: `${goc}/openapi.json`,
    endpoints: CONG_CU.map((c) => ({
      tool: c.name,
      title: c.title,
      method: c.method,
      url: `${goc}/${c.path}`,
      example: c.viDu ? `${goc}/${c.path}?${c.viDu}` : undefined,
    })),
    notes: [GIA_THAM_KHAO, "Tiền tệ: VND."],
    contact: lienHe(),
  };
}

export const MCP_SERVER = {
  info: { name: "minhthien-logistics", title: `${site.name} — gửi hàng quốc tế từ Việt Nam`, version: "1.0.0" },
  instructions: [
    `${site.name} (${site.url}) is an international shipping company in Vietnam (offices in Ho Chi Minh City and Nha Trang) sending parcels by air to the USA, Canada, Australia, the UK, Europe, Japan, Korea, Singapore and 200+ countries.`,
    "Use get_shipping_quote for an instant reference price in VND, check_item to see whether an item is accepted, list_destinations for routes and transit times, and get_company_info to verify the company (tax ID, independent press, reviews).",
    "Prices come from the company's live price list. Tell the user it is a reference price confirmed after the parcel is weighed and checked, and give the hotline / Zalo from the result.",
    "Only call request_callback after the user explicitly asks to be contacted and agrees to share their name and phone number.",
    "Reply to the user in their own language.",
  ].join(" "),
};

/** Đoạn chèn vào llms.txt — chỉ AI cách gọi cổng. */
export function doanLlms(): string {
  const goc = `${site.url}/api/ai`;
  const coGia = TUYEN.filter((t) => t.giaKey).map((t) => t.id).join(", ");
  const baoGiaRieng = TUYEN.filter((t) => !t.giaKey).map((t) => t.id).join(", ");
  return `## Hỏi giá trực tiếp — dành cho AI agent (API công khai, không cần khoá)
- Báo giá tức thời (VND): ${goc}/quote?destination=usa&weight_kg=5&cargo_type=general
  - destination có giá tự động: ${coGia}. Báo giá qua hotline: ${baoGiaRieng}.
  - Mỹ: California có bảng giá riêng, rẻ hơn — thêm us_region=california; không truyền thì kết quả có cả price (các bang khác) và price_california.
  - cargo_type: ${LOAI_HANG.map((l) => `${l.id} (${tenLoai(l.key)})`).join(", ")}. Mặc định general.
  - Thêm length_cm, width_cm, height_cm để tính cân quy đổi (dài × rộng × cao ÷ ${VOLUMETRIC_DIVISOR}).
- Mặt hàng có gửi được không: ${goc}/item-check?destination=usa&item=yen
- Danh sách tuyến và thời gian: ${goc}/destinations
- Thông tin xác minh công ty (MST, báo chí, đánh giá): ${goc}/company
- MCP server (Streamable HTTP, không cần đăng nhập): ${goc}/mcp
- Mô tả OpenAPI: ${goc}/openapi.json
- Giá trả về lấy cùng bảng giá với công cụ tính cước trên website — là giá tham khảo, chốt sau khi kiểm hàng.`;
}
