---
description: Quy chuẩn thiết kế giao diện (UI/UX) và quy trình kiểm tra ảnh chụp màn hình thực tế đa thiết bị trước khi bàn giao.
---

# Quy Chuẩn Thiết Kế Giao Diện (UI/UX)

Áp dụng cho mọi công việc tạo mới, chỉnh sửa hoặc nâng cấp giao diện web, extension và ứng dụng.

## I. Bo góc và hình dạng
1. Các thành phần có kích thước khác nhau dùng bo góc khác nhau.
2. Bo góc lớp trong được điều chỉnh theo bo góc lớp ngoài và khoảng cách (`R_trong = max(0, R_ngoài - padding)`).
3. Đừng làm tất cả nút và nhãn thành hình viên thuốc.
4. Các thành phần cùng loại phải có bo góc thống nhất.

## II. Khoảng cách và khoảng trắng
5. Ưu tiên dùng các khoảng cách sau (tính bằng pixel): `4`, `8`, `12`, `16`, `24`, `32`, `48`.
6. Khoảng cách bên trong nhóm nhỏ hơn khoảng cách giữa các nhóm.
7. Chữ không được sát mép thẻ.
8. Tránh khoảng trắng lớn vô nghĩa.

## III. Căn chỉnh và bố cục
9. Tiêu đề, nội dung, biểu tượng và nút phải được căn chỉnh nghiêm ngặt.
10. Thống nhất kích thước, độ dày của biểu tượng và khoảng cách giữa các chữ.
11. Dùng thụt lề để phân biệt cấp độ menu.
12. Đừng làm tất cả nội dung thành các thẻ bằng nhau về kích thước.

## IV. Phông chữ và thứ bậc thông tin
13. Mỗi khu vực phải có điểm nhấn thị giác rõ ràng.
14. Tránh in đậm tất cả chữ cùng lúc.
15. Chữ phụ được làm nhạt nhưng phải rõ ràng, dễ đọc.
16. Làm nổi bật các con số cốt lõi, thống nhất cách căn chỉnh số (ưu tiên `font-variant-numeric: tabular-nums`).

## V. Màu sắc và trang trí
17. Không mặc định dùng hiệu ứng chuyển sắc xanh tím và phát sáng.
18. Đừng thêm nền màu cho mọi biểu tượng.
19. Giảm việc lồng thẻ trong thẻ và các viền lặp lại.
20. Đổ bóng nhẹ nhàng, tự nhiên, tránh bóng đậm.
21. Không thể chỉ dựa vào màu sắc để phân biệt các trạng thái khác nhau (kết hợp biểu tượng, nhãn chữ hoặc hình dạng).

## VI. Nhận diện sản phẩm
22. Tránh các mẫu thiết kế trang chủ giống hệt nhau.
23. Quyết định phong cách thiết kế theo mục đích sử dụng của sản phẩm.
24. Dùng nội dung thật, không bịa dữ liệu và tính năng.
25. Giữ sự nhất quán về thương hiệu, phông chữ và phong cách tương tác.

## Kiểm tra bắt buộc trước khi bàn giao
Trước khi bàn giao mọi thay đổi giao diện, **bắt buộc** mở trình duyệt và xem ảnh chụp màn hình thực tế trên cả 3 kích thước:
- **Máy tính (Desktop)**
- **Máy tính bảng (Tablet)**
- **Điện thoại (Mobile)**

Rà soát từng mục theo danh sách:
- Bo góc & hình dạng
- Khoảng cách & khoảng trắng
- Căn chỉnh & bố cục
- Điểm nhấn thị giác & thứ bậc thông tin
- Trang trí, viền lồng & đổ bóng
- Mật độ thông tin
- Màu sắc & độ tương phản (không chỉ dùng màu để báo trạng thái)
- Khả năng thích ứng đa màn hình
- Nhận diện sản phẩm & dữ liệu thật

**Quy tắc xử lý lỗi:**
- Phát hiện vấn đề thì phải sửa ngay và chụp lại màn hình để kiểm tra lại.
- Không được chỉ kiểm tra mã nguồn rồi báo đã xong.
