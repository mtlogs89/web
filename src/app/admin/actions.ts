"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { pingIndexNow } from "@/lib/indexnow";
import { setSession, clearSession, chiAdmin, nhanVien, duocXem } from "@/lib/auth";
import { HOME_DEFAULTS, type HomeSettingKey } from "@/lib/settings";
import { services } from "@/lib/site";
import { type CustomCard } from "@/lib/service-cards";
import { SERVICE_PAGES } from "@/lib/service-pages";
import { STEP_KG } from "@/lib/pricing";
import {
  parsePriceFile,
  savePriceOverride,
  clearPriceOverride,
  type ParseResult,
} from "@/lib/price-tables";

function slugify(text: string): string {
  const map: Record<string, string> = {
    à: "a", á: "a", ả: "a", ã: "a", ạ: "a", ă: "a", ắ: "a", ằ: "a", ẳ: "a", ẵ: "a", ặ: "a",
    â: "a", ấ: "a", ầ: "a", ẩ: "a", ẫ: "a", ậ: "a", è: "e", é: "e", ẻ: "e", ẽ: "e", ẹ: "e",
    ê: "e", ế: "e", ề: "e", ể: "e", ễ: "e", ệ: "e", ì: "i", í: "i", ỉ: "i", ĩ: "i", ị: "i",
    ò: "o", ó: "o", ỏ: "o", õ: "o", ọ: "o", ô: "o", ố: "o", ồ: "o", ổ: "o", ỗ: "o", ộ: "o",
    ơ: "o", ớ: "o", ờ: "o", ở: "o", ỡ: "o", ợ: "o", ù: "u", ú: "u", ủ: "u", ũ: "u", ụ: "u",
    ư: "u", ứ: "u", ừ: "u", ử: "u", ữ: "u", ự: "u", ỳ: "y", ý: "y", ỷ: "y", ỹ: "y", ỵ: "y", đ: "d",
  };
  return text
    .toLowerCase()
    .replace(/[–—−]/g, "-")
    .split("").map((c) => map[c] ?? c).join("")
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
}

export type FormState = { ok: boolean; message: string } | null;

export async function login(_prev: FormState, formData: FormData): Promise<FormState> {
  const username = String(formData.get("username") || "").trim();
  const password = String(formData.get("password") || "");
  const user = await prisma.adminUser.findUnique({ where: { username } });
  if (!user || !(await bcrypt.compare(password, user.password))) {
    return { ok: false, message: "Sai tài khoản hoặc mật khẩu." };
  }
  await setSession(user.id, user.vaiTro);
  // Sales chỉ vào Chat với khách + Yêu cầu báo giá (chủ dặn 10/12/2026).
  redirect(user.vaiTro === "sales" ? "/admin/chat" : "/admin");
}

export async function logout() {
  await clearSession();
  redirect("/admin/login");
}

/** Mọi thao tác ở đây chỉ admin (chủ) — tài khoản sales bị chuyển về /admin/chat. Riêng cập nhật yêu cầu báo giá thì
 * sales làm được với khách chia cho mình (updateLeadStatus). */
async function ensureAdmin() {
  return (await chiAdmin()).id;
}

export async function addGalleryImage(_prev: FormState, formData: FormData): Promise<FormState> {
  await ensureAdmin();
  const src = String(formData.get("src") || "").trim();
  const caption = String(formData.get("caption") || "").trim();
  if (!src) return { ok: false, message: "Hãy chọn ảnh để thêm." };
  const last = await prisma.galleryImage.findFirst({ orderBy: { sort: "desc" } });
  await prisma.galleryImage.create({
    data: { src, caption, sort: (last?.sort ?? 0) + 1 },
  });
  revalidatePath("/");
  revalidatePath("/thu-vien");
  revalidatePath("/admin/thu-vien");
  return { ok: true, message: "Đã thêm ảnh vào thư viện." };
}

export async function addGalleryImages(_prev: FormState, formData: FormData): Promise<FormState> {
  await ensureAdmin();
  let items: Array<{ src: string; caption?: string }> = [];
  try {
    items = JSON.parse(String(formData.get("items") || "[]"));
  } catch {
    return { ok: false, message: "Dữ liệu ảnh không hợp lệ." };
  }
  const valid = items.filter((it) => it && typeof it.src === "string" && it.src.trim());
  if (valid.length === 0) return { ok: false, message: "Chưa có ảnh nào để thêm." };

  const last = await prisma.galleryImage.findFirst({ orderBy: { sort: "desc" } });
  let sort = (last?.sort ?? 0) + 1;
  await prisma.galleryImage.createMany({
    data: valid.map((it) => ({ src: it.src.trim(), caption: (it.caption || "").trim(), sort: sort++ })),
  });
  revalidatePath("/");
  revalidatePath("/thu-vien");
  revalidatePath("/admin/thu-vien");
  return { ok: true, message: `Đã thêm ${valid.length} ảnh vào thư viện.` };
}

export async function deleteGalleryImage(formData: FormData) {
  await ensureAdmin();
  const id = String(formData.get("id") || "");
  if (id) await prisma.galleryImage.delete({ where: { id } });
  revalidatePath("/");
  revalidatePath("/thu-vien");
  revalidatePath("/admin/thu-vien");
}

export async function moveGalleryImage(formData: FormData) {
  await ensureAdmin();
  const id = String(formData.get("id") || "");
  const dir = String(formData.get("dir") || ""); // "up" | "down"
  if (!id) return;
  const all = await prisma.galleryImage.findMany({ orderBy: [{ sort: "asc" }, { createdAt: "asc" }] });
  const idx = all.findIndex((g) => g.id === id);
  if (idx === -1) return;
  const swapWith = dir === "up" ? idx - 1 : idx + 1;
  if (swapWith < 0 || swapWith >= all.length) return;
  const a = all[idx];
  const b = all[swapWith];
  await prisma.$transaction([
    prisma.galleryImage.update({ where: { id: a.id }, data: { sort: b.sort } }),
    prisma.galleryImage.update({ where: { id: b.id }, data: { sort: a.sort } }),
  ]);
  revalidatePath("/");
  revalidatePath("/thu-vien");
  revalidatePath("/admin/thu-vien");
}

export async function saveHomeSettings(_prev: FormState, formData: FormData): Promise<FormState> {
  await ensureAdmin();
  const keys = Object.keys(HOME_DEFAULTS) as HomeSettingKey[];
  // Bài nổi bật: gộp các checkbox "featured" (tối đa 3) thành CSV.
  const featuredSlugs = formData.getAll("featured").map(String).slice(0, 3).join(",");
  await Promise.all(
    keys.map((key) => {
      const value = key === "home_featured_slugs" ? featuredSlugs : String(formData.get(key) ?? "").trim();
      return prisma.siteSetting.upsert({
        where: { key },
        update: { value },
        create: { key, value },
      });
    })
  );
  revalidatePath("/");
  revalidatePath("/admin/giao-dien");
  return { ok: true, message: "Đã lưu! Mở trang chủ để xem thay đổi." };
}

export async function saveServiceCards(_prev: FormState, formData: FormData): Promise<FormState> {
  await ensureAdmin();
  const slugs = formData.getAll("slug").map(String);
  const overrides: Record<string, { title: string; short: string; order: number; hidden: boolean }> = {};
  slugs.forEach((slug, i) => {
    overrides[slug] = {
      title: String(formData.get(`title_${slug}`) ?? "").trim(),
      short: String(formData.get(`short_${slug}`) ?? "").trim(),
      order: Number(formData.get(`order_${slug}`) ?? i) || i,
      hidden: formData.get(`hidden_${slug}`) === "on",
    };
  });
  await prisma.siteSetting.upsert({
    where: { key: "service_cards" },
    update: { value: JSON.stringify(overrides) },
    create: { key: "service_cards", value: JSON.stringify(overrides) },
  });
  revalidatePath("/");
  revalidatePath("/gui-hang");
  revalidatePath("/admin/dich-vu");
  return { ok: true, message: "Đã lưu! Mở trang chủ để xem thay đổi." };
}

export async function saveCustomCards(_prev: FormState, formData: FormData): Promise<FormState> {
  await ensureAdmin();
  const result: CustomCard[] = [];
  const taken = new Set<string>(services.map((s) => s.slug));

  // Các thẻ đang có (sửa / xoá / ẩn)
  const slugs = formData.getAll("ccard").map(String);
  for (const slug of slugs) {
    if (formData.get(`remove_${slug}`) === "on") continue; // xoá hẳn
    const country = String(formData.get(`${slug}__country`) ?? "").trim();
    if (!country) continue;
    taken.add(slug);
    result.push({
      slug,
      country,
      short: String(formData.get(`${slug}__short`) ?? "").trim(),
      emoji: String(formData.get(`${slug}__emoji`) ?? "").trim(),
      intro: String(formData.get(`${slug}__intro`) ?? "").trim(),
      articleSlug: String(formData.get(`${slug}__article`) ?? "").trim(),
      destKey: String(formData.get(`${slug}__dest`) ?? "khac").trim() || "khac",
      order: Number(formData.get(`${slug}__order`) ?? 100) || 100,
      hidden: formData.get(`hidden_${slug}`) === "on",
    });
  }

  // Thẻ mới (nếu nhập tên nước)
  const newCountry = String(formData.get("new_country") ?? "").trim();
  if (newCountry) {
    const base = slugify(`gui-hang-di-${newCountry}`) || "gui-hang-di-moi";
    let slug = base;
    let n = 2;
    while (taken.has(slug)) slug = `${base}-${n++}`;
    result.push({
      slug,
      country: newCountry,
      short: String(formData.get("new_short") ?? "").trim(),
      emoji: String(formData.get("new_emoji") ?? "").trim(),
      intro: String(formData.get("new_intro") ?? "").trim(),
      articleSlug: String(formData.get("new_article") ?? "").trim(),
      destKey: String(formData.get("new_dest") ?? "khac").trim() || "khac",
      order: Number(formData.get("new_order") ?? 100) || 100,
      hidden: false,
    });
  }

  await prisma.siteSetting.upsert({
    where: { key: "custom_service_cards" },
    update: { value: JSON.stringify(result) },
    create: { key: "custom_service_cards", value: JSON.stringify(result) },
  });
  revalidatePath("/");
  revalidatePath("/gui-hang");
  revalidatePath("/admin/dich-vu");
  for (const c of result) revalidatePath(`/dich-vu/${c.slug}`);
  return { ok: true, message: "Đã lưu thẻ dịch vụ! Mở trang chủ để xem." };
}

/** Chọn bài nhúng + 3 bài liên quan cho 6 trang /dich-vu/... */
export async function saveServicePages(_prev: FormState, formData: FormData): Promise<FormState> {
  await ensureAdmin();

  await Promise.all(
    SERVICE_PAGES.flatMap((p) => {
      const article = String(formData.get(`article_${p.slug}`) ?? "").trim();
      const related = formData
        .getAll(`related_${p.slug}`)
        .map(String)
        .filter(Boolean)
        .slice(0, 3)
        .join(",");
      return [
        { key: `svc_${p.slug}_article`, value: article },
        { key: `svc_${p.slug}_related`, value: related },
      ].map(({ key, value }) =>
        prisma.siteSetting.upsert({ where: { key }, update: { value }, create: { key, value } }),
      );
    }),
  );

  revalidatePath("/admin/trang-dich-vu");
  for (const p of SERVICE_PAGES) revalidatePath(`/dich-vu/${p.slug}`);
  return { ok: true, message: "Đã lưu! Mở lại trang dịch vụ để xem thay đổi." };
}

export type PricePreviewState =
  | { ok: true; destKey: string; fileName: string; result: ParseResult }
  | { ok: false; message: string }
  | null;

/** Bước 1: đọc file, KHÔNG ghi gì — để user xem trước rồi mới quyết. */
export async function previewPriceFile(
  _prev: PricePreviewState,
  formData: FormData,
): Promise<PricePreviewState> {
  await ensureAdmin();
  const destKey = String(formData.get("destKey") ?? "");
  const file = formData.get("file");
  if (!destKey) return { ok: false, message: "Chưa chọn tuyến." };
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "Chưa chọn file." };
  if (file.size > 5 * 1024 * 1024) return { ok: false, message: "File quá lớn (tối đa 5MB)." };

  try {
    const buf = Buffer.from(await file.arrayBuffer());
    const result = await parsePriceFile(buf, file.name);
    if (result.rows.length === 0) {
      return { ok: false, message: result.warnings[0] ?? "Không đọc được dòng giá nào trong file." };
    }
    return { ok: true, destKey, fileName: file.name, result };
  } catch (e) {
    console.error("previewPriceFile failed:", e);
    return { ok: false, message: "Không mở được file. Cần file Excel (.xlsx) hoặc CSV." };
  }
}

/** Bước 2: user bấm xác nhận thì mới ghi vào DB. */
export async function savePriceTable(_prev: FormState, formData: FormData): Promise<FormState> {
  await ensureAdmin();
  const destKey = String(formData.get("destKey") ?? "");
  const fileName = String(formData.get("fileName") ?? "");
  if (!destKey) return { ok: false, message: "Thiếu tuyến." };

  let prices: number[];
  try {
    prices = JSON.parse(String(formData.get("prices") ?? "[]"));
  } catch {
    return { ok: false, message: "Dữ liệu giá không hợp lệ." };
  }
  if (!Array.isArray(prices) || prices.length !== STEP_KG.length) {
    return { ok: false, message: `Bảng giá phải đủ ${STEP_KG.length} mốc cân.` };
  }
  if (prices.some((n) => !Number.isFinite(n) || n <= 0)) {
    return { ok: false, message: "Có mốc chưa có giá — điền đủ rồi lưu lại." };
  }

  const over20Raw = String(formData.get("over20PerKg") ?? "").replace(/[.,\s]/g, "");
  const over20PerKg = over20Raw ? Number(over20Raw) : null;
  if (over20PerKg != null && (!Number.isFinite(over20PerKg) || over20PerKg <= 0)) {
    return { ok: false, message: "Giá trên 20kg không hợp lệ." };
  }

  await savePriceOverride(destKey, {
    prices: prices.map((n) => Math.round(n)),
    over20PerKg,
    fileName,
    updatedAt: new Date().toISOString(),
  });

  revalidatePath("/");
  revalidatePath("/admin/bang-gia");
  for (const p of SERVICE_PAGES) revalidatePath(`/dich-vu/${p.slug}`);
  return { ok: true, message: "Đã áp bảng giá mới. Mở web xem thử nhé." };
}

/** Quay lại bảng giá gốc nằm trong code. */
export async function resetPriceTable(formData: FormData) {
  await ensureAdmin();
  const destKey = String(formData.get("destKey") ?? "");
  if (!destKey) return;
  await clearPriceOverride(destKey);
  revalidatePath("/");
  revalidatePath("/admin/bang-gia");
  for (const p of SERVICE_PAGES) revalidatePath(`/dich-vu/${p.slug}`);
}

export async function saveArticle(_prev: FormState, formData: FormData): Promise<FormState> {
  await ensureAdmin();
  const id = String(formData.get("id") || "");
  const title = String(formData.get("title") || "").trim();
  const content = String(formData.get("content") || "").trim();
  if (!title || !content) return { ok: false, message: "Cần tiêu đề và nội dung." };
  // Robot đăng bài từng lưu 15 bài thân trống "<p></p>" (ô soạn thảo chưa nhận nội dung).
  const plainText = content.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").trim();
  if (formData.get("published") === "on" && plainText.length < 200) {
    return { ok: false, message: "Nội dung bài gần như trống — chưa thể xuất bản. Bỏ tick “Hiển thị công khai” nếu muốn lưu nháp." };
  }

  const slug = slugify(String(formData.get("slug") || "") || title);
  const faqRaw = String(formData.get("faqJson") || "").trim();
  let faqJson: string | null = null;
  if (faqRaw) {
    try {
      JSON.parse(faqRaw);
      faqJson = faqRaw;
    } catch {
      return { ok: false, message: "FAQ phải là JSON hợp lệ, ví dụ: [{\"q\":\"...\",\"a\":\"...\"}]" };
    }
  }

  const data = {
    slug,
    title,
    excerpt: String(formData.get("excerpt") || "") || null,
    content,
    coverImage: String(formData.get("coverImage") || "") || null,
    category: String(formData.get("category") || "Kiến thức"),
    tags: String(formData.get("tags") || ""),
    metaTitle: String(formData.get("metaTitle") || "") || null,
    metaDescription: String(formData.get("metaDescription") || "") || null,
    faqJson,
    phone: String(formData.get("phone") || "").trim() || null,
    published: formData.get("published") === "on",
  };

  if (id) {
    await prisma.article.update({ where: { id }, data });
  } else {
    const exists = await prisma.article.findUnique({ where: { slug } });
    if (exists) return { ok: false, message: "Đường dẫn (slug) đã tồn tại, đổi tiêu đề hoặc slug." };
    await prisma.article.create({ data });
  }
  revalidatePath("/tin-tuc");
  revalidatePath("/admin/bai-viet");
  // Bài có thể đang được nhúng trong một trang dịch vụ — các trang đó dựng tĩnh
  // nên phải làm mới, không thì sửa bài xong trang dịch vụ vẫn hiện bản cũ.
  for (const p of SERVICE_PAGES) revalidatePath(`/dich-vu/${p.slug}`);
  // Chạy ngầm: không bắt người đăng bài chờ Bing trả lời.
  if (data.published) void pingIndexNow([`/tin-tuc/${slug}`, "/tin-tuc", "/llms.txt"]);
  redirect("/admin/bai-viet");
}

export async function deleteArticle(formData: FormData) {
  await ensureAdmin();
  const id = String(formData.get("id") || "");
  if (id) await prisma.article.delete({ where: { id } });
  revalidatePath("/admin/bai-viet");
  revalidatePath("/tin-tuc");
}

export async function updateLeadStatus(formData: FormData) {
  const nd = await nhanVien();
  const id = String(formData.get("id") || "");
  const status = String(formData.get("status") || "Mới");
  if (!id) return;
  // Sales chỉ cập nhật khách chia cho mình; admin cập nhật được hết.
  const lead = await prisma.lead.findUnique({ where: { id }, select: { salesId: true } });
  if (!lead || !duocXem(nd, lead.salesId)) return;
  await prisma.lead.update({ where: { id }, data: { status } });
  revalidatePath("/admin/lead");
}

export async function saveOrder(_prev: FormState, formData: FormData): Promise<FormState> {
  await ensureAdmin();
  const id = String(formData.get("id") || "");
  const trackingCode = String(formData.get("trackingCode") || "").trim().toUpperCase();
  const senderName = String(formData.get("senderName") || "").trim();
  const receiverName = String(formData.get("receiverName") || "").trim();
  const destination = String(formData.get("destination") || "").trim();
  if (!trackingCode || !senderName || !receiverName || !destination) {
    return { ok: false, message: "Cần mã vận đơn, người gửi, người nhận và điểm đến." };
  }
  const data = {
    trackingCode,
    senderName,
    receiverName,
    origin: String(formData.get("origin") || "Việt Nam"),
    destination,
    weight: formData.get("weight") ? Number(formData.get("weight")) : null,
    status: String(formData.get("status") || "Đã tiếp nhận"),
    note: String(formData.get("note") || "") || null,
  };
  if (id) {
    await prisma.order.update({ where: { id }, data });
  } else {
    const exists = await prisma.order.findUnique({ where: { trackingCode } });
    if (exists) return { ok: false, message: "Mã vận đơn đã tồn tại." };
    await prisma.order.create({ data });
  }
  revalidatePath("/admin/don-hang");
  redirect("/admin/don-hang");
}

export async function addOrderEvent(formData: FormData) {
  await ensureAdmin();
  const orderId = String(formData.get("orderId") || "");
  const status = String(formData.get("status") || "").trim();
  if (!orderId || !status) return;
  await prisma.order.update({ where: { id: orderId }, data: { status } });
  await prisma.orderEvent.create({
    data: {
      orderId,
      status,
      location: String(formData.get("location") || "") || null,
      note: String(formData.get("note") || "") || null,
    },
  });
  revalidatePath("/admin/don-hang");
}

export async function deleteOrder(formData: FormData) {
  await ensureAdmin();
  const id = String(formData.get("id") || "");
  if (id) await prisma.order.delete({ where: { id } });
  revalidatePath("/admin/don-hang");
}


// ===== Chuyên mục =====
export async function saveCategory(formData: FormData) {
  await ensureAdmin();
  const name = String(formData.get("name") || "").trim();
  if (!name) return;
  const exists = await prisma.category.findUnique({ where: { name } });
  if (!exists) {
    await prisma.category.create({ data: { name } });
  }
  revalidatePath("/admin/chuyen-muc");
  revalidatePath("/tin-tuc");
}

export async function deleteCategory(formData: FormData) {
  await ensureAdmin();
  const id = String(formData.get("id") || "");
  if (!id) return;
  const cat = await prisma.category.findUnique({ where: { id } });
  if (!cat) return;
  const inUse = await prisma.article.count({ where: { category: cat.name } });
  if (inUse > 0) return; // không xoá chuyên mục đang có bài
  await prisma.category.delete({ where: { id } });
  revalidatePath("/admin/chuyen-muc");
}
