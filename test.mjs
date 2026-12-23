// Chạy: node test.mjs
import { createRequire } from "node:module";
import assert from "node:assert/strict";

const { norm, esc, parsePrice, safeImg, safeUrl, buildData, filterShops, filterItems, sortItems, interleave, rentalCost, typeImage, stockOf, stockText,
  safePhoto, parseEdits, readEdits, photosOf, applyEdits, parseQty, cleanReviews, ratingOf, parseReviews,
  parseSaved, storeSaved, sizeLabel } =
  createRequire(import.meta.url)("./app.js");

assert.equal(norm("Áo Dài Đỏ"), "ao dai do");

assert.equal(parsePrice(150000), 150000);
assert.equal(parsePrice("150.000"), 150000);
assert.equal(parsePrice("1.500.000đ"), 1500000);
assert.equal(parsePrice(""), null);
assert.equal(parsePrice("thỏa thuận"), null);

const SHOP_HEAD = ["Mã shop", "Tên shop", "Loại đồ", "Khu vực", "Địa chỉ", "Điện thoại", "Giá từ", "Website", "Điện thoại khác"];
const { shops, items, types } = buildData(
  [SHOP_HEAD,
    ["S1", "Tiệm Mây", "Áo dài, Vest, Áo dài", "Quận 1", "12 Lý Tự Trọng", "0901 000 111", 150000, "javascript:alert(1)", "0902, 0903"],
    ["S2", "Nhà Lam", "Váy cưới, Vest", "Quận 10", "1 Đường 3/2", "", "", "https://lam.vn/"],
    ["S3", "Kỷ Yếu Sài Gòn", "Cổ phục", "Quận 12", "1 Hà Huy Giáp", ""],
    ["S4", "Áo Dài Cô Ba", "Áo dài", "Quận 3", "5 Võ Văn Tần", "", "200.000"],
    ["S5", "Tốt Nghiệp Xanh", "Đồ tốt nghiệp", "Bình Thạnh", "20 Đinh Tiên Hoàng", ""],
    ["", ""]],
  [["Mã đồ", "Mã shop", "Tên đồ", "Loại", "Giá thuê/ngày", "Đơn vị giá", "Link"],
    ["D1", "S1", "Áo dài đỏ", "Áo dài", "150.000", "ngày", "https://may.vn/d1"],
    ["D2", "S1", "Vest xám", "Vest", 300000, "3 ngày", "data:text/html,x"],
    ["D3", "S2", "Đầm ảo ảnh kỷ yếu", "Váy cưới"],
    ["D4", "S1", "Áo dài trắng", "Áo dài", 100000],
    ["D5", "S4", "Áo dài lụa", "Áo dài", 200000],
    ["D6", "S9", "Không có shop", "Vest"], ["", "S1"]],
  [["Loại", "Ảnh"], ["Vest", "images/D22.jpg"], ["Áo dài", "javascript:x"]],
);
assert.equal(shops.length, 5);
assert.deepEqual(shops[0].types, ["Áo dài", "Vest"]); // nhiều loại, bỏ trùng
assert.deepEqual(shops[0].phones, ["0902", "0903"]);
assert.deepEqual([shops[0].website, shops[1].website], ["", "https://lam.vn/"]);
assert.deepEqual([shops[1].price, shops[3].price], [null, 200000]);
assert.deepEqual([shops[0].zalo, shops[0].intro], ["", ""]); // thiếu cột không bắt buộc
assert.deepEqual(items.map((i) => i.id), ["D1", "D2", "D3", "D4", "D5"]);
assert.deepEqual([items[2].price, items[2].unit, items[2].status, items[2].link, items[2].sizes], [null, "", "", "", []]);
assert.deepEqual([items[0].link, items[1].link], ["https://may.vn/d1", ""]);
assert.deepEqual(types.map((t) => t.name), ["Vest", "Áo dài", "Váy cưới", "Cổ phục", "Đồ tốt nghiệp"]);
assert.deepEqual(types.map((t) => t.img).slice(0, 2), ["images/D22.jpg", ""]);
assert.equal(buildData([SHOP_HEAD]).items.length, 0); // không có sheet SanPham, LoaiDo
assert.equal(buildData([SHOP_HEAD.slice(0, 6)], [["Mã đồ", "Mã shop", "Tên đồ", "Loại"]]).shops.length, 0);
assert.throws(() => buildData([SHOP_HEAD.filter((c) => c !== "Loại đồ")]), /thiếu cột: Loại đồ/);
assert.throws(() => buildData([SHOP_HEAD], [["Mã đồ", "Mã shop", "Tên đồ"], ["D1", "S1", "x"]]), /thiếu cột: Loại/);

const found = (f) => filterShops(shops, f).map((s) => s.id);
assert.deepEqual(found({}), ["S1", "S2", "S3", "S4", "S5"]);
assert.deepEqual(found({ q: "quận 1" }), ["S1"]); // không ra Quận 10, 12, số nhà 1
assert.deepEqual(found({ q: "q1" }), ["S1"]);
assert.deepEqual(found({ q: "Q.10" }), ["S2"]);
assert.deepEqual(found({ q: "1" }), ["S1"]); // số đứng riêng chỉ khớp khu vực
assert.deepEqual(found({ q: "áo cưới" }), ["S2"]);
assert.deepEqual(found({ q: "ao cuoi" }), ["S2"]);
assert.deepEqual(found({ q: "ky yeu" }), ["S3", "S5"]); // tên shop chứa cụm từ, hoặc đúng loại
assert.deepEqual(found({ q: "kỷ yếu sài gòn" }), ["S3"]);
assert.deepEqual(found({ q: "việt phục" }), ["S3"]);
assert.deepEqual(found({ q: "áo dài quận 3" }), ["S4"]);
assert.deepEqual(found({ q: "vest, quận 10" }), ["S2"]);
assert.deepEqual(found({ q: "mây" }), ["S1"]);
assert.deepEqual(found({ q: "may" }), ["S1"]);
assert.deepEqual(found({ q: "máy" }), []); // gõ có dấu thì phải đúng dấu
assert.deepEqual(found({ q: "vo van tan" }), ["S4"]);
assert.deepEqual(found({ type: "Vest" }), ["S1", "S2"]);
assert.deepEqual(found({ area: "Quận 1" }), ["S1"]);
assert.deepEqual(found({ priced: true }), ["S1", "S4"]);
assert.deepEqual(found({ type: "Áo dài", area: "Quận 3", priced: true }), ["S4"]);
assert.deepEqual(found({ type: "Vest", area: "Quận 10", priced: true }), []);

const ids = (f) => filterItems(items, f).map((i) => i.id);
assert.deepEqual(ids({}), ["D1", "D2", "D3", "D4", "D5"]);
assert.deepEqual(ids({ q: "áo cưới" }), ["D3"]);
assert.deepEqual(ids({ q: "kỷ yếu" }), ["D3"]); // tên món chứa cụm từ
assert.deepEqual(ids({ q: "ao dai quan 3" }), ["D5"]);
assert.deepEqual(ids({ q: "đỏ" }), ["D1"]);
assert.deepEqual(ids({ q: "đồ" }), []);
assert.deepEqual(ids({ q: "tiem may" }), ["D1", "D2", "D4"]);
assert.deepEqual(ids({ q: "ly tu trong" }), ["D1", "D2", "D4"]); // địa chỉ shop
assert.deepEqual(ids({ type: "Vest", area: "Quận 1" }), ["D2"]);
assert.deepEqual(ids({ type: "Váy cưới", priced: true }), []);

assert.deepEqual(sortItems(items, "asc").map((i) => i.id), ["D4", "D1", "D5", "D2", "D3"]);
assert.deepEqual(sortItems(items, "desc").map((i) => i.id), ["D2", "D5", "D1", "D4", "D3"]);
assert.deepEqual(interleave(items).map((i) => i.id), ["D1", "D3", "D5", "D2", "D4"]);

assert.equal(typeImage(shops[0], types).name, "Vest"); // Áo dài (loại đầu) không có ảnh
assert.equal(typeImage(shops[2], types), undefined);

for (const ok of ["http://a.vn", "https://a.vn/x?y=1"]) assert.equal(safeUrl(ok), ok);
for (const bad of ["", "javascript:alert(1)", "data:text/html,x", "images/x.jpg", "//a.vn", "https:x", "a.vn"]) {
  assert.equal(safeUrl(bad), "", bad);
}

assert.equal(esc(`<a href="x" o='y'>&`), "&lt;a href=&quot;x&quot; o=&#39;y&#39;&gt;&amp;");

assert.equal(safeImg("https://a.vn/x.jpg"), "https://a.vn/x.jpg");
assert.equal(safeImg("images/x.jpg"), "images/x.jpg");
for (const bad of ["", "javascript:alert(1)", "data:image/png,x", "http://a.vn/x", "//a.vn/x", "/\\a.vn/x", "/\t/a.vn/x", "https:x"]) {
  assert.equal(safeImg(bad), "", bad);
}

assert.deepEqual(rentalCost(150000, 500000, "2026-12-24", "2026-12-26"), { days: 3, rent: 450000, total: 950000 });
assert.equal(rentalCost(150000, 500000, "2026-12-31", "2026-12-31").days, 1);
assert.equal(rentalCost(150000, 500000, "2026-12-31", "2027-01-01").days, 2);
assert.equal(rentalCost(150000, 500000, "2026-12-26", "2026-12-24"), null);
assert.equal(rentalCost(150000, 500000, "", "2026-12-24"), null);
assert.equal(rentalCost(150000, 500000, "2026-02-31", "2026-03-05"), null);
assert.equal(rentalCost(null, 500000, "2026-12-24", "2026-12-24"), null);
assert.deepEqual(rentalCost(150000, null, "2026-12-24", "2026-12-26"), { days: 3, rent: 450000, total: 450000 });

assert.deepEqual(filterShops(shops, { q: "cho thuê vest" }), filterShops(shops, { q: "vest" })); // bỏ từ "cho thuê"
assert.ok(filterShops(shops, { q: "cho thuê vest" }).length);
// Tình trạng còn hàng
for (const s of ["Còn hàng", "còn đồ", "CÓ SẴN", "con hang", " Còn hàng "]) assert.equal(stockOf(s), "in", s);
for (const s of ["Hết hàng", "Đang cho thuê", "het hang"]) assert.equal(stockOf(s), "out", s);
for (const s of ["", undefined, "sắp về", "constructor"]) assert.equal(stockOf(s), "", String(s));
const stocked = buildData([SHOP_HEAD, ["S1", "Tiệm Mây", "Vest", "Quận 1"]],
  [["Mã đồ", "Mã shop", "Tên đồ", "Loại", "Tình trạng"],
    ["A", "S1", "a", "Vest", "Có sẵn"], ["B", "S1", "b", "Vest", "Hết hàng"],
    ["C", "S1", "c", "Vest", "Đang cho thuê"], ["D", "S1", "d", "Vest", ""], ["E", "S1", "e", "Vest", "Sắp về"]]).items;
assert.deepEqual(stocked.map((i) => i.stock), ["in", "out", "out", "", ""]);
assert.equal(stocked[0].status, "Có sẵn"); // giữ nguyên chữ đã gõ
assert.ok(!("rented" in stocked[2]));
assert.deepEqual(stocked.map(stockText), ["Còn hàng", "Hết hàng", "Đang cho thuê", "", ""]);
const byStock = (stock) => filterItems(stocked, { stock }).map((i) => i.id);
assert.deepEqual(byStock("in"), ["A"]);
assert.deepEqual(byStock("out"), ["B", "C"]);
assert.deepEqual(byStock(""), ["A", "B", "C", "D", "E"]);
// Số lượng
for (const [v, n] of [[0, 0], [3, 3], ["12", 12], [" 7 ", 7], [9999, 9999]]) assert.equal(parseQty(v), n, String(v));
for (const bad of [-1, 1.5, 10000, NaN, "", "  ", "-1", "1.5", "1.000", "ba", null, undefined, ["3"], true]) assert.equal(parseQty(bad), null, String(bad));
const counted = buildData([SHOP_HEAD, ["S1", "Tiệm Mây", "Vest", "Quận 1"]],
  [["Mã đồ", "Mã shop", "Tên đồ", "Loại", "Tình trạng", "Số lượng"],
    ["A", "S1", "a", "Vest", "Hết hàng", 3], ["B", "S1", "b", "Vest", "Còn hàng", 0],
    ["C", "S1", "c", "Vest", "Đang cho thuê", "0"], ["D", "S1", "d", "Vest", "Còn hàng", "nhiều"], ["E", "S1", "e", "Vest", "", ""]]).items;
assert.deepEqual(counted.map((i) => i.qty), [3, 0, 0, null, null]);
assert.deepEqual(counted.map((i) => i.stock), ["in", "out", "out", "in", ""]); // có số lượng thì số lượng quyết định
assert.deepEqual(counted.map(stockText), ["Còn 3", "Hết hàng", "Hết hàng", "Còn hàng", ""]);
// Thay đổi mẫu từ trang quản trị
const UP = "data:image/jpeg;base64,AAAA+/9=";
for (const ok of [UP, "data:image/png;base64,AA", "data:image/webp;base64,AA", "https://a.vn/x.jpg", "images/x.jpg"]) assert.equal(safePhoto(ok), ok);
for (const bad of ["javascript:alert(1)", "data:image/svg+xml;base64,AA", "data:text/html;base64,AA", 'data:image/png;base64,AA" onerror="x', "data:image/png,<svg>", "http://a.vn/x", 5, null, ["https://a.vn"]]) {
  assert.equal(safePhoto(bad), "", String(bad));
}
const base = [{ id: "A", img: "images/a.jpg", price: 100, status: "Có sẵn", stock: "in" }, { id: "constructor", img: "", price: null, status: "", stock: "" }];
const frozen = structuredClone(base);
const apply = (edit) => applyEdits(base, { v: 1, items: { A: edit } })[0];
assert.deepEqual(applyEdits(base, parseEdits(null)).map((i) => [i.photos, i.img, i.edited]), [[["images/a.jpg"], "images/a.jpg", undefined], [[], "", undefined]]);
const changed = apply({ photos: [{ src: UP, hidden: true }, { src: "https://a.vn/2.jpg" }, { src: "images/a.jpg", hidden: false }], price: 250000, status: "Hết hàng" });
assert.deepEqual(changed.photos, ["https://a.vn/2.jpg", "images/a.jpg"]); // bỏ ảnh ẩn, giữ thứ tự
assert.deepEqual([changed.img, changed.price, changed.status, changed.stock, changed.edited, changed.statusEdited], ["https://a.vn/2.jpg", 250000, "Hết hàng", "out", true, true]);
assert.deepEqual([apply({ photos: [] }).img, apply({ price: null }).price, apply({ status: "" }).stock], ["", null, ""]);
const qtyOf = (edit) => { const i = apply(edit); return [i.qty, i.stock, stockText(i), i.statusEdited]; };
assert.deepEqual(qtyOf({ qty: 3 }), [3, "in", "Còn 3", true]);
assert.deepEqual(qtyOf({ qty: 0 }), [0, "out", "Hết hàng", true]);
assert.deepEqual(qtyOf({ qty: 2, status: "Hết hàng" }), [2, "in", "Còn 2", true]);
assert.deepEqual(qtyOf({ qty: null }), [null, "in", "Còn hàng", true]); // xóa số lượng thì theo chữ tình trạng
assert.deepEqual(qtyOf({ status: "Đang cho thuê" }), [undefined, "out", "Đang cho thuê", true]); // kiểu sửa cũ
assert.deepEqual(qtyOf({ qty: null, status: "Hết hàng" }), [null, "out", "Hết hàng", true]);
assert.deepEqual(base, frozen); // không sửa món gốc
// Dữ liệu hỏng hoặc lạ: bỏ qua phần sai, không ném lỗi
for (const bad of [null, 5, "x", [], { photos: "x" }, { photos: [null, 5, { src: "javascript:alert(1)" }] }, { price: "1" }, { price: -1 }, { price: NaN }, { status: '<img onerror=alert(1)>' }, { status: 5 }, { qty: -1 }, { qty: 1.5 }, { qty: "3" }, { qty: 10000 }, { qty: NaN }]) {
  assert.deepEqual(apply(bad), { ...base[0], photos: ["images/a.jpg"] }, JSON.stringify(bad));
}
assert.deepEqual(apply({ photos: [{ src: UP }, { src: UP }, { src: "javascript:x" }] }).photos, [UP]);
assert.deepEqual(applyEdits(base, parseEdits('{"v":1,"items":{"ZZZ":{"price":1}}}'))[1].edited, undefined);
for (const raw of [null, "", "{", "null", "[]", '{"v":2,"items":{}}', '{"v":1,"items":[]}', '{"v":1}']) {
  assert.deepEqual(parseEdits(raw), { v: 1, items: {} }, String(raw));
  assert.equal(applyEdits(base, parseEdits(raw)).length, 2);
}
assert.deepEqual(applyEdits(base, null)[0].photos, ["images/a.jpg"]);
assert.deepEqual(photosOf(base[0], { photos: [{ src: UP, hidden: true }] }), [{ src: UP, hidden: true }]); // trang quản trị thấy cả ảnh ẩn
// Đánh giá
const good = { shop: "S1", stars: 4, text: " Đẹp " };
assert.deepEqual(cleanReviews([good]), [{ id: "r0", shop: "S1", item: "", stars: 4, name: "Khách", text: "Đẹp", date: "" }]);
for (const bad of [null, undefined, 5, "x", {}, [null, 5, "x", [], { ...good, stars: 0 }, { ...good, stars: 6 }, { ...good, stars: 4.5 }, { ...good, stars: "4" },
  { ...good, text: "  " }, { ...good, shop: "" }, { ...good, text: { toString: 1, valueOf: 1 } }]]) assert.deepEqual(cleanReviews(bad), []);
const long = cleanReviews([{ ...good, name: "a".repeat(100), text: "b".repeat(700) }])[0];
assert.deepEqual([long.name.length, long.text.length], [60, 600]);
assert.deepEqual(ratingOf([]), { count: 0, avg: null });
assert.deepEqual(ratingOf([{ stars: 5 }, { stars: 4 }, { stars: 4 }]), { count: 3, avg: 4.3 });
const REVIEW_HEAD = ["Mã shop", "Mã đồ", "Số sao", "Người viết", "Nội dung", "Ngày"];
const rated = buildData([SHOP_HEAD, ["S1", "Tiệm Mây", "Vest", "Quận 1"]], [], [],
  [REVIEW_HEAD, ["S1", "A", 5, "Lan", "Tốt", 46379], ["S1", "", "4", "", "Ổn", "01/12/2026"], ["S9", "", 5, "", "lạ", ""], ["S1", "", "", "", "thiếu sao", ""]]).reviews;
assert.deepEqual(rated.map((r) => [r.item, r.stars, r.name, r.date]), [["A", 5, "Lan", "23/12/2026"], ["", 4, "Khách", "01/12/2026"]]);
assert.deepEqual(buildData([SHOP_HEAD], [], [], [REVIEW_HEAD]).reviews, []);
assert.deepEqual(buildData([SHOP_HEAD]).reviews, []);
assert.equal(parseReviews(JSON.stringify({ v: 1, reviews: [good] }))[0].local, true);
for (const raw of [null, "", "{", "[]", '{"v":2,"reviews":[]}', '{"v":1}']) assert.deepEqual(parseReviews(raw), [], String(raw));
// Món đã lưu
assert.deepEqual(parseSaved('{"v":1,"ids":["A","B","A",5,null,{}]}'), ["A", "B"]);
for (const raw of [null, "", "{", "null", "[]", '["A"]', '{"v":2,"ids":["A"]}', '{"v":1,"ids":"A"}', '{"v":1}']) assert.deepEqual(parseSaved(raw), [], String(raw));
const sized = (...sizes) => sizeLabel({ sizes, shop: { area: "Quận 1" } });
assert.deepEqual([sized(), sized("S", "M", "L"), sized("S", "M", "L", "XL")], ["Quận 1", "S, M, L", "Nhiều size"]);
// Trình duyệt chặn localStorage
Object.defineProperty(globalThis, "localStorage", { configurable: true, get() { throw new Error("SecurityError"); } });
assert.deepEqual(readEdits(), { v: 1, items: {} });
assert.equal(storeSaved("A", true), null);
console.log("OK: tất cả kiểm tra đều đạt");
