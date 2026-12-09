import "server-only";
import {
  BIET_DANH,
  BIET_DANH_LOAI,
  CONG_CU,
  TUYEN,
  ToolInputError,
  chayCongCu,
  chuanHoa,
  type NguCanh,
} from "@/lib/cong-ai";
import { EU_COUNTRIES } from "@/lib/eu-countries";
import { VOLUMETRIC_DIVISOR } from "@/lib/pricing";
import { site } from "@/lib/site";
import type { SuKien } from "@/lib/tro-ly-ai";

/**
 * BẢN THỬ KHÔNG AI — chạy thay Claude khi chưa có ANTHROPIC_API_KEY, và CHỈ khi chạy trên máy
 * (`npm run dev`). Web thật thiếu key thì nút chat ẩn hẳn (xem cheDoTroLy trong lib/tro-ly-ai.ts).
 *
 * Đọc câu khách bằng luật đơn giản (tên nước, số kg, kích thước thùng, loại hàng, số điện thoại) rồi
 * gọi ĐÚNG bộ công cụ thật của cổng AI (lib/cong-ai.ts): giá, mặt hàng, thời gian, thông tin công ty
 * và lead đều là thật. Chỉ phần "hiểu câu" là luật cứng thay cho Claude, nên chỉ hiểu vài kiểu câu.
 * Dán key vào .env là tự chuyển sang Claude thật, không phải sửa code.
 */

/** Cùng lịch sử route gửi cho Claude (chỉ đọc tin "user" / "assistant" dạng chữ). */
type Tin = { role: string; content?: unknown };

// Phần kết quả công cụ mà bản thử đọc (đủ dùng, không phải toàn bộ).
type BaoGia = {
  status: string;
  destination: { id: string; name: string };
  cargo_type: { id: string; name: string };
  reason?: string;
  weight?: { actual_kg: number; volumetric_kg?: number; chargeable_kg: number };
  price?: { total: string; duties_included?: boolean };
  /** Đi Mỹ chưa biết người nhận ở đâu: kèm giá California (rẻ hơn). */
  price_california?: { total: string };
  transit?: string | { this_price: string; express_option?: string };
  note?: string;
};
type MucHang = { item: string; status: string; status_vi: string; note?: string; answer: string };
type KiemHang = {
  status?: string;
  message?: string;
  destination: { id: string; name: string };
  query?: string;
  matches?: MucHang[];
  possible_matches?: MucHang[];
  page?: string;
};
type DanhSach = {
  destinations: {
    id: string;
    name: string;
    instant_price: boolean;
    duties_included?: boolean;
    transit: string;
    measured_delivery?: string;
  }[];
};
type CongTy = {
  legal_name: string;
  tax_id: string;
  tax_registry_check: string;
  experience: string;
  offices: { name: string; address: string }[];
  opening_hours: string;
  customer_reviews: { google_maps: string };
  press: { outlet: string; url: string }[];
};

const ngu = (ms: number) => new Promise((r) => setTimeout(r, ms));
const soVN = (n: number) => new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 }).format(n);
const thuongDau = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** Bỏ dấu, chữ thường nhưng giữ dấu chấm, phẩy — để đọc "1,5kg", "40x30x20". */
const boDau = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d");

/** Cụm chữ (đã tách) có nằm liền nhau trong câu không. */
const coCum = (tu: string[], cum: string[]) => tu.some((_, i) => cum.every((w, j) => tu[i + j] === w));

// ─── Nước đến ─────────────────────────────────────────────────────────────────

/** Mọi tên nước đã chuẩn hoá ("hoa ky", "my", "usa"…), cụm dài xét trước. */
const CUM_NUOC = [...BIET_DANH.entries()]
  .flatMap(([id, ds]) => [...ds].map((x) => ({ id, tu: x.split(" ") })))
  .sort((a, b) => b.tu.length - a.tu.length);

const GIOI_TU = new Set(["di", "sang", "qua", "toi", "ve", "den", "o", "to"]);

/** Chữ "mỹ / mì" không phải nước Mỹ: mỹ phẩm, mì tôm, mì Ý… */
const KHONG_PHAI_NUOC = /\b(my|mi) (pham|tom|goi|cay|y|quang)\b/g;

/** Tên có dấu, nằm đâu trong câu cũng nhận ("giá Mỹ 5kg"). Bỏ tên trùng chữ thường gặp: anh, ý, áo. */
const TEN_CO_DAU = [
  ...TUYEN.flatMap((t) => [t.id, t.ten, t.tenEn, ...t.bietDanh].map((x) => ({ id: t.id, x }))),
  ...EU_COUNTRIES.filter((c) => c.nameVi !== "Đức").map((c) => ({ id: "europe", x: c.nameVi })),
]
  .map(({ id, x }) => ({ id, x: x.normalize("NFC").toLowerCase() }))
  .filter(({ x }) => (x.length > 2 || /[^a-z]/.test(x)) && !["anh", "ý", "áo"].includes(x))
  .sort((a, b) => b.x.length - a.x.length)
  .map(({ id, x }) => ({
    id,
    re: new RegExp(`(?<![\\p{L}\\p{N}])${x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u"),
  }));

/** Tên không dấu đủ dài để không lẫn với chữ thường ("hoa ky", "canada", "chau au"). */
const CUM_NUOC_DAI = CUM_NUOC.filter((c) => {
  const x = c.tu.join(" ");
  return x.length >= 4 && x !== "nhat" && x !== "thai";
});

/**
 * Địa danh / chữ Việt trùng tên nước viết tắt: "ở Cà Mau" ra Canada ("ca"), "Mỹ Tho" ra Mỹ,
 * "Đức Trọng" ra Đức, "Thái Bình" ra Thái Lan… Xoá đi trước khi tìm nước (lead B38, 23/11).
 */
const DIA_DANH_VN = [
  "ca mau", "ca na", "ca phe", "ca chua", "ca rot", "ca tim", "ca ri",
  "my tho", "my phuoc", "my xuyen", "my hao", "my duc", "my loc", "my dinh", "my khe", "my son", "my tu",
  "my an", "my hoa", "my thuan", "my quy", "my chanh", "my long", "my hiep", "my tra", "my yen", "my phong",
  "duc pho", "duc trong", "duc hoa", "duc hue", "duc linh", "duc co", "duc tho", "duc giang", "duc thinh",
  "duc lap", "duc my", "duc phu", "duc hanh",
  "thai binh", "thai nguyen", "thai hoa", "thai thuy", "thai hoc", "thai ha",
  "song han", "cau rong han", "han thuyen", "y te", "y ta",
].map((x) => x.split(" "));

function boDiaDanhVN(cau: string): string {
  const tu = cau.normalize("NFC").split(/\s+/);
  const tron = tu.map((w) => boDau(w).replace(/[^a-z0-9]/g, ""));
  for (let i = 0; i < tu.length; i++) {
    const d = DIA_DANH_VN.find((x) => x.every((w, j) => tron[i + j] === w));
    if (d) d.forEach((_, j) => (tu[i + j] = ","));
  }
  return tu.join(" ");
}

function timNuoc(cauGoc: string): string | undefined {
  const cau = boDiaDanhVN(cauGoc);
  const tu = chuanHoa(cau).replace(KHONG_PHAI_NUOC, " ").split(" ").filter(Boolean);
  // 1) Ngay sau "đi / sang / qua / tới…": "đi Mỹ", "sang uc", "qua Canada".
  for (let i = 0; i < tu.length - 1; i++) {
    if (!GIOI_TU.has(tu[i])) continue;
    const c = CUM_NUOC.find((x) => x.tu.every((w, j) => tu[i + 1 + j] === w));
    if (c) return c.id;
  }
  // 2) Tên có dấu ở bất kỳ đâu; 3) tên không dấu đủ dài ở bất kỳ đâu.
  const coDau = cau.normalize("NFC").toLowerCase().replace(/m[ỹỳì] (phẩm|tôm|gói|cay|ý)/gu, " ");
  return (
    TEN_CO_DAU.find((x) => x.re.test(coDau))?.id ??
    CUM_NUOC_DAI.find((c) => coCum(tu, c.tu))?.id ??
    (laDiaDanhMy(cau) ? "usa" : undefined)
  );
}

// ─── Cân nặng, kích thước, loại hàng, số điện thoại, tên ──────────────────────

function timCan(cau: string): number | undefined {
  const s = boDau(cau);
  const doc = (m: RegExpMatchArray | null, chia: number) => {
    const n = m ? Number(m[1].replace(",", ".")) / chia : NaN;
    return n > 0 && n <= 10000 ? n : undefined;
  };
  return (
    doc(s.match(/(\d+(?:[.,]\d+)?)\s*(?:kg|kgs|ky|ki|kilo(?:gram)?s?|can)(?![a-z])/), 1) ??
    doc(s.match(/(\d+(?:[.,]\d+)?)\s*lang(?![a-z])/), 10) ??
    doc(s.match(/(\d+(?:[.,]\d+)?)\s*(?:g|gr|gram|gam)(?![a-z])/), 1000)
  );
}

function timKichThuoc(cau: string): { l: number; w: number; h: number } | undefined {
  const m = boDau(cau).match(/(\d+(?:[.,]\d+)?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)\s*[x×*]\s*(\d+(?:[.,]\d+)?)/);
  if (!m) return undefined;
  const [l, w, h] = [m[1], m[2], m[3]].map((x) => Number(x.replace(",", ".")));
  return [l, w, h].every((n) => n > 0 && n <= 500) ? { l, w, h } : undefined;
}

const CUM_LOAI = [...BIET_DANH_LOAI.entries()]
  .filter(([id]) => id !== "general")
  .flatMap(([id, ds]) => [...ds].map((x) => ({ id, tu: x.split(" ") })))
  .sort((a, b) => b.tu.length - a.tu.length);

const timLoai = (cau: string) => CUM_LOAI.find((c) => coCum(chuanHoa(cau).split(" "), c.tu))?.id;

/** Người nhận ở California (giá riêng, rẻ hơn) hay bang khác — Min luôn hỏi/báo theo hai mức này. */
const DIA_DANH_CALI =
  /\b(california|cali|los angeles|san jose|san diego|san francisco|sacramento|orange county|garden grove|westminster|santa ana|anaheim|irvine|fountain valley|huntington beach|long beach|oakland|fresno|riverside|san bernardino|milpitas|fremont|sunnyvale)\b/;
// Chủ chốt 21/11: "texas nhận nhé. nhận bình thường" — mọi bang ngoài California nhận bình thường.
const DIA_DANH_BANG_KHAC =
  /\b(texas|houston|dallas|austin|san antonio|fort worth|garland|arlington|florida|orlando|miami|tampa|jacksonville|new york|brooklyn|new jersey|boston|massachusetts|chicago|illinois|seattle|washington|oregon|portland|atlanta|georgia|virginia|maryland|philadelphia|pennsylvania|denver|colorado|arizona|phoenix|las vegas|nevada|oklahoma|louisiana|new orleans|minnesota|michigan|ohio|north carolina|south carolina|tennessee|kansas|missouri|utah|hawaii|alaska|alabama|kentucky|indiana|wisconsin|iowa|arkansas|connecticut)\b/;

function timVungMy(cau: string): "california" | "other_states" | undefined {
  const s = chuanHoa(cau);
  if (/\b(ngoai cali|ngoai california|bang khac|cac bang khac|khong phai cali)\b/.test(s)) return "other_states";
  if (DIA_DANH_CALI.test(s)) return "california";
  if (DIA_DANH_BANG_KHAC.test(s)) return "other_states";
  return undefined;
}

/** Khách chỉ nói "gửi đi Houston" / "San Jose" mà không có chữ Mỹ → vẫn là Mỹ. */
const laDiaDanhMy = (cau: string) => DIA_DANH_CALI.test(chuanHoa(cau)) || DIA_DANH_BANG_KHAC.test(chuanHoa(cau));

const TEN_LOAI: Record<string, string> = {
  medicine_supplements: "Thuốc / TPCN",
  cosmetics: "Mỹ phẩm",
  birds_nest_cordyceps: "Yến, đông trùng",
  books: "Sách",
};

function timSdt(cau: string): string | undefined {
  for (const m of cau.matchAll(/\+?\d[\d\s.()-]{7,17}\d/g)) {
    const so = m[0].trim();
    const d = so.replace(/\D/g, "");
    if (d.length >= 9 && d.length <= 15 && /^(\+|0|84)/.test(so)) return so;
  }
  return undefined;
}

const DUNG_TEN = new Set(["số", "so", "sdt", "sđt", "đt", "dt", "zalo", "điện", "phone", "nhé", "nha", "ạ", "và", "ở", "gọi", "đi", "muốn", "cần"]);

function timTen(cau: string): string | undefined {
  const m = cau
    .normalize("NFC")
    .match(/(?<!\p{L})(?:tên(?:\s+(?:em|tôi|mình|anh|chị))?(?:\s+là)?|tôi là|mình là|em là|tui là)\s*:?\s*(\p{L}+(?:\s+\p{L}+){0,3})/iu);
  if (!m) return undefined;
  const ten: string[] = [];
  for (const w of m[1].split(/\s+/)) {
    if (DUNG_TEN.has(w.toLowerCase())) break;
    ten.push(w.charAt(0).toUpperCase() + w.slice(1));
  }
  return ten.length ? ten.slice(0, 3).join(" ") : undefined;
}

/** "Gửi yến sào đi Úc được không?" → "yen sao": bỏ chữ thừa và cụm "đi + tên nước". */
const BO_QUA_HANG = new Set([
  "gui", "di", "hang", "duoc", "dc", "khong", "ko", "k", "co", "cho", "sang", "qua", "toi", "minh", "em", "anh",
  "chi", "a", "ah", "ha", "nhe", "nha", "vay", "the", "nao", "oi", "voi", "hoi", "xin", "muon", "can", "ship",
  "send", "to", "ve", "den", "o", "la", "thi", "ma", "nay", "giup", "ben", "shop", "cong", "ty", "bao", "nhieu",
  "kg", "ky", "ki", "nuoc", "ban", "bi", "phep", "nhan",
]);

function cumHang(cau: string): string {
  // Bỏ các cụm hỏi chuyện khác ("mấy ngày tới", "đóng gói", "thuế"…) để chỉ còn tên món hàng.
  const s = CHU_DE.reduce((acc, [, re]) => acc.replace(new RegExp(re.source, "g"), " "), chuanHoa(cau));
  const tu = s
    .replace(/\b(co )?(bi )?cam (khong|ko|k)\b|\b(co )?bi cam\b|\bcam gui\b|\b(mat|loai) hang\b/g, " ")
    .split(" ")
    .filter(Boolean);
  const giu: string[] = [];
  for (let i = 0; i < tu.length; i++) {
    // "đi mỹ" là nước đến, không phải mặt hàng — nhưng "mỹ phẩm" thì giữ.
    const c = GIOI_TU.has(tu[i]) ? CUM_NUOC.find((x) => x.tu.every((w, j) => tu[i + 1 + j] === w)) : undefined;
    if (c) i += c.tu.length;
    else giu.push(tu[i]);
  }
  return giu.filter((w) => !BO_QUA_HANG.has(w) && !/^\d/.test(w)).join(" ");
}

// ─── Ý câu hỏi ────────────────────────────────────────────────────────────────

type YDinh = "cong-ty" | "che-dat" | "mat-hang" | "danh-sach" | "gia" | "cam-on" | "chao";

/**
 * Xét theo thứ tự: "bớt giá được không" là chê đắt chứ không phải hỏi mặt hàng; câu có cả "được không"
 * lẫn "giá" thì kiểm mặt hàng trước rồi báo giá luôn. "bao nhiêu lâu / ngày" là hỏi thời gian, không phải giá.
 */
const Y_CAU: [YDinh, RegExp][] = [
  ["cong-ty", /\b(uy tin|lua dao|tin cay|tin duoc|dia chi|van phong|ma so thue|mst|phap ly|gio lam|mo cua|review|danh gia|bao chi|o dau)\b/],
  ["che-dat", /\b(dat qua|dat the|dat vay|dat ghe|mac qua|mac the|mac vay|cao qua|cao the|bot chut|bot di|bot gia|bot duoc|giam gia|giam chut|giam duoc|re hon|ben kia|cho khac|cong ty khac|gia mem)\b/],
  ["mat-hang", /\b(duoc khong|duoc ko|duoc k|dc khong|dc ko|dc k|gui duoc|bi cam|co cam|cam gui|cho phep|duoc phep|co nhan|nhan gui|nhan khong)\b/],
  ["danh-sach", /\b(nuoc nao|nhung nuoc|tuyen nao|cac nuoc|cac tuyen|duoc dau|di dau|nhung dau|nuoc khac)\b/],
  ["gia", /\b(gia|bao nhieu(?! (lau|ngay|hom|ki|ky|kg|can))|bao tien|cuoc|phi|tinh tien|chi phi|bang gia)\b/],
  ["cam-on", /\b(cam on|thanks|thank you|thank|tks)\b/],
  ["chao", /^(chao|xin chao|hello|hi|alo|hey)\b/],
];

const yDinh = (cau: string) => {
  const s = chuanHoa(cau);
  return Y_CAU.find(([, re]) => re.test(s))?.[0];
};

/**
 * Chủ đề tư vấn — một câu có thể hỏi nhiều chuyện ("hàng cồng kềnh bao lâu tới Mỹ" = cồng kềnh + thời
 * gian), trả lời đủ từng chuyện theo cách Min tư vấn trên Zalo, rồi hỏi tiếp thứ còn thiếu.
 */
type ChuDe = "thoi-gian" | "quy-trinh" | "cong-kenh" | "dong-goi" | "thue" | "theo-doi" | "lay-hang";

const CHU_DE: [ChuDe, RegExp][] = [
  ["thoi-gian", /\b(bao (nhieu )?lau|may ngay|bao nhieu ngay|bao ngay|may hom|bao gio (toi|nhan|den|giao)|khi nao (toi|nhan|den|giao)|mat bao|thoi gian|lau khong|lau ko|lau k)\b/],
  ["quy-trinh", /\b(quy trinh|cac buoc|thu tuc|gui nhu the nao|gui the nao|gui ra sao|lam sao de gui|gui sao)\b/],
  ["cong-kenh", /\b(cong kenh|kich thuoc|quy doi|the tich|dai rong cao|nhe ma to|to ma nhe|thung to|hang to)\b/],
  ["dong-goi", /\b(dong goi|dong thung|chong soc|de vo|thung carton|thung xop|quan mang|quan bang keo)\b/],
  ["thue", /\b(thue|hai quan|bao thue)\b/],
  ["theo-doi", /\b(theo doi|tracking|ma van don|tra cuu|kiem tra don|toi dau roi|hang toi dau|don toi dau)\b/],
  ["lay-hang", /\b(lay hang|toi lay|ghe lay|qua lay|lay tan|tan nha|tan noi|mang ra|mang toi|mang qua)\b/],
];

const timChuDe = (cau: string) => {
  const s = chuanHoa(cau);
  return CHU_DE.filter(([, re]) => re.test(s)).map(([c]) => c);
};

/** Cách Min giải thích trên Zalo (viết đủ chữ thay cho "e", "c", "ko"). */
/**
 * Mỗi chủ đề MỘT câu ngắn, đúng câu khách hỏi — như Min trả lời "8-12 ngày làm việc c nhen" chứ không
 * giảng giải. Câu nào đã kèm câu hỏi lại (hoi) thì khỏi hỏi thêm.
 */
const DOAN: Record<Exclude<ChuDe, "thoi-gian" | "thue">, { cau: string; hoi?: boolean }> = {
  "cong-kenh": {
    cau: `Hàng cồng kềnh thì tính cước theo kích thước nếu lớn hơn cân thật nhen (dài × rộng × cao ÷ ${VOLUMETRIC_DIVISOR}). Mình gửi em kích thước thùng với cân nặng, em tính cho ạ.`,
    hoi: true,
  },
  // Rút gọn từ mẫu "Quy trình đi hàng Mỹ" + "Quy trình đóng gói" Min gửi cho 52 khách.
  "quy-trinh": {
    cau: "Bên em lấy hàng tận nhà, đóng gói chống sốc, làm thủ tục rồi bay, thông quan bên kia và giao tận nơi nhen. Hàng đi có mã vận đơn để mình theo dõi ạ.",
  },
  "dong-goi": { cau: "Bên em đóng gói miễn phí, quấn chống sốc; hàng dễ vỡ thì bỏ thùng xốp rồi mới vô carton nhen." },
  "theo-doi": { cau: `Hàng đi có mã vận đơn, mình tra ở ${site.url.replace(/^https?:\/\//, "")}/tra-cuu hoặc nhắn em theo dõi cho nhen.` },
  // Không dùng trực tiếp — xem cauLayHang (trả lời theo nơi khách ở).
  "lay-hang": { cau: "Bên em lấy hàng tận nhà ở TP.HCM, Hà Nội, Đà Nẵng, Huế, Nha Trang, Cần Thơ nhen. Mình ở đâu ạ?", hoi: true },
};

// ─── Lấy hàng: chủ chốt 22/11/2026 — tận nhà ở 6 nơi; nơi khác gửi về kho TP.HCM ──────────
const CAU_XIN_DIA_CHI = "Dạ em lấy hàng tận nhà được ạ, mình cho em xin địa chỉ với số điện thoại nha.";

/**
 * Chủ dặn 23/11: "dạ em lấy hàng tận nhà được, chị cho e xin địa chỉ + sdt ạ" rồi để nhân viên vào chat tiếp.
 * Ở đâu cũng trả lời vậy — không giảng 6 nơi hay chuyển phát nội địa (nhân viên tự sắp xếp).
 */
function cauLayHang(): { cau: string; hoi: boolean } {
  return { cau: CAU_XIN_DIA_CHI, hoi: true };
}


/** Câu hỏi "đồng ý để nhân viên gọi lại không" — lượt sau nhận ra nhờ cụm này. */
const DAU_HIEU_DONG_Y = "đồng ý để nhân viên";
const DONG_Y = /^(dong y|ok|oke|okay|okie|co|u|uh|um|uhm|duoc|dc|yes|dung|vang|da|chac chan|goi di|goi lai|lien he)\b/;
const TU_CHOI = /^(khong|ko|k|thoi|no|chua|de sau|khoi)\b|\b(khong|ko) dong y\b/;


// ─── Câu trả lời ──────────────────────────────────────────────────────────────

/** Chữ chảy dần như Claude thật, vài chữ một lần. */
async function* noi(text: string, signal?: AbortSignal): AsyncGenerator<SuKien> {
  const manh = text.match(/\s*\S+/g) ?? [];
  for (let i = 0; i < manh.length; i += 3) {
    if (signal?.aborted) return;
    yield { t: "text", v: manh.slice(i, i + 3).join("") };
    await ngu(30);
  }
}

// Mỗi đoạn cách nhau một dòng trống = một tin nhắn riêng trong khung chat, như Min nhắn từng tin ngắn.

/** Báo giá như Min: "áo quần 3kg cước trọn gói 1.990.000 ạ" rồi "mình ở quận mấy". Hai tin, không hơn. */
function cauBaoGia(g: BaoGia, hotline: string, daCoSo = false): string {
  if (g.status !== "ok" || !g.price || !g.weight || !g.transit || typeof g.transit === "string") {
    const w = g.weight;
    // Thùng quy đổi ra trên 20kg: nói rõ tính như bao nhiêu kí, gợi ý đóng gọn như Min.
    if (w && w.volumetric_kg !== undefined && w.chargeable_kg > w.actual_kg && w.chargeable_kg > 20) {
      return [
        `Dạ thùng này theo kích thước quy đổi ra ${soVN(w.chargeable_kg)}kg nên tính cước như ${soVN(w.chargeable_kg)}kg, hàng trên 20kg bên em báo giá riêng nhen.`,
        `Mình đóng gọn lại được thì đỡ cước lắm, hoặc để lại số, bên em báo giá liền ạ.`,
      ].join("\n\n");
    }
    return `Dạ đi ${g.destination.name} bên em báo giá riêng nhen, mình để lại số hoặc gọi/Zalo ${hotline}, bên em báo liền ạ.`;
  }
  const w = g.weight;
  const loai = g.cargo_type.id === "general" ? "" : ` (${thuongDau(g.cargo_type.name)})`;
  const tinhCuoc =
    w.volumetric_kg !== undefined && w.chargeable_kg > w.actual_kg
      ? ` (thùng đo ra ${soVN(w.volumetric_kg)}kg nên tính ${soVN(w.chargeable_kg)}kg)`
      : w.chargeable_kg !== w.actual_kg
        ? ` (tính cước ${soVN(w.chargeable_kg)}kg)`
        : "";
  // Đi Mỹ chưa biết bang: báo hai giá trong một câu như Min ("nếu ở Cali …, còn ngoài Cali thì …").
  const gia = g.price_california
    ? `: nếu người nhận ở California cước trọn gói **${g.price_california.total}**, các bang khác **${g.price.total}**`
    : ` cước trọn gói **${g.price.total}**`;
  return [
    `Dạ ${soVN(w.actual_kg)}kg${loai} đi ${g.destination.name}${tinhCuoc}${gia}` +
      `${g.price.duties_included ? ", bao thuế giao tận nơi" : ""}, đi ${g.transit.this_price} nhen.`,
    // Hàng nhiều Min luôn báo giá theo kí riêng — để nhân viên báo, AI không tự đưa giá khác bảng.
    // Khách đã để số trong cuộc chat thì khỏi xin lại — nhân viên đang vào.
    w.chargeable_kg > 21
      ? daCoSo
        ? "Hàng nhiều bên em có giá theo kí riêng nhen, nhân viên báo giá tốt cho mình liền ạ."
        : "Hàng nhiều bên em có giá theo kí riêng nhen, mình để lại số để nhân viên báo giá tốt cho mình ạ."
      : daCoSo
        ? ""
        : "Bên em lấy hàng tận nhà được ạ, mình cho em xin địa chỉ với số điện thoại nha.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** nhan = mặt hàng nhận gửi (có thể kèm điều kiện) → báo giá tiếp được. */
function cauMatHang(k: KiemHang, hotline: string): { text: string; nhan: boolean } {
  if (k.status === "ask_staff" && k.message) return { text: `Dạ ${thuongDau(k.message)}`, nhan: false };
  const den = k.destination.name;
  // Mặt hàng có tên BẮT ĐẦU bằng chữ khách hỏi lên đầu: "pin" → "Pin rời…" trước "Điện thoại… có pin".
  const chuDau = chuanHoa(k.query ?? "").split(" ")[0];
  const batDau = (h: MucHang) => Number(Boolean(chuDau) && chuanHoa(h.item).startsWith(chuDau));
  const [dau, ...khac] = [...(k.matches ?? [])].sort((a, b) => batDau(b) - batDau(a));
  if (dau) {
    const ten = thuongDau(dau.item);
    const ghiChu = dau.note ? ` ${dau.note}` : "";
    const nhan = dau.status === "accepted" || dau.status === "accepted_with_conditions";
    // Không nhận mà có món gần giống vẫn gửi được ("pin rời" không, "laptop có pin" được) → nói luôn một câu.
    const thay = !nhan && dau.status === "not_accepted" ? khac.find((h) => h.status !== "not_accepted") : undefined;
    const cau =
      dau.status === "accepted"
        ? `Dạ được ạ, ${ten} đi ${den} bên em nhận gửi nhen.${ghiChu}`
        : dau.status === "accepted_with_conditions"
          ? `Dạ được ạ, ${ten} đi ${den} có điều kiện nhen.${ghiChu}`
          : dau.status === "not_accepted"
            ? `Dạ ${ten} đi ${den} bên em không nhận được ạ.${thay ? ` Còn ${thuongDau(thay.item)} thì vẫn gửi được nhen.` : ""}`
            : `Dạ món này phải xem hàng mới trả lời chắc được, mình chụp hình gửi em xem nha.`;
    return { text: cau, nhan };
  }
  return { text: `Dạ món này mình chụp hình gửi em xem giúp nha, em kiểm tra rồi báo liền. Gấp thì gọi/Zalo ${hotline} ạ.`, nhan: false };
}

/** "đi nhanh 3–5 ngày làm việc · đi tiết kiệm 8–12 ngày làm việc. Vùng sâu…" → "đi Mỹ 8–12 ngày ạ, cần gấp 3–5 ngày". */
function cauThoiGian(d: DanhSach["destinations"][number]): string {
  const phan = d.transit.split(/\.\s+/)[0].split(" · ");
  const nhanh = phan.find((p) => p.startsWith("đi nhanh"))?.replace(/^đi nhanh\s*/, "");
  const tietKiem = phan.find((p) => p.startsWith("đi tiết kiệm"))?.replace(/^đi tiết kiệm\s*/, "");
  if (nhanh && tietKiem) return `Dạ đi ${d.name} ${tietKiem} ạ, cần gấp có đi nhanh ${nhanh} nhen.`;
  return `Dạ đi ${d.name}: ${phan.join(", ")} ạ.`;
}

// ─── Một lượt trả lời ─────────────────────────────────────────────────────────

export async function* troLyThu(lichSu: Tin[], ctx: NguCanh, signal?: AbortSignal): AsyncGenerator<SuKien> {
  const chu = (m?: Tin) => (typeof m?.content === "string" ? m.content : "");
  const cauKhach = lichSu.filter((m) => m.role === "user").map((m) => chu(m));
  const cau = cauKhach.at(-1) ?? "";
  const cauTruoc = cauKhach.slice(0, -1).reverse(); // mới → cũ
  const traLoiTruoc = chu(lichSu.findLast((m) => m.role === "assistant"));

  /** Lấy ở câu mới nhất, chưa có thì lấy ở các câu trước (khách nói "đi Úc" rồi mới nói "5kg"). */
  const nho = <T>(tim: (c: string) => T | undefined): T | undefined => {
    for (const c of [cau, ...cauTruoc]) {
      const v = tim(c);
      if (v !== undefined) return v;
    }
    return undefined;
  };
  /** Cân nặng, loại hàng, kích thước chỉ nhớ 2 câu gần nhất — khách hỏi chuyện khác thì đừng lôi lại số cũ. */
  const nhoGan = <T>(tim: (c: string) => T | undefined): T | undefined => {
    for (const c of [cau, ...cauTruoc.slice(0, 2)]) {
      const v = tim(c);
      if (v !== undefined) return v;
    }
    return undefined;
  };
  const nuoc = nho(timNuoc);
  const kg = nhoGan(timCan);
  const loai = nhoGan(timLoai);
  const tenNuoc = TUYEN.find((t) => t.id === nuoc)?.ten;
  const hotline =
    nuoc === "australia" ? `${site.phone2Display} (${site.contactName2})` : `${site.phoneDisplay} (${site.contactName})`;
  const loi = `Dạ em đang trục trặc khi tra cứu, anh/chị gọi/Zalo ${hotline} giúp em nhé.`;
  const daGoi: string[] = [];

  /** Gọi công cụ thật như Claude: báo "đang tra…" cho khung chat, trả về kết quả hoặc lỗi. */
  async function* congCu<T>(ten: string, args: Record<string, unknown>): AsyncGenerator<SuKien, T | Error> {
    daGoi.push(ten);
    yield { t: "tool", v: ten };
    await ngu(400); // để thấy dòng "Đang tính giá…" như khi Claude gọi công cụ
    const cc = CONG_CU.find((c) => c.name === ten);
    if (!cc) return new Error(`Không có công cụ ${ten}`);
    try {
      return (await chayCongCu(cc, args, ctx)) as unknown as T;
    } catch (e) {
      if (!(e instanceof ToolInputError)) console.error("[tro-ly] bản thử: lỗi công cụ", ten, e);
      return e instanceof Error ? e : new Error(String(e));
    }
  }

  async function* baoGia(): AsyncGenerator<SuKien> {
    const dims = nhoGan(timKichThuoc);
    const vung = nuoc === "usa" ? nho(timVungMy) : undefined; // nhớ cả cuộc chat: khách nói "người nhận ở Cali" từ trước
    const g = yield* congCu<BaoGia>("get_shipping_quote", {
      destination: nuoc,
      weight_kg: kg,
      cargo_type: loai,
      ...(vung ? { us_region: vung } : {}),
      ...(dims ? { length_cm: dims.l, width_cm: dims.w, height_cm: dims.h } : {}),
    });
    yield* noi(g instanceof Error ? loi : cauBaoGia(g, hotline, nho(timSdt) !== undefined), signal);
  }

  async function* deLaiSo(sdt: string, diaChi?: string): AsyncGenerator<SuKien> {
    const r = yield* congCu<{ status: string; staff_available_now?: boolean }>("request_callback", {
      name: nho(timTen),
      phone: sdt,
      pickup_address: diaChi,
      destination: nuoc,
      weight_kg: kg,
      item: loai ? TEN_LOAI[loai] : undefined,
      message: ["Bản thử không AI trên máy.", tenNuoc && `Đi ${tenNuoc}.`, kg !== undefined && `Khoảng ${soVN(kg)} kg.`]
        .filter(Boolean)
        .join(" "),
      user_consent: true,
    });
    if (r instanceof Error) {
      const quaNhieu = /too many/i.test(r.message);
      yield* noi(quaNhieu ? `Dạ số này hôm nay em gửi cho nhân viên rồi nhen. Cần gấp mình gọi/Zalo ${hotline} luôn ạ.` : loi, signal);
      return;
    }
    yield { t: "lead" };
    yield* noi(
      r.staff_available_now === false
        ? `Dạ em ghi lại rồi nhen. Giờ đang ngoài giờ làm (${site.hours}), nhân viên sẽ liên hệ mình khi vào giờ làm ạ.`
        : "Dạ em báo nhân viên vào hỗ trợ mình liền nha.",
      signal,
    );
  }

  /** Trả lời đủ các chủ đề khách hỏi trong một câu, rồi báo giá luôn (nếu đủ nước + cân) hoặc hỏi tiếp. */
  async function* tuVan(chuDe: ChuDe[], daBietHang = false): AsyncGenerator<SuKien> {
    const co = (c: ChuDe) => chuDe.includes(c);
    let ds: DanhSach | Error | undefined;
    if (co("thoi-gian") || co("thue")) ds = yield* congCu<DanhSach>("list_destinations", {});
    const dsOk = ds && !(ds instanceof Error) ? ds : undefined;
    const d = nuoc ? dsOk?.destinations.find((x) => x.id === nuoc) : undefined;
    const doan: string[] = [];
    let daHoi = false;
    const coGia = Boolean(nuoc && timCan(cau) !== undefined); // đủ nước + cân → báo giá luôn (đã kèm thời gian)

    if (co("thoi-gian") && !coGia) {
      if (d) doan.push(cauThoiGian(d));
      else if (dsOk) {
        const my = dsOk.destinations.find((x) => x.id === "usa");
        doan.push(`Dạ mình gửi đi nước nào ạ? Như đi Mỹ thì ${my ? cauThoiGian(my).replace(/^Dạ đi Mỹ:? /, "") : "8–12 ngày làm việc ạ."}`);
        daHoi = true;
      } else doan.push(loi);
    }
    for (const c of ["quy-trinh", "cong-kenh", "dong-goi", "theo-doi", "lay-hang"] as const) {
      if (!co(c)) continue;
      if (c === "lay-hang") {
        // Trả lời đúng nơi khách ở (nhớ cả các câu trước: "em ở Cần Thơ" rồi mới hỏi lấy hàng).
        const lh = cauLayHang();
        doan.push(lh.cau);
        daHoi ||= lh.hoi;
        continue;
      }
      doan.push(DOAN[c].cau);
      daHoi ||= Boolean(DOAN[c].hoi);
    }
    if (co("thue")) {
      if (d?.duties_included) doan.push(`Đi ${d.name} giá trọn gói bao thuế rồi nhen, riêng mỹ phẩm, thuốc có phụ thu hải quan em báo trước ạ.`);
      else {
        doan.push("Thuế tuỳ tuyến với mặt hàng nhen, mình gửi đi đâu, hàng gì em báo rõ ạ.");
        daHoi = true;
      }
    }
    if (doan[0] && !doan[0].startsWith("Dạ")) doan[0] = `Dạ ${thuongDau(doan[0])}`;
    if (doan.length) yield* noi(doan.join("\n\n"), signal);

    if (coGia) return yield* baoGia();
    if (daHoi) return;
    // Hỏi lại đúng MỘT câu, thứ còn thiếu để báo giá — như Min.
    const hoiTiep = !nuoc
      ? kg === undefined
        ? "Mình gửi đi nước nào, khoảng mấy kí ạ?"
        : "Mình gửi đi nước nào ạ?"
      : loai || daBietHang
        ? "Mình gửi khoảng mấy kí, em báo giá luôn nhen."
        : "Mình gửi hàng gì, khoảng mấy kí, em báo giá luôn nhen.";
    yield* noi(`\n\n${hoiTiep}`, signal);
  }

  const hoiNuoc = kg === undefined ? "Dạ mình gửi đi nước nào, khoảng mấy kí ạ?" : `Dạ ${soVN(kg)}kg mình gửi đi nước nào ạ?`;

  try {
    // 1) Lượt trước vừa hỏi "đồng ý để nhân viên gọi lại không" → đây là câu trả lời.
    if (traLoiTruoc.includes(DAU_HIEU_DONG_Y)) {
      const s = chuanHoa(cau);
      if (TU_CHOI.test(s)) {
        yield* noi("Dạ vâng, em chưa gửi số cho nhân viên nhen. Mình cần hỏi gì thêm cứ nhắn em ạ.", signal);
        return;
      }
      const sdt = nho(timSdt);
      if (sdt && ((s.split(" ").length <= 6 && DONG_Y.test(s)) || /\bdong y\b/.test(s))) {
        yield* deLaiSo(sdt);
        return;
      }
    }

    // 2) Khách đưa số (thường kèm địa chỉ lấy hàng) → báo nhân viên luôn. Chủ 23/11: khách đưa số để được
    //    lấy hàng là đã đồng ý, không hỏi lại "đồng ý để nhân viên gọi không".
    const sdtMoi = timSdt(cau);
    if (sdtMoi) {
      const diaChi = cau
        .replace(sdtMoi, " ")
        .replace(/(?<!\p{L})(sđt|sdt|số|so|điện thoại|zalo|địa chỉ|dia chi|đc|dc)(?!\p{L})\s*:?/giu, " ")
        // Giữ dấu phẩy, chấm trong địa chỉ ("123 Lý Thường Kiệt, P.5"), chỉ gọn chỗ thừa sau khi bỏ số.
        .replace(/\s+/g, " ")
        .replace(/\s*([,;])(\s*[,;:])+/g, "$1")
        .replace(/\s+([,.;])/g, "$1")
        .replace(/^[\s,.;:-]+|[\s,.;:-]+$/g, "");
      yield* deLaiSo(sdtMoi, diaChi.split(/\s+/).length >= 3 ? diaChi.slice(0, 300) : undefined);
      return;
    }

    // 2b) Đồ đông lạnh / thịt đi Mỹ — chủ chốt 21/11: "đồ đông lạnh nhận nhé. 400k/kg chưa bao gồm thuế.
    // Nhận được hải sản, tuyệt đối ko nhận thịt". Giá này không nằm trong bảng trọn gói nên không gọi báo giá.
    {
      const s = chuanHoa(cau);
      const coThitKho = /\b(thit kho|kho bo|kho ga|kho heo|lap xuong|cha bong|cha lua|xuc xich|thit hop|jambon|pate)\b/.test(s);
      const coThit = /\bthit\b/.test(s) && !coThitKho;
      const coDongLanh = /\b(dong lanh|dong da|ap da)\b/.test(s);
      // Chủ chốt 22/11: đồ làm từ thịt đã chế biến "nhận, và tư vấn rủi ro. loại bỏ phương án nói là ko nhận".
      if ((nuoc === "usa" || !nuoc) && coThitKho && !coDongLanh) {
        const ten = cau.match(/(thịt khô|khô bò|khô gà|khô heo|lạp xưởng|chà bông|chả lụa|xúc xích|thịt hộp|jambon|pate)/i)?.[1] ?? "đồ khô làm từ thịt";
        return yield* noi(
          [
            `Dạ được ạ, ${ten.toLowerCase()} đi Mỹ bên em nhận nhen.`,
            "Nói thật với mình đây là hàng rủi ro, hải quan Mỹ có thể giữ hoặc huỷ; bên em đóng kiện riêng, lỡ bị giữ thì chỉ mất kiện đó ạ.",
            ...(timCan(cau) === undefined ? ["Mình gửi khoảng mấy kí, em báo giá luôn nhen."] : []),
          ].join("\n\n"),
          signal,
        );
      }
      if ((nuoc === "usa" || !nuoc) && (coThit || coDongLanh)) {
        if (coThit) {
          return yield* noi(
            "Dạ thịt tươi, thịt đông lạnh bên em tuyệt đối không nhận ạ.\n\nHải sản đông lạnh thì có nhận nhen, đi 3–5 ngày.",
            signal,
          );
        }
        const kgNay = timCan(cau);
        return yield* noi(
          [
            `Dạ hải sản đông lạnh đi Mỹ bên em có nhận nhen, đi 3–5 ngày, giá 400.000đ/kg chưa gồm thuế` +
              (kgNay !== undefined ? `, ${soVN(kgNay)}kg khoảng ${soVN(Math.ceil(kgNay / 0.5) * 0.5 * 400000)}đ chưa gồm thuế ạ.` : " ạ."),
            "Thuế tính riêng, nhân viên báo khi kiểm hàng. Thịt tươi, thịt đông lạnh thì bên em không nhận nha.",
          ].join("\n\n"),
          signal,
        );
      }
    }

    // 3) Ý câu hỏi + chủ đề tư vấn. Câu mới chỉ có "Úc" / "5kg" thì nối tiếp ý của câu ngay trước.
    let y = yDinh(cau);
    let cauY = cau;
    let chuDe = timChuDe(cau);
    if (!y && !chuDe.length) {
      const yTruoc = cauTruoc[0] ? yDinh(cauTruoc[0]) : undefined;
      const cdTruoc = cauTruoc[0] ? timChuDe(cauTruoc[0]) : [];
      if (timCan(cau) !== undefined) y = "gia";
      else if (yTruoc === "mat-hang" || yTruoc === "gia") [y, cauY] = [yTruoc, cauTruoc[0]];
      else if (cdTruoc.includes("thoi-gian") && timNuoc(cau)) chuDe = ["thoi-gian"]; // "đi Mỹ mấy ngày?" → "còn Úc?"
      else if (timNuoc(cau) || timLoai(cau) || timKichThuoc(cau)) y = "gia";
    }
    // Hỏi tư vấn (thời gian, cồng kềnh, đóng gói…) mà không kèm ý khác → trả lời theo chủ đề.
    // "lấy hàng tận nhà được không" có chữ "được không" nhưng không nêu món nào → vẫn là hỏi chủ đề.
    // "chị ở quận 7, lấy hàng tận nhà được không em" — hỏi lấy hàng thì trả lời lấy hàng ("quận" không phải món hàng).
    if (
      chuDe.length &&
      (!y || y === "gia" || (y === "mat-hang" && (chuDe.includes("lay-hang") || !cumHang(cau))))
    )
      return yield* tuVan(chuDe);

    switch (y) {
      case "cong-ty": {
        const c = yield* congCu<CongTy>("get_company_info", {});
        if (c instanceof Error) return yield* noi(loi, signal);
        // Hỏi giờ/địa chỉ thì trả đúng cái đó; hỏi uy tín thì đưa thứ kiểm chứng được (MST, địa chỉ, đánh giá).
        const s = chuanHoa(cau);
        const vp = c.offices.map((o) => o.address).join("; ");
        if (/\b(gio lam|mo cua)\b/.test(s)) return yield* noi(`Dạ bên em làm ${c.opening_hours} nhen.`, signal);
        if (/\b(dia chi|van phong|o dau)\b/.test(s)) return yield* noi(`Dạ văn phòng bên em ở ${vp} ạ.`, signal);
        return yield* noi(
          [
            `Dạ ${site.name} là ${c.legal_name}, mã số thuế ${c.tax_id}, ${thuongDau(c.experience)} ạ. Văn phòng ở ${vp}.`,
            `Đánh giá của khách mình xem trên Google Maps nhen: ${c.customer_reviews.google_maps}`,
          ].join("\n\n"),
          signal,
        );
      }

      case "mat-hang": {
        if (!nuoc) return yield* noi("Dạ mình gửi đi nước nào ạ? Mỗi nước nhận hàng khác nhau, em kiểm tra liền cho nhen.", signal);
        const hang = cumHang(cauY);
        if (!hang) return yield* noi(`Dạ mình muốn gửi món gì đi ${tenNuoc} ạ?`, signal);
        const k = yield* congCu<KiemHang>("check_item", { destination: nuoc, item: hang });
        if (k instanceof Error) return yield* noi(loi, signal);
        const { text, nhan } = cauMatHang(k, hotline);
        yield* noi(text, signal);
        if (!nhan) return;
        if (chuDe.length) return yield* tuVan(chuDe, true); // "gửi yến đi Úc được không, mấy ngày tới?"
        if (kg !== undefined) return yield* baoGia();
        return yield* noi("\n\nMình gửi khoảng mấy kí, em báo giá luôn nhen.", signal);
      }

      case "che-dat": {
        // Như Min: nói giá gồm những gì, không tự giảm — mời để lại số cho nhân viên xem hỗ trợ.
        // Khách đưa giá rẻ hơn ("79k/kg", "bên kia rẻ hơn") thì mới giải thích chuyện đi tàu.
        const soSanh = /\b(re hon|ben kia|cho khac|cong ty khac|\d+k)\b/.test(chuanHoa(cau));
        return yield* noi(
          [
            `Dạ giá bên em trọn gói rồi nhen: đóng gói, cước bay, giao tận nơi${nuoc === "usa" ? ", bao thuế luôn" : ""} ạ.` +
              (soSanh ? " Giá rẻ theo kí thường là đi tàu, hàng phải nhiều hoặc chưa gồm thuế đó." : ""),
            "Mình để lại số, bên em xem hỗ trợ thêm cho mình nha.",
          ].join("\n\n"),
          signal,
        );
      }

      case "danh-sach": {
        const ds = yield* congCu<DanhSach>("list_destinations", {});
        if (ds instanceof Error) return yield* noi(loi, signal);
        const ten = (coGia: boolean) => ds.destinations.filter((d) => d.instant_price === coGia).map((d) => d.name).join(", ");
        return yield* noi(
          `Dạ bên em gửi đi ${ten(true)} có giá liền; ${ten(false)} và hơn 200 nước khác thì em báo giá riêng nhen.\n\nMình gửi đi đâu ạ?`,
          signal,
        );
      }

      case "gia": {
        if (!nuoc) return yield* noi(hoiNuoc, signal);
        if (kg === undefined) return yield* noi(`Dạ mình gửi hàng gì đi ${tenNuoc}, khoảng mấy kí ạ?`, signal);
        return yield* baoGia();
      }

      case "cam-on":
        return yield* noi(`Dạ hihi, cần gửi hàng mình cứ nhắn em hoặc gọi/Zalo ${hotline} nha.`, signal);

      case "chao":
        return yield* noi("Dạ em chào anh/chị ạ!\n\nMình cần gửi hàng gì, đi nước nào, khoảng bao nhiêu kí ạ?", signal);

      default:
        return yield* noi(
          `Dạ câu này bản thử chưa hiểu (chưa có AI) ạ. Mình cần gửi hàng gì, đi đâu thì hỏi ngắn kiểu "5kg đi Mỹ bao nhiêu", hoặc gọi/Zalo ${hotline} giúp em nha.`,
          signal,
        );
    }
  } finally {
    // Không ghi câu khách (có thể có số điện thoại) — chỉ ghi công cụ đã gọi.
    console.info(`[tro-ly] bản thử (không AI) — công cụ: ${daGoi.join(", ") || "không"}`);
  }
}
