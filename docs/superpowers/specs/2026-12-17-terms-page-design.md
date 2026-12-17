# Thiết kế trang `/terms` — GreenTech Solution

**Quy mô công việc:** Thay đổi nhỏ (1 trang tĩnh song ngữ + dữ liệu điều khoản + cập nhật sitemap).

## 1. Mục tiêu & Lý do (Intent & Why)
- [Footer.tsx](../../../components/layout/Footer.tsx) đã gắn sẵn liên kết `/terms` nhưng website (`gtsol.vn`) chưa có route này.
- Trang `/terms` thiết lập khung pháp lý sử dụng website và miễn trừ thông tin kỹ thuật/giá tham khảo cho **GreenTech Solution**, phù hợp thực tế website là cổng giới thiệu dịch vụ (EPC, O&M, TDD), catalog thiết bị, hóa chất Chemitek và tiếp nhận tư vấn — không bán hàng hay thanh toán trực tuyến.

## 2. Phạm vi (Goals / Non-goals / Anti-goals)
- **Goals:**
  - Cung cấp route `/terms` hoạt động đầy đủ trên Next.js App Router, có mặt trong `app/sitemap.ts` và metadata SEO chuẩn.
  - Hỗ trợ song ngữ Việt / Anh (`vi` / `en`) qua `useI18n()` hiện có.
  - Trình bày 8 điều khoản rõ ràng, dễ quét nhanh (box tóm tắt 5 điểm + mục lục neo theo từng mục).
  - Dùng thống nhất tên pháp nhân **GreenTech Solution** và thông tin liên hệ chính thức từ `lib/contact.ts` (`info@gtsol.vn`, `033 754 2691`, Số 1B, Đường số 30, KP 27, P. An Khánh, TP.HCM).
- **Non-goals:**
  - Không làm trang `/privacy` trong phạm vi này (tách việc riêng).
  - Không xây dựng CMS/database để chỉnh sửa điều khoản từ admin.
  - Không tạo luồng thanh toán, đặt hàng hay hợp đồng điện tử.
- **Anti-goals:**
  - Không để khách hiểu nhầm giá hiển thị tại `/products` hay số liệu hiệu suất mẫu là cam kết ràng buộc thay cho báo giá/hợp đồng chính thức.
  - Không nhồi toàn bộ văn bản pháp lý dài thành một khối chữ khó tìm trên desktop/mobile.

## 3. Ràng buộc (Constraints)
- Tuân thủ hệ thống giao diện hiện tại: `PageHero` nền `#f6f3ea`, card trắng/kem với `.clay` / `.clay-sm`, màu nhấn xanh lá (`#16a34a` / `#052e16`), font `Cabin`.
- Không làm phình `lib/i18n.tsx`: nội dung dài của 8 điều khoản tách sang module dữ liệu riêng (ví dụ `lib/terms.ts`).
- Dùng thông tin liên hệ chuẩn từ `lib/contact.ts` (không hardcode trùng lặp nơi có thể dùng lại).

## 4. Các phương án đã cân nhắc (Approaches)
1. **Cách 1 — Mục lục neo dính + Box tóm tắt 5 điểm (Đã chọn):**
   - *Cấu trúc:* `PageHero` (không gắn 2 nhãn ngày hiệu lực/phạm vi dưới subtitle) → Box *Tóm tắt 5 điểm chính* → Bố cục 2 cột (cột trái: mục lục dính nhảy nhanh tới từng mục; cột phải: 8 thẻ điều khoản đánh số `01–08`) → Khối liên hệ pháp lý ở cuối trang.
   - *Đánh đổi:* Thêm một cột mục lục dính trên desktop (`lg:col-span-4`), đổi lại khách B2B/khách lẻ quét ý chính trong vài giây và nhảy thẳng tới mục *Giá tham khảo* hoặc *Bảo hành*.
2. **Cách 2 — Văn bản 1 cột tối giản:**
   - *Đánh đổi:* Ít thành phần UI nhất nhưng dài khi cuộn và khó tra cứu nhanh một điều khoản cụ thể.
3. **Cách 3 — Accordion đóng/mở từng mục:**
   - *Đánh đổi:* Ngắn trên mobile nhưng cản trở `Ctrl+F` tìm chữ, khó đọc liền mạch hoặc in lưu.

**Lý do chọn Cách 1:** Người dùng đã xem bản demo trực quan cả 3 cách (`terms-demo.html` và `terms-demo-v2.html`), chọn **Cách 1 (A)** và yêu cầu **bỏ 2 nhãn pills dưới Hero** để giữ Hero gọn đúng chuẩn `PageHero` hiện có.

## 5. Nội dung điều khoản & Quyết định thiết kế đã chốt
8 mục song ngữ Việt / Anh bao phủ 5 nhóm đã thống nhất:
1. `01` Phạm vi áp dụng & Chấp thuận (cổng thông tin & tư vấn, không thanh toán online).
2. `02` Giá tham khảo & Báo giá chính thức (giá `/products` chỉ tham khảo; chỉ ràng buộc khi có Báo giá/Hợp đồng).
3. `03` Thông số kỹ thuật & Tư vấn ban đầu (không thay thế khảo sát hiện trường/thiết kế chi tiết).
4. `04` Thiết bị, Hóa chất Chemitek & Bảo hành (tuân thủ datasheet/MSDS; bảo hành theo hãng/hợp đồng riêng).
5. `05` Quyền sở hữu trí tuệ (GreenTech Solution và nhãn hiệu đối tác như Chemitek, FoxESS).
6. `06` Hành vi sử dụng hợp lệ & Biểu mẫu tư vấn (chống spam, mạo danh, scraping).
7. `07` Giới hạn trách nhiệm & Liên kết ngoài.
8. `08` Luật áp dụng (pháp luật Việt Nam, TP.HCM), sửa đổi & thông tin liên hệ.

**Các quyết định mặc định đề xuất (đã duyệt qua demo v2):**
- Sử dụng `PageHero` không ảnh minh họa để giữ độ thoáng cho trang văn bản.
- Khối liên hệ cuối trang dẫn nút CTA trực tiếp về `/contact`.

## 6. Phần để lại cho bước triển khai (Left to Builder)
- Tổ chức file cụ thể (`app/terms/page.tsx`, `components/terms/...`, `lib/terms.ts`) và bổ sung `"/terms"` vào `app/sitemap.ts`.
- Xử lý highlight mục lục theo scroll/click, `scroll-mt-*` bù chiều cao sticky navbar, và kiểm tra build/lint/test hiện có của repo.
- Dọn thư mục tạm `.superpowers/` (hoặc thêm `.superpowers/` vào `.gitignore` nếu cần giữ lịch sử mockup — xác nhận khi kết thúc).
