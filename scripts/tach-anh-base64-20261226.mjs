/**
 * Tách ảnh nhúng thẳng (data:image/...;base64) trong thân bài thành tệp .webp ở /uploads.
 * Bài gui-thuc-pham-kho-dong-lanh-di-han-quoc nặng 6,3 MB vì một ảnh như vậy.
 * Chạy lại nhiều lần không sao. KHÔNG xoá bài, KHÔNG đổi updatedAt. Chỉ sửa cột content.
 *
 * node scripts/tach-anh-base64-20261226.mjs <dev.db> <thư mục uploads>         (chạy thử)
 * node scripts/tach-anh-base64-20261226.mjs <dev.db> <thư mục uploads> --ghi   (ghi thật, sao lưu DB trước)
 */
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import sharp from "sharp";

const [db, uploads, co] = process.argv.slice(2);
if (!db || !uploads) throw new Error("Thiếu đường dẫn DB hoặc thư mục uploads");
const ghi = co === "--ghi";
const con = new Database(db, { readonly: !ghi, fileMustExist: true });
const bai = con.prepare("SELECT id, slug, content FROM Article WHERE content LIKE '%data:image/%;base64,%'").all();

for (const b of bai) {
  let moi = b.content;
  const anh = new Set(b.content.match(/data:image\/[a-z+]+;base64,[A-Za-z0-9+/=]+/g) ?? []);
  for (const uri of anh) {
    const goc = Buffer.from(uri.slice(uri.indexOf(",") + 1), "base64");
    const webp = await sharp(goc).rotate().resize({ width: 1400, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
    const ten = `anh-bai-${createHash("sha256").update(goc).digest("hex").slice(0, 12)}.webp`;
    if (ghi) writeFileSync(path.join(uploads, ten), webp);
    moi = moi.replaceAll(uri, `/uploads/${ten}`);
    console.log(`${b.slug}: ${Math.round(goc.length / 1024)} KB -> ${Math.round(webp.length / 1024)} KB (${ten})`);
  }
  if (ghi && moi !== b.content) con.prepare("UPDATE Article SET content = ? WHERE id = ? AND content = ?").run(moi, b.id, b.content);
}
console.log(`${bai.length} bài. ${ghi ? "Đã ghi." : "Chạy thử, chưa ghi gì."}`);
