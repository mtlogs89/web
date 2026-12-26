/**
 * Các trang riêng "gửi <mặt hàng> đi Mỹ", bản Ms Min cho Google: /tin-tuc/<slug>.
 * Dùng chung cho sitemap và mục "Hướng dẫn riêng từng mặt hàng" ở /hang-gui-duoc/my; làm thêm trang
 * mới thì thêm vào đây, không thì không trang nào dẫn tới và Google khó thấy.
 *
 * Trang là tệp tĩnh trên máy chủ (public/tin-tuc/<slug>.html + nginx snippets/ms-min-landings.conf),
 * KHÔNG có trong git nên chạy ở máy sẽ không mở được.
 *
 * KHÔNG thêm /tin-tuc/<slug>-dung, link ngắn /<slug> hay /van-chuyen-hang-di-my: đó là trang quảng cáo,
 * mang số điện thoại khác.
 */
export const TRANG_MAT_HANG_MY: { slug: string; ten: string }[] = [
  { slug: "gui-yen-di-my", ten: "yến sào" },
  { slug: "gui-kho-ca-di-my", ten: "khô cá" },
  { slug: "gui-tom-kho-di-my", ten: "tôm khô" },
  { slug: "gui-kho-bo-kho-ga-di-my", ten: "khô bò, khô gà" },
  { slug: "gui-banh-keo-banh-mut-di-my", ten: "bánh kẹo, bánh mứt" },
  { slug: "gui-hat-dua-di-my", ten: "hạt dưa" },
  { slug: "gui-cu-kieu-di-my", ten: "củ kiệu" },
  { slug: "gui-thuoc-tay-di-my", ten: "thuốc tây" },
  { slug: "gui-thuoc-bac-thuoc-nam-di-my", ten: "thuốc Bắc, thuốc Nam" },
  { slug: "gui-my-pham-di-my", ten: "mỹ phẩm" },
  { slug: "gui-son-mong-tay-di-my", ten: "sơn móng tay" },
  { slug: "gui-son-gel-di-my", ten: "sơn gel" },
  { slug: "gui-quan-ao-ao-dai-di-my", ten: "quần áo, áo dài" },
  { slug: "gui-nem-di-my", ten: "nệm" },
  { slug: "gui-hoa-gia-di-my", ten: "hoa giả" },
  { slug: "gui-thanh-gia-di-my", ten: "thánh giá" },
  { slug: "gui-tuong-chua-di-my", ten: "tượng Chúa" },
  { slug: "gui-den-led-di-my", ten: "đèn LED" },
  { slug: "gui-bang-quang-cao-di-my", ten: "bảng quảng cáo" },
  { slug: "gui-hang-cong-kenh-di-my", ten: "hàng cồng kềnh" },
];
