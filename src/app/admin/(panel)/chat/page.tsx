import { after } from "next/server";
import { giuMaSong } from "@/lib/zalo-oa";
import { DanhSachChat } from "./danh-sach-chat";

export const dynamic = "force-dynamic";

export default function AdminChat() {
  // Nhân viên mở màn chat mỗi ngày: nhân tiện giữ chuỗi mã Zalo OA sống (refresh token chết sau 3 tháng không dùng).
  after(() => giuMaSong());
  return (
    <div>
      <h1 className="text-2xl font-black text-ink">Chat với khách</h1>
      <p className="mt-1 text-ink-muted">
        Khách nhắn trong khung chat trên web và vào Zalo OA. Cuộc nào khách đã để số / địa chỉ hoặc còn tin chưa xem nằm trên cùng.
        Bấm vào để đọc và trả lời — khi nhân viên đã trả lời, trợ lý AI im. Cuộc Zalo OA thì tin nhân viên gửi đi thẳng về Zalo của khách.
      </p>
      <DanhSachChat />
    </div>
  );
}
