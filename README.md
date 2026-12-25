# Outfit Hub

Danh bạ các shop cho thuê đồ ở TP.HCM, kèm món đồ của shop. HTML, CSS, JS thuần, không cần cài đặt hay build, chạy miễn phí trên GitHub Pages.
Danh mục nằm trong file Excel `data/shops.xlsx`, hoặc trong một Google Sheet có cùng cấu trúc.
Khách đặt thuê trên trang, shop xác nhận, giao đồ và nhận lại ở trang quản trị; đơn thuê, tài khoản, đánh giá và phần shop sửa nằm trên máy chủ Google Apps Script (xem `may-chu/README.md`).

> Đây là shop thật, tổng hợp từ nguồn công khai (website của shop và bài giới thiệu) ngày 22/12/2026. Chưa shop nào được xác nhận qua điện thoại. Tên và giá món đồ lấy từ website của shop, có thể đã thay đổi.

## Chạy thử trên máy

Bấm đúp vào `index.html` sẽ không đọc được file Excel (trình duyệt chặn). Mở terminal trong thư mục này rồi chạy:

```powershell
python -m http.server
```

Sau đó mở http://localhost:8000 (chỉ xem danh mục). Muốn thử đăng nhập và đặt thuê thì chạy máy chủ thử, rồi mở địa chỉ nó in ra:

```powershell
node may-chu/chay-thu.mjs   # http://127.0.0.1:8140
```

Trên `localhost` / `127.0.0.1` trang gọi `/api`; ở địa chỉ khác trang gọi URL Apps Script khai ở dòng `API_URL` đầu file `api.js`.

## Đưa lên GitHub Pages

1. Tạo repository mới trên GitHub, chọn **Public**.
2. Chọn **Add file → Upload files**, kéo toàn bộ nội dung thư mục này vào (giữ nguyên các thư mục `data`, `images`, `vendor`; đừng đưa bản xuất của Sheet máy chủ vào), rồi bấm **Commit changes**.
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
| `SanPham` (không bắt buộc) | Mã đồ, Mã shop, Tên đồ, Loại | Dịp, Size, Màu, Giá thuê/ngày, Đơn vị giá, Tiền cọc, Tình trạng, Ảnh, Mô tả, Link, Số lượng |
| `DanhGia` (không bắt buộc) | Mã shop | Mã đồ, Số sao, Người viết, Nội dung, Ngày |

- Cột bắt buộc phải có trong sheet, riêng ô trong đó vẫn để trống được (trừ mã).
- `Loại đồ`, `Điện thoại khác`, `Dịp`, `Size` ghi nhiều giá trị, cách nhau bằng dấu phẩy.
- `Điện thoại` chỉ ghi một số. Định dạng ô điện thoại là **văn bản** để không mất số 0 đầu.
- Giá và tiền cọc gõ số liền, ví dụ `150000`. Gõ `150.000` có thể bị Excel hiểu thành 150.
- `Website`, `Facebook`, `Nguồn`, `Link` là đường dẫn đầy đủ `http://` hoặc `https://`.
- `Loại nguồn` là `Website của shop` hoặc `Bài tổng hợp`. `Ngày kiểm tra` ghi dạng văn bản `dd/mm/yyyy`.
- Sheet `LoaiDo` quyết định thứ tự các loại ở hàng chữ dưới banner và trên thanh lọc. `Ảnh` là link `https://...`, hoặc đường dẫn ảnh trong repo, ví dụ `images/D01.jpg`.

### Thêm món đồ

Mỗi dòng trong `SanPham` là một món. `Mã shop` phải có trong sheet `Shop`. Khi có món, trang chủ hiện tab "Món đồ" và trang shop hiện đồ của shop đó.

- `Đơn vị giá` đi sau giá, để trống là `ngày`. `ngày`: giá × số ngày. `3 ngày (+10%/ngày)`: giá cho 3 ngày, mỗi ngày thêm cộng 10% giá. `3 ngày`: giá cho 3 ngày, thuê nhiều hơn thì chia đều theo ngày. Thuê ít hơn số ngày của giá thì cũng chia đều theo ngày, làm tròn 1.000đ. Ghi khác (ví dụ `lượt`): shop báo tổng tiền. Số ngày tính cả ngày nhận và ngày trả; trên trang phần trong ngoặc không hiện sau giá.
- `Ảnh` là link `https://...` tới ảnh thật của món trên web shop, hoặc đường dẫn trong repo (`images/...`) làm ảnh minh họa. Ảnh https lỗi thì hiện ảnh thay thế.
- `Link` là trang sản phẩm trên web của shop. Ảnh trong repo mà có `Link` thì được ghi nhãn "Ảnh minh họa".
- `Số lượng` là số món còn, số nguyên từ 0 đến 9999. `0` là hết hàng. Đã ghi số thì số này quyết định, không xét cột `Tình trạng`. Để trống nếu chưa biết.
- `Tình trạng` chỉ dùng khi `Số lượng` để trống: `Còn hàng` (hoặc `Còn đồ`, `Có sẵn`), `Hết hàng`, `Đang cho thuê`. Không phân biệt hoa thường và dấu. Để trống hoặc ghi chữ khác thì trang không hiện tình trạng.
- Chủ trang sửa hai cột này trong Excel hoặc Google Sheet thì trang đổi theo (Excel: lưu rồi đưa file mới lên; Google Sheet: tải lại trang).

### Đánh giá

- Sheet `DanhGia` là đánh giá công khai, ai mở trang cũng thấy. Mỗi dòng một đánh giá: `Mã shop` phải có trong sheet `Shop`; `Mã đồ` để trống nếu đánh giá cả shop; `Số sao` từ 1 đến 5; `Nội dung` bắt buộc (tối đa 600 ký tự); `Người viết` để trống thì hiện "Khách"; `Ngày` dạng `dd/mm/yyyy`. Dòng thiếu shop, số sao hoặc nội dung bị bỏ qua.
- Khách đã đăng nhập và có đơn được shop xác nhận thì viết được đánh giá ngay trên trang; đánh giá lưu trên máy chủ, ai cũng thấy. Gửi lại thì thay đánh giá cũ. Đánh giá đã gửi thì không xóa được.

`data/shops-mau.xlsx` là file MẪU cũ với các shop hư cấu, chỉ để tham khảo. File này theo cấu trúc cũ, thiếu cột `Loại đồ`, nên trang không đọc được.

## Đã lưu

Bấm "Lưu" ở thẻ món để lưu; nút "Đã lưu" ở đầu trang lọc ra các món đó. Danh sách chỉ nằm trong `localStorage` của trình duyệt đang dùng (khóa `tdc-da-luu`).

Banner đầu trang chủ chạy theo hằng `SLIDES` ở đầu `app.js` (mã đồ, chữ, màu nền, vị trí ảnh): tên, giá, shop lấy từ dữ liệu; món không còn, hết hàng hoặc không có ảnh thật thì bỏ slide đó. Mục "Xem thử vài món" theo `FEATURED`. Khi chưa lọc hay sắp xếp, danh sách món xếp món trên banner rồi `FEATURED` lên trước.

Mùa Giáng sinh (1/12 tới 6/1), các trang của khách có nền xanh nhạt, tuyết rơi và tuyết đọng; kéo ngang trên lớp tuyết ở ô tìm, đáy banner, ảnh món (máy tính: cả mép thẻ) để vo thành cầu tuyết, ném được. Khách tắt bằng nút bông tuyết ở đầu trang (`localStorage` khóa `tdc-tuyet`). Ngày mùa chỉnh ở đoạn script trong `index.html` (biến `tu`, `den`); số bông, độ dày tuyết chỉnh ở đầu file `tuyet.js`. Nhớ tải cả `index.html` và `tuyet.js` lên GitHub.

Giao diện: một màu xanh Tiffany pastel, font Be Vietnam Pro, chỉ có chế độ sáng, chữ thay cho biểu tượng. Banner tự chuyển sau 6 giây; bấm tên slide, mũi tên trước/sau hoặc vuốt ngang để đổi. Banner cũng dừng khi rê chuột, khi đang dùng bàn phím trong banner hay đang tìm, khi tab ẩn hoặc banner ra khỏi màn hình; máy bật "giảm chuyển động" thì không tự chạy. Trang món có bảng size (ngực, eo, mông, số bộ trong kho), bấm cả dòng để chọn.

## Đặt thuê

1. **Tìm món**: khách xem danh mục, không cần tài khoản.
2. **Đặt ngày thuê**: chọn ngày nhận, ngày trả trên lịch (từ hôm nay, tối đa 30 ngày, trong 180 ngày tới; lịch đánh dấu ngày đã có người thuê và ngày đang có người giữ chỗ), đăng nhập hoặc tạo tài khoản bằng số điện thoại, rồi gửi yêu cầu.
3. **Shop xác nhận**: khách xem trả lời ở "Đơn của tôi" (tự cập nhật mỗi 15 giây khi đang mở), hủy được khi đơn còn chờ. Tiền trả trực tiếp cho shop. Khách có thể nhập mã giảm giá lúc gửi yêu cầu; tiền giảm được trừ khi shop xác nhận tiền thuê (xem `may-chu/README.md`).
4. **Giao và trả đồ**: khách đến đặt cọc nhận đồ thì shop bấm "Đã cọc, giao đồ" (đơn chuyển sang "Đang thuê"), khách trả thì bấm "Đã trả đồ".
5. **Tiền cọc**: cọc thế chân tách khỏi tiền thuê. Shop ghi cọc cho từng món, chốt lại khi xác nhận, và ghi số tiền hoàn khi khách trả đồ. Khách thấy số tiền cần đưa khi lấy đồ và số đã hoàn ở "Đơn của tôi".

Phiên khách lưu trong `localStorage` (khóa `tdc-khach`, 7 ngày).

## Trang quản trị

`quan-tri.html` (liên kết "Dành cho shop") là khu quản trị của từng shop. Tài khoản là mã shop; mật khẩu ban đầu do người cài máy chủ cấp (xem `may-chu/README.md`), không đưa vào thư mục dự án này. Phiên riêng cho từng tab (`sessionStorage`, khóa `tdc-shop`, 12 giờ).

- **Đơn thuê**: xác nhận (nhập tiền thuê đã thống nhất, thấy số thu khách và trả website), từ chối (kèm lời nhắn); khách đến đặt cọc thì bấm "Đã cọc, giao đồ" (hoặc "Khách không đến"), khách trả thì bấm "Đã trả đồ". Đơn mới tự hiện sau tối đa khoảng 15 giây khi tab đang mở, không có âm thanh.
- **Món đồ**: danh sách bên trái, bấm một món để sửa ảnh (tối đa 6), giá và bảng size: tên size, số bộ, ngực, eo, mông, chiều cao (cm), cân nặng (kg) (một số hoặc một khoảng như 84-88). Ghi đủ số bộ cho mọi size thì mỗi size có tồn kho riêng (tổng là số cộng lại); không thì ghi "Tổng số bộ". Đã có size thì khách phải chọn size khi đặt. Dòng chưa có tên size thì chưa được lưu. Trên điện thoại, danh sách và khung sửa là hai màn. Thay đổi lưu cho mọi người, trang khách thấy sau khoảng 20 giây. File Excel và thư mục `images` không bị sửa.
- **Khôi phục dữ liệu gốc**: xóa mọi phần sửa món của shop đang đăng nhập; đơn thuê giữ nguyên.
- Chưa thêm được món mới.

## Riêng tư

Họ tên, số điện thoại khách và đơn thuê nằm trong một Google Sheet **riêng tư** của máy chủ, không chia sẻ. Shop chỉ thấy đơn của shop mình; trang công khai chỉ thấy khoảng ngày đã có người thuê hoặc đang được giữ chỗ, kèm giờ hết giữ (kèm size, với món chia tồn kho theo size) và tên người viết đánh giá.

## Giới hạn

- Hệ thống đang chạy thử: đơn chỉ chắc chắn khi shop xác nhận.
- Mỗi lần gọi máy chủ mất vài giây; hợp cho lượng khách nhỏ (xem hạn mức trong `may-chu/README.md`).
- Không xác minh số điện thoại, không có quên mật khẩu, không gửi thông báo ra ngoài trang.
- Số còn trong kho = số lượng shop nhập trừ số đơn đang thuê (đã giao, chưa trả); số lượng shop nhập không bị sửa. Máy chủ chặn đặt trùng lịch của đơn đã xác nhận hoặc đang thuê, xét riêng từng ngày; món chia tồn kho theo size thì tính riêng từng size.
- Ai được ghi trước thì giữ chỗ: đơn đang chờ giữ lịch 2 giờ (mỗi khách tối đa 3 món đang giữ), hết giờ thì người khác đặt được, shop vẫn xác nhận được nếu còn trống. Khách đứng tại shop: trang quản trị, mục Đơn thuê, nút "Khách tại shop" để giữ 30 phút hoặc cho thuê luôn; các đơn này chặn lịch trên web ngay, không tính hoa hồng và không vào trang quản lý, đối soát.

## Kiểm tra code

```powershell
node test.mjs
node may-chu/test.mjs
```
