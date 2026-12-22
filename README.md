# Tủ Đồ Chung

Danh bạ các shop cho thuê đồ ở TP.HCM, kèm món đồ của shop. HTML, CSS, JS thuần, không cần cài đặt hay build, chạy miễn phí trên GitHub Pages.
Dữ liệu nằm trong file Excel `data/shops.xlsx`, hoặc trong một Google Sheet có cùng cấu trúc.

> Đây là shop thật, tổng hợp từ nguồn công khai (website của shop và bài giới thiệu) ngày 22/12/2026. Chưa shop nào được xác nhận qua điện thoại. Tên và giá món đồ lấy từ website của shop, có thể đã thay đổi.

## Chạy thử trên máy

Bấm đúp vào `index.html` sẽ không đọc được file Excel (trình duyệt chặn). Mở terminal trong thư mục này rồi chạy:

```powershell
python -m http.server
```

Sau đó mở http://localhost:8000

## Đưa lên GitHub Pages

1. Tạo repository mới trên GitHub, chọn **Public**.
2. Chọn **Add file → Upload files**, kéo toàn bộ nội dung thư mục này vào (giữ nguyên các thư mục `data`, `images`, `vendor`), rồi bấm **Commit changes**.
3. Vào **Settings → Pages**. Ở **Source** chọn **Deploy from a branch**, chọn nhánh `main`, thư mục `/ (root)`, bấm **Save**.
4. Đợi vài phút rồi mở `https://<tên-tài-khoản>.github.io/<tên-repo>/`

## Sửa dữ liệu

### Cách 1: file Excel trong repo

Sửa `data/shops.xlsx`, rồi tải đè lên thư mục `data` trên GitHub. Trang cập nhật sau khi Pages triển khai xong.

### Cách 2: Google Sheet (sửa xong tải lại trang là thấy)

1. Tải `data/shops.xlsx` lên Google Drive và mở bằng Google Trang tính.
2. Chọn **Tệp → Lưu dưới dạng Google Trang tính**. Bước này bắt buộc, dùng ID của bản vừa lưu.
3. Bấm **Chia sẻ**, đặt **Bất kỳ ai có đường liên kết** là **Người xem**.
4. Lấy ID trong địa chỉ: `https://docs.google.com/spreadsheets/d/`**`ID_NẰM_Ở_ĐÂY`**`/edit`
5. Dán ID vào dòng `SHEET_ID` ở đầu file `app.js`, rồi tải `app.js` lên GitHub.

Ai cũng xem được Sheet này, nên không để thông tin khách hàng hay dữ liệu riêng trong đó.
Nếu Google Sheet lỗi, trang tự dùng `data/shops.xlsx`.

## Cấu trúc dữ liệu

Giữ nguyên tên sheet và tên cột. Thứ tự cột thay đổi được. Cột không bắt buộc có thể để trống hoặc không có, trang sẽ bỏ qua thông tin đó.

| Sheet | Cột bắt buộc | Cột không bắt buộc |
|---|---|---|
| `Shop` | Mã shop, Tên shop, Loại đồ, Khu vực, Địa chỉ, Điện thoại | Điện thoại khác, Zalo, Giờ mở cửa, Giá từ, Ghi chú giá, Website, Facebook, Nguồn, Loại nguồn, Ngày kiểm tra, Giới thiệu |
| `LoaiDo` (không bắt buộc) | Loại | Ảnh |
| `SanPham` (không bắt buộc) | Mã đồ, Mã shop, Tên đồ, Loại | Dịp, Size, Màu, Giá thuê/ngày, Đơn vị giá, Tiền cọc, Tình trạng, Ảnh, Mô tả, Link |

- Cột bắt buộc phải có trong sheet, riêng ô trong đó vẫn để trống được (trừ mã).
- `Loại đồ`, `Điện thoại khác`, `Dịp`, `Size` ghi nhiều giá trị, cách nhau bằng dấu phẩy.
- `Điện thoại` chỉ ghi một số. Định dạng ô điện thoại là **văn bản** để không mất số 0 đầu.
- Giá và tiền cọc gõ số liền, ví dụ `150000`. Gõ `150.000` có thể bị Excel hiểu thành 150.
- `Website`, `Facebook`, `Nguồn`, `Link` là đường dẫn đầy đủ `http://` hoặc `https://`.
- `Loại nguồn` là `Website của shop` hoặc `Bài tổng hợp`. `Ngày kiểm tra` ghi dạng văn bản `dd/mm/yyyy`.
- Sheet `LoaiDo` quyết định thứ tự 9 loại trên sào treo. `Ảnh` là link `https://...`, hoặc đường dẫn ảnh trong repo, ví dụ `images/D01.jpg`.

### Thêm món đồ

Mỗi dòng trong `SanPham` là một món. `Mã shop` phải có trong sheet `Shop`. Khi có món, trang chủ hiện tab "Món đồ" và trang shop hiện đồ của shop đó.

- `Đơn vị giá` đi sau giá, ví dụ `ngày`, `3 ngày`, `lượt`. Chỉ khi ghi `ngày` thì trang mới tính tiền thuê theo ngày.
- `Ảnh` là link `https://...` tới ảnh thật của món trên web shop, hoặc đường dẫn trong repo (`images/...`) làm ảnh minh họa. Ảnh https lỗi thì hiện ảnh thay thế.
- `Link` là trang sản phẩm trên web của shop, hộp chi tiết có nút mở trang đó. Ảnh trong repo mà có `Link` thì được ghi nhãn "Ảnh minh họa".
- `Tình trạng` nhận `Còn hàng` (hoặc `Còn đồ`, `Có sẵn`), `Hết hàng`, `Đang cho thuê`, hoặc để trống nếu chưa rõ. Không phân biệt hoa thường và dấu; chữ khác cũng tính là chưa rõ. Chủ trang sửa ô này trong Excel hoặc Google Sheet thì trang đổi theo (Excel: lưu rồi đưa file mới lên; Google Sheet: tải lại trang).

`data/shops-mau.xlsx` là file MẪU cũ với các shop hư cấu, chỉ để tham khảo. File này theo cấu trúc cũ, thiếu cột `Loại đồ`, nên trang không đọc được.

## Trang quản trị (bản mẫu)

`quan-tri.html` (cuối trang chủ có đường dẫn) là màn hình mẫu để shop quản lý từng ảnh món đồ: thêm, thay, ẩn, xóa, chọn ảnh chính, và sửa giá thuê, tình trạng.

- Thay đổi chỉ lưu trong `localStorage` của trình duyệt đang dùng. Trang chủ trên **cùng trình duyệt** hiện theo thay đổi; người khác và máy khác không thấy. File Excel, Google Sheet và thư mục `images` không bị sửa.
- **Không bảo mật, không dùng chung**: không có đăng nhập, ai mở trang cũng chọn được shop bất kỳ.
- Khôi phục: bấm **Khôi phục dữ liệu gốc** (áp dụng cho mọi shop), hoặc xóa dữ liệu trang web trong trình duyệt.
- Mỗi món tối đa 6 ảnh. Ảnh tải lên được thu nhỏ còn cạnh dài 900px, và bộ nhớ trình duyệt chỉ chứa được vài chục ảnh.
- Chưa thêm được món mới.
- Bản dùng thật cần máy chủ (backend) lưu ảnh và dữ liệu, có tài khoản riêng cho từng shop và chỉ cho shop sửa đồ của mình.

## Giới hạn

Đây là trang tĩnh: chỉ đọc dữ liệu, không ghi đơn thuê vào Excel. Khách liên hệ shop qua điện thoại hoặc Zalo.

## Kiểm tra code

```powershell
node test.mjs
```
