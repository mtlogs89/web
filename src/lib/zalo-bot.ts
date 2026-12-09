import "server-only";

/**
 * Báo nhân viên qua Bot Zalo (Zalo Bot Platform, khác Zalo OA) vào nhóm Zalo của sales — chủ dặn
 * 08/12/2026 "báo động lên tele/zalo nếu như có người chat". Chỉ gọi sendMessage.
 * Cấu hình: ZALO_BOT_TOKEN và ZALO_BOT_BAO_CHAT_IDS (mã nhóm, cách nhau dấu phẩy). Thiếu thì bỏ qua.
 * Gói Basic của Zalo Bot: 3.000 tin/tháng, mỗi lần sendMessage tính một tin.
 */
const ZALO_BOT_API = "https://bot-api.zaloplatforms.com";

export async function guiZaloBot(text: string, viec = "tin"): Promise<void> {
  const token = process.env.ZALO_BOT_TOKEN?.trim();
  const ds = (process.env.ZALO_BOT_BAO_CHAT_IDS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (!token || ds.length === 0) return;
  for (const chatId of ds) {
    // Mạng chập thì thử lại dãn dần (~45 giây); chạy sau khi đã trả lời khách nên khách không phải chờ.
    const choTruoc = [0, 3, 10, 30];
    for (let lan = 1; lan <= choTruoc.length; lan++) {
      if (choTruoc[lan - 1]) await new Promise((r) => setTimeout(r, choTruoc[lan - 1] * 1000));
      try {
        const res = await fetch(`${ZALO_BOT_API}/bot${token}/sendMessage`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 2000) }),
          redirect: "error",
          signal: AbortSignal.timeout(10000),
        });
        const du = (await res.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
        if (res.ok && du?.ok !== false) break;
        // Không in đường dẫn (có mã bot).
        console.warn(`[zalo-bot] ${viec}: lần ${lan} lỗi ${res.status} ${du?.description ?? ""}`);
        if (res.status >= 400 && res.status < 500 && res.status !== 429) break;
      } catch (e) {
        console.warn(`[zalo-bot] ${viec}: lần ${lan} lỗi mạng`, e instanceof Error ? e.message : e);
      }
    }
  }
}
