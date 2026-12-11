import crypto from "crypto";

/**
 * Cookie phiên quản trị: payload { uid, vt (vai trò), exp } ký HMAC.
 *
 * Tách khỏi lib/auth.ts (dùng next/headers + server-only) để proxy.ts cũng đọc được vai trò mà không hỏi DB:
 * sales gõ thẳng đường trang admin khác thì bị chuyển về Chat ngay từ cửa (chủ dặn 10/12/2026: sales chỉ chat +
 * yêu cầu báo giá). Đây chỉ là chặn sớm — kiểm thật vẫn nằm ở trang và từng thao tác (đọc vai trò trong DB).
 */

export const COOKIE_PHIEN = "mt_admin";
export const TUOI_PHIEN = 60 * 60 * 24 * 7; // 7 ngày

// Fail-closed: production thiếu secret thì từ chối, không dùng khoá mặc định
// (ai biết khoá mặc định sẽ tự ký được cookie admin).
function secret() {
  const s = process.env.ADMIN_SESSION_SECRET;
  if (s) return s;
  if (process.env.NODE_ENV === "production") {
    throw new Error("ADMIN_SESSION_SECRET chưa được cấu hình");
  }
  return "insecure-dev-secret";
}

function b64url(input: Buffer | string) {
  return Buffer.from(input).toString("base64url");
}

export function createToken(userId: string, vaiTro = "admin"): string {
  const payload = b64url(JSON.stringify({ uid: userId, vt: vaiTro, exp: Date.now() + TUOI_PHIEN * 1000 }));
  const sig = crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

/** Đọc cookie phiên. vt rỗng = phiên cũ ký trước khi có vai trò (chỉ có ở admin). */
export function docToken(token: string | undefined): { uid: string; vt: string } | null {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  const expected = crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
  if (
    !sig ||
    sig.length !== expected.length ||
    !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
  ) {
    return null;
  }
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (typeof data.exp !== "number" || data.exp < Date.now() || typeof data.uid !== "string") return null;
    return { uid: data.uid, vt: typeof data.vt === "string" ? data.vt : "" };
  } catch {
    return null;
  }
}

export function verifyToken(token: string | undefined): string | null {
  return docToken(token)?.uid ?? null;
}

/** Trang và API sales được vào: Chat với khách, Yêu cầu báo giá. Mọi đường admin khác chỉ admin. */
const DUONG_SALES = [/^\/admin\/chat(\/|$)/, /^\/admin\/lead(\/|$)/, /^\/api\/admin\/chat(\/|$)/, /^\/admin\/login(\/|$)/];

export function salesDuocVao(path: string): boolean {
  return DUONG_SALES.some((r) => r.test(path));
}
