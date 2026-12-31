#!/usr/bin/env python3
"""Tách giá 79K/kg (đi tàu) khỏi "3–5 ngày" (đi bay) trong 2 bài tuyến Mỹ (31/12/2026).

Vì sao: trang /dich-vu/gui-hang-di-my nhúng bài gui-hang-di-my-huong-dan-toan-tap, ghi "chỉ từ 79K/kg,
nhận hàng 3–5 ngày". 79K là giá đi tàu cho lô trên 500kg, chưa gồm thuế, 45–60 ngày (docs/cam-nang-tu-van.md),
nên khách bấm báo giá thấy lệch hẳn. Kèm: bỏ "hàng trăm kiện mỗi tuần" ở bài TP.HCM vì không khớp số đo.

Chỉ thay khi chữ đang có KHỚP ĐÚNG bản cũ; khác thì để nguyên và báo ra. Trước khi ghi tự sao lưu
ra <db>.bak-gia-79k-<giờ>. Chạy lại không sao.

Chạy:  python3 scripts/sua-gia-79k-20261231.py <dev.db>          (chạy thử)
       python3 scripts/sua-gia-79k-20261231.py <dev.db> --ghi    (ghi thật)
"""
import sqlite3
import sys
from datetime import datetime, timezone

DOI_SO = [a for a in sys.argv[1:] if not a.startswith("--")]
if len(DOI_SO) != 1:
    sys.exit(__doc__)
DB, GHI = DOI_SO[0], "--ghi" in sys.argv

MY = "gui-hang-di-my-huong-dan-toan-tap"
HCM = "gui-hang-di-my-tu-ho-chi-minh-tphcm"
TAU = "đi tàu từ 79K/kg cho lô trên 500kg, chưa gồm thuế, 45–60 ngày"

# (slug, cột, chữ cũ, chữ mới)
DOI = [
    (MY, "title", "Gửi hàng đi Mỹ giá chỉ từ 79K/kg, nhận cả hàng khó, bảo hiểm hàng hóa 100%",
     "Gửi hàng đi Mỹ: bay 3–5 ngày, đi tàu từ 79K/kg, nhận cả hàng khó"),
    (MY, "metaTitle", "Gửi hàng đi Mỹ từ 79K/kg — nhận hàng khó, bảo hiểm 100%",
     "Gửi hàng đi Mỹ: bay 3–5 ngày, đi tàu từ 79K/kg"),
    (MY, "metaDescription", "Gửi hàng đi Mỹ chỉ từ 79K/kg, nhanh 3–5 ngày, bảo hiểm",
     "Gửi hàng đi Mỹ: bay nhanh 3–5 ngày, đi tàu từ 79K/kg cho lô trên 500kg, bảo hiểm"),
    (MY, "excerpt", "Nội dung bài: giá chỉ từ 79k/kg, nhận cả hàng khó", f"Nội dung bài: {TAU}; nhận cả hàng khó"),
    (MY, "content", "với mức giá cạnh tranh <strong>chỉ từ 79K/kg</strong>, thời gian nhận hàng nhanh <strong>3–5 ngày</strong> và chính sách",
     "bằng đường bay, <strong>đi nhanh 3–5 ngày</strong> hoặc <strong>đi tiết kiệm 8–12 ngày</strong> làm việc, cùng chính sách"),
    (MY, "content", "<h2>Dịch vụ gửi hàng đi Mỹ chỉ từ 79K/kg</h2>", "<h2>Giá gửi hàng đi Mỹ: đi bay và đi tàu</h2>"),
    (MY, "content", "Tại Minh Thiện Logistics, cước gửi hàng đi Mỹ <strong>chỉ từ 79K/kg</strong>, áp dụng tùy theo loại hàng,",
     "Mức <strong>từ 79K/kg là giá đi tàu</strong>, dành cho lô trên 500kg, chưa gồm thuế, đi 45–60 ngày. "
     "Hàng đi bay tính giá trọn gói đã bao thuế, xem ngay bằng công cụ tính cước trên trang. Cước cụ thể tùy theo loại hàng,"),
    (MY, "content", "<p>Cước phí chỉ từ 79K/kg, tùy tổng trọng lượng,",
     "<p>Đi bay tính giá trọn gói đã bao thuế, xem bằng công cụ tính cước trên trang. "
     "Đi tàu từ 79K/kg cho lô trên 500kg, chưa gồm thuế, 45–60 ngày. Cước cụ thể tùy tổng trọng lượng,"),
    (MY, "content", "Với lợi thế giá chỉ từ 79K/kg, thời gian giao dự kiến nhanh 3–5 ngày, hỗ trợ",
     "Với đường bay dự kiến 3–5 ngày cho hàng cần nhanh, đường tàu giá tốt cho lô hàng lớn, hỗ trợ"),
    # Ảnh cũ in sẵn chữ "GỬI HÀNG ĐI MỸ CHỈ 79K/KG · 3-5 Ngày"; ảnh mới dùng mascot, ghi rõ 79K/kg là đi tàu.
    # ⚠️ Chạy sau khi web đã có file public/images/my/gui-hang-di-my-3-5-ngay-mascot.webp.
    (MY, "content", '<img src="/uploads/bah-1784250969250.webp">',
     '<img src="/images/my/gui-hang-di-my-3-5-ngay-mascot.webp" alt="Gửi hàng đi Mỹ 3–5 ngày làm việc bằng đường bay, đi tàu giá chỉ từ 79K/kg, bảo hiểm hàng hoá 100% — Minh Thiện Logistics">'),
    (HCM, "content", "Kho TP.HCM — hàng trăm kiện lên chuyến đi Mỹ mỗi tuần", "Kiện hàng đã đóng xong tại kho TP.HCM, chờ bay đi Mỹ"),
]

con = sqlite3.connect(DB)
hien = {}
for slug in (MY, HCM):
    for cot in ("title", "metaTitle", "metaDescription", "excerpt", "content"):
        r = con.execute(f'select "{cot}" from Article where slug=?', (slug,)).fetchone()
        if r is None:
            sys.exit(f"Không thấy bài {slug}")
        hien[slug, cot] = r[0] or ""

doi, lech = set(), 0
for slug, cot, cu, moi in DOI:
    v = hien[slug, cot]
    if v.count(cu) == 1:
        print(f"~ {slug} · {cot}\n    trước: {cu}\n    sau:   {moi}")
        hien[slug, cot] = v.replace(cu, moi)
        doi.add((slug, cot))
    elif moi in v:
        print(f"= {slug} · {cot}: đã đổi rồi")
    else:
        lech += 1
        print(f"! {slug} · {cot}: không khớp bản cũ → ĐỂ NGUYÊN\n    tìm: {cu}")

print(f"\n{len(doi)} ô sẽ đổi, {lech} chỗ không khớp.")
if not doi or not GHI:
    if doi:
        print("Chạy thử. Thêm --ghi để ghi thật.")
    sys.exit(0)

luu = f"{DB}.bak-gia-79k-{datetime.now():%Y%m%d-%H%M%S}"
b = sqlite3.connect(luu)
con.backup(b)
b.close()
gio = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000+00:00")
with con:
    for slug, cot in doi:
        con.execute(f'update Article set "{cot}"=?, updatedAt=? where slug=?', (hien[slug, cot], gio, slug))
print(f"Đã ghi. Bản lưu: {luu}")
