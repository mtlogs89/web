-- Khung chat có nhân viên (web + Zalo OA) và kết nối Zalo OA — 08/12/2026.
-- Chạy MỘT lần trên DB web khi đưa tính năng lên (luật web: đổi bảng bằng SQL trực tiếp, không prisma db push).
-- Backup DB trước khi chạy. Dùng IF NOT EXISTS nên chạy lại không hỏng.
-- Nếu bảng ChatCuoc/ChatTin ĐÃ có từ bản cũ (thiếu cột kenh, zaloId, zaloMsgId) thì chạy phần "Bản cũ" ở cuối thay cho hai CREATE TABLE đầu.

CREATE TABLE IF NOT EXISTS "ChatCuoc" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "khoa" TEXT NOT NULL,
    "trangThai" TEXT NOT NULL DEFAULT 'ai',
    "ten" TEXT,
    "sdt" TEXT,
    "diaChi" TEXT,
    "nhanVien" TEXT,
    "aiTat" BOOLEAN NOT NULL DEFAULT false,
    "ip" TEXT,
    "trang" TEXT,
    "baoLuc" DATETIME,
    "khachMoiLuc" DATETIME,
    "nvXemLuc" DATETIME,
    "kenh" TEXT NOT NULL DEFAULT 'web',
    "zaloId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
CREATE INDEX IF NOT EXISTS "ChatCuoc_updatedAt_idx" ON "ChatCuoc"("updatedAt");
CREATE UNIQUE INDEX IF NOT EXISTS "ChatCuoc_zaloId_key" ON "ChatCuoc"("zaloId");

CREATE TABLE IF NOT EXISTS "ChatTin" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "cuocId" TEXT NOT NULL,
    "vai" TEXT NOT NULL,
    "noiDung" TEXT NOT NULL,
    "tenNguoi" TEXT,
    "zaloMsgId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ChatTin_cuocId_fkey" FOREIGN KEY ("cuocId") REFERENCES "ChatCuoc" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "ChatTin_cuocId_createdAt_idx" ON "ChatTin"("cuocId", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "ChatTin_zaloMsgId_key" ON "ChatTin"("zaloMsgId");

CREATE TABLE IF NOT EXISTS "ZaloOa" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'oa',
    "batTraLoi" BOOLEAN NOT NULL DEFAULT false,
    "appId" TEXT,
    "appSecret" TEXT,
    "oaSecretKey" TEXT,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "hetHanLuc" DATETIME,
    "refreshLuc" DATETIME,
    "suKienLuc" DATETIME,
    "guiLuc" DATETIME,
    "loi" TEXT,
    "loiLuc" DATETIME,
    "baoLoiLuc" DATETIME,
    "updatedAt" DATETIME NOT NULL
);

-- Bản cũ (bảng chat đã có, chưa có cột Zalo) — bỏ dấu "--" để chạy:
-- ALTER TABLE "ChatCuoc" ADD COLUMN "kenh" TEXT NOT NULL DEFAULT 'web';
-- ALTER TABLE "ChatCuoc" ADD COLUMN "zaloId" TEXT;
-- ALTER TABLE "ChatCuoc" ADD COLUMN "aiTat" BOOLEAN NOT NULL DEFAULT false;
-- CREATE UNIQUE INDEX IF NOT EXISTS "ChatCuoc_zaloId_key" ON "ChatCuoc"("zaloId");
-- ALTER TABLE "ChatTin" ADD COLUMN "zaloMsgId" TEXT;
-- CREATE UNIQUE INDEX IF NOT EXISTS "ChatTin_zaloMsgId_key" ON "ChatTin"("zaloMsgId");
