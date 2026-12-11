-- Tài khoản sales + tự chia khách (10/12/2026). Chạy MỘT lần trên DB web khi đưa tính năng lên.
-- Luật web: đổi bảng bằng SQL trực tiếp, không prisma db push. Backup DB trước khi chạy.
-- Chỉ THÊM cột, không đụng dữ liệu cũ. Chạy lại lần hai sẽ báo "duplicate column" — vô hại.
ALTER TABLE "AdminUser" ADD COLUMN "vaiTro" TEXT NOT NULL DEFAULT 'admin';
ALTER TABLE "ChatCuoc" ADD COLUMN "salesId" TEXT;
ALTER TABLE "Lead" ADD COLUMN "salesId" TEXT;
ALTER TABLE "Lead" ADD COLUMN "cuocId" TEXT;
CREATE INDEX IF NOT EXISTS "ChatCuoc_salesId_idx" ON "ChatCuoc"("salesId");
CREATE INDEX IF NOT EXISTS "Lead_salesId_idx" ON "Lead"("salesId");
