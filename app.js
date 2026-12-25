// ID của Google Sheet (đoạn nằm giữa /d/ và /edit trên đường dẫn). Để trống = dùng file Excel trong thư mục data.
// Sheet phải được chia sẻ "Bất kỳ ai có đường liên kết" thì trang mới đọc được.
const SHEET_ID = "";
// File Excel dự phòng, đường dẫn tương đối để chạy được trên GitHub Pages.
const LOCAL_FILE = "./data/shops.xlsx";

const SITE = "Outfit Hub";
const PAGE_SIZE = 12;
// Mã đồ hiện ở mục "Xem thử vài món", theo thứ tự. Mã không còn, chưa có giá hoặc hết hàng thì tự bỏ qua.
const FEATURED = ["D089", "D102", "D065", "D245", "D041", "D068", "D118", "D040", "D112", "D094", "D049", "D072", "D057"];
// Slide đầu trang chủ, theo thứ tự. img trống = ảnh chính của món; nen là màu nền lấy từ phông ảnh; pos là object-position.
// Không dùng dấu chấm phẩy trong hằng này (test.mjs đọc cả khối).
const SLIDES = [
  { id: "D075", ten: "Áo Tết", tieuDe: ["Thuê áo Tết,", "khỏi mua mới"], img: "", nen: "linear-gradient(#321218, #2a0e13 55%, #1c090d)", chu: "#fff", pos: "50% 25%" },
  { id: "D069", ten: "Chụp ảnh", tieuDe: ["Áo dài cho", "buổi chụp ảnh"], img: "", nen: "linear-gradient(#94572f, #86492a 55%, #6c381d)", chu: "#fff", pos: "50% 0%" },
  { id: "D330", ten: "Dự tiệc", tieuDe: ["Đầm đi tiệc,", "mặc rồi trả"], img: "", nen: "linear-gradient(#c6cace, #c1c6cb 55%, #cdd2d5)", chu: "#12302f", pos: "50% 12%" },
];
// Cột bắt buộc và cột không bắt buộc (thiếu thì coi như để trống).
const SHOP_COLUMNS = ["Mã shop", "Tên shop", "Loại đồ", "Khu vực", "Địa chỉ", "Điện thoại"];
const SHOP_OPTIONAL = ["Điện thoại khác", "Zalo", "Giờ mở cửa", "Giá từ", "Ghi chú giá", "Website", "Facebook", "Nguồn", "Loại nguồn", "Ngày kiểm tra", "Giới thiệu"];
const ITEM_COLUMNS = ["Mã đồ", "Mã shop", "Tên đồ", "Loại"];
const ITEM_OPTIONAL = ["Dịp", "Size", "Màu", "Giá thuê/ngày", "Đơn vị giá", "Tiền cọc", "Tình trạng", "Ảnh", "Mô tả", "Link", "Số lượng"];
const REVIEW_OPTIONAL = ["Mã đồ", "Số sao", "Người viết", "Nội dung", "Ngày"];
// Cách khách hay gõ → loại đồ. Viết không dấu vì so khớp bỏ qua dấu.
const ALIASES = Object.entries({
  "Áo dài": "ao dai",
  "Váy cưới": "vay cuoi, ao cuoi, dam cuoi, soire",
  "Đồ tốt nghiệp": "do tot nghiep, ky yeu, tot nghiep, cu nhan",
  "Vest": "vest, suit, veston, comple, tuxedo",
  "Cổ phục": "co phuc, viet phuc, co trang, han phuc, nhat binh, ao tac",
  "Cosplay": "cosplay, hoa trang, halloween, noel",
  "Đầm dạ hội": "dam da hoi, da hoi, dam tiec, vay du tiec, dam du tiec, prom",
  "Biểu diễn": "bieu dien, mua, van nghe",
  "Hanbok & Kimono": "hanbok & kimono, hanbok, kimono, yukata",
}).flatMap(([type, phrases]) => phrases.split(", ").map((phrase) => [phrase, type]))
  .sort((a, b) => b[0].length - a[0].length);

/* ---------- Hàm thuần (test.mjs kiểm tra) ---------- */

// Chữ trong cột "Tình trạng" → "in" (còn), "out" (hết), "" (không biết).
const STOCK = new Map([["con hang", "in"], ["con do", "in"], ["co san", "in"], ["het hang", "out"], ["dang cho thue", "out"]]);

const clean = (v) => String(v ?? "").normalize("NFC").trim();
// Tên loại đồ để đọc: "Hanbok & Kimono" hiện là "Hanbok và kimono"; giá trị lọc và địa chỉ giữ nguyên.
const spoken = (name) => name.replace(/ & (.)/, (_, c) => ` và ${c.toLocaleLowerCase("vi")}`);

const norm = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[đĐ]/g, "d").toLowerCase().trim();

const stockOf = (s) => STOCK.get(norm(s)) || "";
// Số lượng: số nguyên 0..9999 (số hoặc chuỗi toàn chữ số); còn lại là null (chưa nhập).
function parseQty(v) {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v.trim()) ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 0 && n <= 9999 ? n : null;
}

// Có số lượng thì số lượng quyết định còn hay hết; không có thì theo chữ "Tình trạng".
const stockFor = (qty, status) => (qty == null ? stockOf(status) : qty > 0 ? "in" : "out");

// "" = không biết, trang không hiện gì.
// Mọi cái của món đang được khách thuê (i.out đơn đang thuê; chưa nhập số lượng coi như 1). Số lượng 0 là hết hàng, không tính là đang thuê.
const rented = (i) => i.qty !== 0 && i.out > 0 && i.out >= (i.qty ?? 1);

const stockText = (i) => (rented(i) ? "Đang cho thuê"
  : i.qty > 0 ? `Còn ${i.qty - (i.out || 0)}`
  : i.stock === "in" ? "Còn hàng"
  : i.stock !== "out" ? ""
  : i.qty == null && norm(i.status) === "dang cho thue" ? "Đang cho thuê" : "Hết hàng");

const esc = (s) => String(s ?? "").replace(/[&<>"']/g,
  (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function parsePrice(v) {
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? v : null;
  const s = clean(v).replace(/\s|đ$|vnđ$|vnd$/gi, "");
  return /^(\d+|\d{1,3}([.,]\d{3})+)$/.test(s) ? Number(s.replace(/[.,]/g, "")) : null;
}

// Chỉ nhận https:// hoặc đường dẫn tương đối; còn lại trả "" để hiện ảnh thay thế.
function safeImg(url) {
  const s = clean(url);
  if (/^https:\/\//i.test(s)) return s;
  if (!s || /^[a-z][a-z0-9+.-]*:/i.test(s) || s.startsWith("//")) return "";
  try {
    return new URL(s, "https://local.invalid/").host === "local.invalid" ? s : "";
  } catch {
    return "";
  }
}

// Chỉ nhận đường dẫn http(s) đầy đủ; còn lại trả "".
function safeUrl(url) {
  const s = clean(url);
  if (!/^https?:\/\//i.test(s)) return "";
  try {
    new URL(s);
    return s;
  } catch {
    return "";
  }
}

// rows: mảng 2 chiều, dòng đầu là tiêu đề. Dòng không có mã (cột đầu) bị bỏ qua.
function toRecords(rows, columns, sheet, optional = []) {
  const header = (rows[0] || []).map(clean);
  const missing = columns.filter((c) => !header.includes(c));
  if (missing.length) throw new Error(`Sheet "${sheet}" thiếu cột: ${missing.join(", ")}`);
  return rows.slice(1)
    .map((row) => Object.fromEntries([...columns, ...optional].map((c) => {
      const v = row[header.indexOf(c)];
      return [c, typeof v === "number" ? v : clean(v)];
    })))
    .filter((r) => clean(r[columns[0]]));
}

const list = (s) => clean(s).split(",").map((x) => x.trim()).filter(Boolean);

function buildData(shopRows, itemRows = [], typeRows = [], reviewRows = []) {
  const shops = toRecords(shopRows, SHOP_COLUMNS, "Shop", SHOP_OPTIONAL).map((r) => ({
    id: clean(r["Mã shop"]), name: clean(r["Tên shop"]), types: [...new Set(list(r["Loại đồ"]))],
    area: clean(r["Khu vực"]), address: clean(r["Địa chỉ"]),
    phone: clean(r["Điện thoại"]), phones: list(r["Điện thoại khác"]), zalo: clean(r["Zalo"]),
    hours: clean(r["Giờ mở cửa"]), price: parsePrice(r["Giá từ"]), priceNote: clean(r["Ghi chú giá"]),
    website: safeUrl(r["Website"]), facebook: safeUrl(r["Facebook"]), source: safeUrl(r["Nguồn"]),
    sourceKind: clean(r["Loại nguồn"]), checked: clean(r["Ngày kiểm tra"]), intro: clean(r["Giới thiệu"]),
  }));
  const byId = new Map(shops.map((s) => [s.id, s]));
  const items = [];
  for (const r of itemRows.length ? toRecords(itemRows, ITEM_COLUMNS, "SanPham", ITEM_OPTIONAL) : []) {
    const shop = byId.get(clean(r["Mã shop"]));
    if (!shop) {
      console.warn(`Bỏ qua món ${r["Mã đồ"]}: không có shop "${r["Mã shop"]}"`);
      continue;
    }
    items.push({
      id: clean(r["Mã đồ"]), shop, name: clean(r["Tên đồ"]), type: clean(r["Loại"]),
      occasions: list(r["Dịp"]), sizes: list(r["Size"]), color: clean(r["Màu"]),
      price: parsePrice(r["Giá thuê/ngày"]), unit: clean(r["Đơn vị giá"]) || "ngày", deposit: parsePrice(r["Tiền cọc"]),
      status: clean(r["Tình trạng"]), qty: parseQty(r["Số lượng"]), stock: stockFor(parseQty(r["Số lượng"]), r["Tình trạng"]),
      img: safeImg(r["Ảnh"]), desc: clean(r["Mô tả"]), link: safeUrl(r["Link"]),
    });
  }
  const types = (typeRows.length ? toRecords(typeRows, ["Loại"], "LoaiDo", ["Ảnh"]) : [])
    .map((r) => ({ name: clean(r["Loại"]), img: safeImg(r["Ảnh"]) }));
  // Loại có ở shop mà thiếu trong sheet LoaiDo thì thêm vào cuối, dùng ảnh thay thế.
  for (const name of new Set(shops.flatMap((s) => s.types))) {
    if (!types.some((t) => t.name === name)) types.push({ name, img: "" });
  }
  const rows = reviewRows.length ? toRecords(reviewRows, ["Mã shop"], "DanhGia", REVIEW_OPTIONAL) : [];
  const reviews = cleanReviews(rows.map((r, n) => ({
    id: `s${n}`, shop: r["Mã shop"], item: r["Mã đồ"], stars: parseQty(r["Số sao"]),
    name: r["Người viết"], text: r["Nội dung"], date: sheetDate(r["Ngày"]),
  }))).filter((r) => {
    if (byId.has(r.shop)) return true;
    console.warn(`Bỏ qua một đánh giá: không có shop "${r.shop}"`);
    return false;
  });
  return { shops, items, types, reviews };
}

// Loại đầu tiên của shop có ảnh trong sheet LoaiDo, dùng làm ảnh minh họa khi shop chưa có ảnh món đồ.
const typeImage = (shop, types) => shop.types.map((name) => types.find((t) => t.name === name)).find((t) => t?.img);

// Ảnh cho banner: Haravan có bản "_master" lớn hơn "_grande"; WordPress thì bỏ đuôi cỡ "-768x1152" để lấy ảnh gốc.
const bigger = (src) => src.replace(/_grande(?=\.\w+(\?|$))/, "_master")
  .replace(/(\/wp-content\/uploads\/.*)-\d+x\d+(?=\.\w+(\?|$))/, "$1");

// Đọc ô tìm kiếm thành quận, cụm từ chỉ loại đồ và các từ còn lại.
function parseQuery(q) {
  // text giữ dấu, plain bỏ dấu; hai chuỗi dài bằng nhau nên cắt cùng một đoạn được.
  let text = clean(q).toLowerCase().replace(/\s+/g, " "), plain = norm(text);
  const take = (re, use) => {
    for (const m of [...plain.matchAll(re)]) {
      const cut = (s) => s.slice(0, m.index) + " ".repeat(m[0].length) + s.slice(m.index + m[0].length);
      text = cut(text);
      plain = cut(plain);
      use(m);
    }
  };
  const districts = [], phrases = [];
  // "thuê vest", "shop cho thuê áo dài": bỏ các từ ai cũng gõ nhưng không giúp lọc.
  take(/(?<![a-z0-9])(?:cho thue|can thue|thue|shop|tiem|cua hang|tphcm|tp\.? ?hcm)(?![a-z0-9])/g, () => {});
  take(/(?<![a-z0-9])(?:quan|q)\.?\s*(\d+)(?![a-z0-9])/g, (m) => districts.push("quan " + Number(m[1])));
  for (const [phrase, type] of ALIASES) {
    take(new RegExp(`(?<![a-z0-9])${phrase}(?![a-z0-9])`, "g"), () => phrases.push([phrase, type]));
  }
  const words = text.split(/[\s,;]+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
  return { districts, phrases, words };
}

// parts: chữ để so từng từ; name: tên mà chứa cụm từ thì cũng tính là khớp loại.
function matches({ districts, phrases, words }, { parts, name, types, area }) {
  const all = clean(parts.join(" ")).toLowerCase(), bare = norm(all);
  const plainName = norm(name), plainArea = norm(area);
  return districts.every((d) => plainArea === d)
    && phrases.every(([phrase, type]) => types.includes(type) || plainName.includes(phrase))
    // Số đứng riêng chỉ khớp khu vực ("1" không ra Quận 10 hay số nhà).
    // Gõ có dấu thì khớp đúng dấu ("đỏ" không ra "đồ"), gõ không dấu thì bỏ qua dấu.
    && words.every((w) => (/^\d+$/.test(w) ? plainArea.split(" ").includes(w) : (w === norm(w) ? bare : all).includes(w)));
}

// Tất cả điều kiện đều phải đúng; giữ nguyên thứ tự trong file.
function filterShops(shops, { q, type, area, priced } = {}) {
  const query = parseQuery(q);
  return shops.filter((s) => (!type || s.types.includes(type))
    && (!area || s.area === area)
    && (!priced || s.price !== null)
    && matches(query, { parts: [s.name, ...s.types, s.area, s.address], name: s.name, types: s.types, area: s.area }));
}

function filterItems(items, { q, type, area, priced, stock } = {}) {
  const query = parseQuery(q);
  return items.filter((i) => (!type || i.type === type)
    && (!area || i.shop.area === area)
    && (!priced || i.price !== null)
    && (!stock || i.stock === stock)
    && matches(query, { parts: [i.name, i.type, i.shop.name, i.shop.area, i.shop.address], name: i.name, types: [i.type], area: i.shop.area }));
}

// Món chưa có giá luôn nằm cuối.
function sortItems(items, sort) {
  if (sort !== "asc" && sort !== "desc") return [...items];
  const dir = sort === "asc" ? 1 : -1;
  return [...items].sort((a, b) =>
    (a.price === null) - (b.price === null) || dir * (a.price - b.price));
}

// Xếp xen kẽ từng shop một món, để một shop không chiếm hết màn hình đầu.
function interleave(items) {
  const turn = new Map();
  return items.map((item) => {
    const n = turn.get(item.shop) || 0;
    turn.set(item.shop, n + 1);
    return { item, n };
  }).sort((a, b) => a.n - b.n).map((x) => x.item);
}

// Danh sách khi chưa lọc, chưa sắp xếp: món trong lead theo đúng thứ tự đó, phần còn lại xen kẽ giữa các shop.
function defaultOrder(items, lead) {
  const first = [...new Set(lead)].map((id) => items.find((i) => i.id === id)).filter(Boolean);
  return [...first, ...interleave(items.filter((i) => !first.includes(i)))];
}

// from, to dạng yyyy-mm-dd; tính cả ngày nhận và ngày trả. Chưa biết tiền cọc thì total chỉ gồm tiền thuê.
function rentalCost(price, deposit, from, to, unit = "ngày") {
  const utc = (s) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
    const t = m ? Date.UTC(m[1], m[2] - 1, m[3]) : NaN;
    // Ngày không tồn tại (31/02) bị Date.UTC đẩy sang tháng sau nên phải loại.
    return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== s ? NaN : t;
  };
  const days = (utc(to) - utc(from)) / 86400000 + 1;
  if (price === null || !(days >= 1)) return null;
  const rent = tienThueTam(price, unit, days);
  return { days, rent, total: rent === null ? null : rent + (deposit ?? 0) };
}

/* ---------- Phần shop sửa trên máy chủ ---------- */

const isRecord = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// Ảnh máy chủ trả về: ảnh tải lên ("anh:<mã>") hoặc đường dẫn qua được safeImg.
const safePhoto = (src) => (typeof src !== "string" ? "" : /^anh:[0-9a-f]{32}$/i.test(src) ? src : safeImg(src));

// Trình duyệt có thể chặn localStorage.
function readRaw(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

// Mọi ảnh của món, kể cả ảnh đang ẩn. null = phần sửa ảnh không dùng được.
function editedPhotos(list) {
  if (!Array.isArray(list)) return null;
  const photos = new Map();
  for (const p of list) {
    const src = isRecord(p) ? safePhoto(p.src) : "";
    if (src && !photos.has(src)) photos.set(src, { src, hidden: p.hidden === true });
  }
  return photos.size || !list.length ? [...photos.values()] : null;
}

const photosOf = (item, edit) => editedPhotos(edit?.anh) || (item.img ? [{ src: item.img, hidden: false }] : []);

// Số đo cm: "84", "84-88" → "84", "84–88"; trống → ""; sai → null. Cân nặng (kg = true) từ 3, số đo từ 30.
// Cùng luật với soDoGui() ở máy chủ.
function measure(v, kg) {
  const s = String(v).trim();
  if (!s) return "";
  const m = /^(\d{1,3}(?:[.,]\d{1,2})?)(?:\s*[-–]\s*(\d{1,3}(?:[.,]\d{1,2})?))?$/.exec(s);
  const n = m ? m.slice(1).filter(Boolean).map((x) => Number(x.replace(",", "."))) : [];
  if (!n.length || n.some((x) => x < (kg === true ? 3 : 30) || x > 200) || n[0] > n.at(-1)) return null;
  return n.map((x) => String(x).replace(".", ",")).join("–");
}

// Các dòng size [["M",2,"84–88","66","90"]] (số bộ null, số đo "" = chưa ghi); không đúng dạng thì null.
// Có thể thêm 2 ô sau mông: chiều cao (cm), cân nặng (kg).
function sizeRows(v) {
  const ok = Array.isArray(v) && v.length > 0 && v.length <= 20 && v.every((c) => Array.isArray(c) && (c.length === 5 || c.length === 7)
    && typeof c[0] === "string" && c[0] !== "" && c[0] === c[0].trim() && c[0].length <= 30 && !c[0].includes(",")
    && (c[1] === null || (Number.isInteger(c[1]) && c[1] >= 0 && c[1] <= 9999))
    && c.slice(2).every((x, i) => typeof x === "string" && measure(x, i === 4) !== null));
  return ok && new Set(v.map((c) => c[0])).size === v.length && v.reduce((t, c) => t + c[1], 0) <= 9999 ? v : null;
}

// Món gốc trong file + phần shop sửa ({gia, soLuong, anh, size}) → bản đang hiện. Phần sai kiểu bị bỏ qua.
// size là chữ "S, M" hoặc các dòng như trên; dangThueSize là size của từng đơn đang thuê.
function withEdit(item, edit, dangThue, dangThueSize) {
  const e = isRecord(edit) ? edit : {};
  const out = Number.isInteger(dangThue) && dangThue > 0 ? dangThue : 0; // số đơn đang thuê
  const price = e.gia === null || (Number.isFinite(e.gia) && e.gia >= 0) ? e.gia : item.price;
  const deposit = e.coc === null || (Number.isFinite(e.coc) && e.coc >= 0) ? e.coc : item.deposit;
  const rows = sizeRows(e.size);
  const rentedSizes = Array.isArray(dangThueSize) ? dangThueSize : [];
  const soDo = rows && rows.map(([size, qty, bust, waist, hip, cao = "", nang = ""]) => ({ size, qty, bust, waist, hip, cao, nang }));
  // Kho theo size chỉ có khi mọi dòng đều ghi số bộ; thiếu một dòng thì tính theo tổng số lượng.
  const kho = rows && rows.every((c) => c[1] !== null)
    ? rows.map(([size, n]) => ({ size, qty: n, out: rentedSizes.filter((s) => s === size).length })) : null;
  const qty = kho ? kho.reduce((t, k) => t + k.qty, 0)
    : e.soLuong === null || (typeof e.soLuong === "number" && parseQty(e.soLuong) !== null) ? e.soLuong : item.qty;
  const sizes = rows ? rows.map((c) => c[0]) : e.size === null ? [] : typeof e.size === "string" ? list(e.size) : item.sizes;
  const all = photosOf(item, e);
  const photos = all.filter((p) => !p.hidden).map((p) => p.src);
  return {
    ...item, price, deposit, qty, sizes, soDo, kho, out, stock: rented({ qty, out }) ? "out" : stockFor(qty, item.status), photos, img: photos[0] || "",
    qtyEdited: qty !== item.qty || Boolean(kho),
    edited: Boolean(rows) || price !== item.price || deposit !== item.deposit || qty !== item.qty || JSON.stringify(sizes) !== JSON.stringify(item.sizes) || JSON.stringify(all) !== JSON.stringify(photosOf(item)),
  };
}

/* ---------- Đơn thuê ---------- */

const STATUS = { cho: "Chờ shop xác nhận", "xac-nhan": "Đã xác nhận", "dang-thue": "Đang thuê", "tu-choi": "Shop từ chối", huy: "Bạn đã hủy", "da-tra": "Đã trả đồ" };

// Hôm nay theo giờ Việt Nam (máy chủ cũng tính vậy), dạng yyyy-mm-dd.
const todayVN = (now = new Date()) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }).format(now);
const addDays = (day, n) => new Date(Date.parse(day + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const showDay = (d) => String(d ?? "").split("-").reverse().join("/");

// Cùng luật với máy chủ: từ hôm nay, tối đa 30 ngày, ngày trả trong vòng 180 ngày. Trả {days} hoặc {error}.
function checkDates(from, to, today) {
  if (!from || !to) return { error: "Chọn ngày nhận và ngày trả." };
  if (from < today || to < today) return { error: "Ngày nhận và ngày trả không được trước hôm nay." };
  if (to < from) return { error: "Ngày trả phải từ ngày nhận trở đi." };
  const days = (Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86400000 + 1;
  if (!(days >= 1)) return { error: "Chọn ngày nhận và ngày trả." };
  if (days > 30) return { error: "Mỗi lần thuê tối đa 30 ngày." };
  if (to > addDays(today, 180)) return { error: "Chỉ đặt được trong vòng 180 ngày tới." };
  return { days };
}

/* ---------- Lịch đặt ---------- */

// Số cái còn đặt được trong một ngày, cùng luật với kiemKho() ở máy chủ. ranges: [[từ, đến, size?]] của đơn đang giữ.
// Chưa chọn size mà món chia kho theo size: size còn nhiều nhất.
function freeOn(item, ranges, day, size) {
  const on = (Array.isArray(ranges) ? ranges : []).filter((r) => Array.isArray(r) && r[0] <= day && day <= r[1]);
  const of = (s) => on.filter((r) => r[2] === s).length;
  const total = (item.kho || []).reduce((t, k) => t - Math.max(of(k.size) - k.qty, 0), on.length);
  let left = (item.qty ?? 1) - total;
  if (item.kho) {
    const rooms = item.kho.filter((k) => (size ? k.size === size : k.qty > 0)).map((k) => k.qty - of(k.size));
    if (rooms.length || !size) left = Math.min(left, Math.max(0, ...rooms));
  }
  return Math.max(left, 0);
}

// Bấm một ngày trên lịch → {from, to, note}; full(ngày): không còn đồ; held(ngày): lời báo nếu chỉ vì đang có người giữ chỗ.
function pickDay(from, to, day, full, held = () => "") {
  const short = showDay(day).slice(0, 5);
  if (full(day)) return { from, to, note: held(day) || `Ngày ${short} đã có người thuê, chọn ngày khác.` };
  if (!from || to || day < from) return { from: day, to: "", note: "" };
  let why = day >= addDays(from, 30) ? "Mỗi lần thuê tối đa 30 ngày" : "";
  for (let d = from; !why && d < day; d = addDays(d, 1)) if (full(d)) why = held(d) ? "Ở giữa có ngày đang có người giữ chỗ" : "Ở giữa có ngày đã hết đồ";
  return why ? { from: day, to: "", note: `${why}, chọn lại từ ${short}.` } : { from, to: day, note: "" };
}

/* ---------- Giữ chỗ tạm ---------- */

// Chỗ giữ còn hạn trong danhMuc.giu ([[từ, đến, size, hết giữ ms]]); quá giờ hay dữ liệu lạ thì bỏ.
const liveHolds = (holds, now = Date.now()) => (Array.isArray(holds) ? holds : []).filter((r) => Array.isArray(r) && Number.isFinite(r[3]) && r[3] > now);
// Mốc sớm nhất mà ngày đó lại còn đồ khi các chỗ giữ lần lượt hết hạn.
const freeAgain = (item, ranges, holds, day, size) => holds.map((r) => r[3]).sort((a, b) => a - b)
  .find((t) => freeOn(item, [...(Array.isArray(ranges) ? ranges : []), ...holds.filter((r) => r[3] > t)], day, size) > 0);
// "15:30" theo giờ Việt Nam, khác hôm nay thì kèm ngày.
function showUntil(ms, now = Date.now()) {
  const time = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" }).format(ms);
  const day = todayVN(new Date(ms));
  return day === todayVN(new Date(now)) ? time : `${time} ngày ${showDay(day).slice(0, 5)}`;
}
const holding = (d, now = Date.now()) => d.trangThai === "cho" && d.giuDen > now;
// Câu báo cho khách về đơn đang chờ; máy chủ bản cũ không gửi giuDen.
const holdText = (d, now = Date.now()) => (d.trangThai !== "cho" || !Number.isFinite(d.giuDen) ? ""
  : holding(d, now) ? `Món được giữ cho bạn tới ${showUntil(d.giuDen, now)}, chờ shop xác nhận.`
  : "Đã hết giờ giữ chỗ. Đơn vẫn chờ shop, nhưng người khác có thể đặt trước.");

/* ---------- Món đã lưu (chỉ trên trình duyệt này) ---------- */

const SAVED_KEY = "tdc-da-luu";

// Hỏng hoặc không đúng định dạng thì coi như chưa lưu gì.
function parseSaved(raw) {
  try {
    const data = JSON.parse(raw);
    if (data?.v === 1 && Array.isArray(data.ids)) return [...new Set(data.ids.filter((id) => typeof id === "string"))];
  } catch { /* JSON hỏng */ }
  return [];
}

// Đọc lại bản đã lưu rồi ghi. Trả null khi trình duyệt chặn hoặc đầy bộ nhớ.
function storeSaved(id, on) {
  try {
    const ids = new Set(parseSaved(localStorage.getItem(SAVED_KEY)));
    if (on) ids.add(id);
    else ids.delete(id);
    localStorage.setItem(SAVED_KEY, JSON.stringify({ v: 1, ids: [...ids] }));
    return ids;
  } catch (err) {
    console.warn("Không lưu được món:", err);
    return null;
  }
}

/* ---------- Món vừa xem (chỉ trên trình duyệt này) ---------- */

const VIEWED_KEY = "tdc-vua-xem"; // cùng dạng với SAVED_KEY, đọc bằng parseSaved, mới nhất đứng trước

const viewedAfter = (ids, id) => [id, ...ids.filter((x) => x !== id)].slice(0, 12);
// Tối đa 4 món để hiện; bỏ mã không còn trong danh mục và các món trong skip.
const viewedRow = (ids, items, skip) => ids.map((id) => items.find((i) => i.id === id)).filter((i) => i && !skip.includes(i)).slice(0, 4);

// Trình duyệt chặn hoặc đầy bộ nhớ thì thôi, trang món vẫn chạy.
function storeViewed(ids) {
  try {
    localStorage.setItem(VIEWED_KEY, JSON.stringify({ v: 1, ids }));
  } catch { /* không lưu được */ }
}

// Dòng cuối thẻ món: size, quá ba size thì gộp; không có size thì hiện khu vực.
const sizeLabel = (i) => (i.sizes.length > 3 ? "Nhiều size" : i.sizes.join(", ") || i.shop.area);

/* ---------- Đánh giá ---------- */

// Ngày trong sheet: chữ dd/mm/yyyy, hoặc số thứ tự ngày của Excel.
const sheetDate = (v) => (typeof v !== "number" ? clean(v) : v > 0 && v < 2958466
  ? new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000).toISOString().slice(0, 10).split("-").reverse().join("/") : "");

// Bỏ bản ghi hỏng, không bao giờ ném lỗi.
function cleanReviews(list) {
  if (!Array.isArray(list)) return [];
  const field = (v) => (typeof v === "string" || typeof v === "number" ? clean(v) : "");
  return list.flatMap((r, n) => {
    if (!isRecord(r)) return [];
    const shop = field(r.shop), text = field(r.text).slice(0, 600);
    if (!Number.isInteger(r.stars) || r.stars < 1 || r.stars > 5 || !shop || !text) return [];
    return [{ id: field(r.id) || `r${n}`, shop, item: field(r.item), stars: r.stars,
      name: field(r.name).slice(0, 60) || "Khách", text, date: field(r.date) }];
  });
}

// Đánh giá máy chủ ("do:<mã đồ>" hoặc "shop:<mã shop>") → dạng trang đang dùng.
function serverReviews(list, items) {
  return cleanReviews((Array.isArray(list) ? list : []).map((r) => {
    const [kind, id] = String(r?.doiTuong).split(":");
    const item = kind === "do" ? items.find((i) => i.id === id) : null;
    return { id: r?.ma, shop: kind === "shop" ? id : item?.shop.id, item: item?.id, stars: r?.soSao,
      name: r?.ten, text: r?.noiDung, date: showDay(r?.ngay) };
  }));
}

function ratingOf(reviews) {
  const count = reviews.length;
  return { count, avg: count ? Math.round((reviews.reduce((sum, r) => sum + r.stars, 0) / count) * 10) / 10 : null };
}

/* ---------- Dùng chung cho index.html và quan-tri.html ---------- */

const $ = (sel, root = document) => root.querySelector(sel);
// Thông báo nổi: loai "ok" (xanh lá), "loi" (đỏ), bỏ trống là trung tính.
function notice(el, text, loai = "") {
  el.textContent = text;
  el.closest(".toast").dataset.loai = text ? loai : "";
}
const money = (n) => n.toLocaleString("vi-VN") + "đ";
const depositText = (d) => d === 0 ? "Không cần cọc" : money(d); // d là số, chưa biết thì người gọi tự xử lý
const PLACEHOLDER = "data:image/svg+xml," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400"><path fill="#F3F8F7" d="M0 0h300v400H0z"/><path fill="none" stroke="#12302F" stroke-opacity=".45" stroke-width="4" stroke-linecap="round" d="M150 190v-12c0-6 12-8 12-18a12 12 0 0 0-24 0M150 190l-70 40q-8 8 4 8h132q12 0 4-8z"/></svg>');
const pageMessage = (title, body) => `<div class="wrap message"><h1>${title}</h1><p>${body}</p></div>`;

// Ảnh lỗi → ảnh thay thế (sự kiện error không nổi bọt nên bắt ở pha capture).
if (typeof document !== "undefined") {
  document.addEventListener("error", (e) => {
    if (e.target.tagName === "IMG" && e.target.src !== PLACEHOLDER) e.target.src = PLACEHOLDER;
  }, true);
}

/* --- Nạp dữ liệu --- */

async function loadFrom(url) {
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error("Không phải file .xlsx"); // "PK"
  const book = XLSX.read(bytes, { type: "array" });
  if (!book.Sheets.Shop) throw new Error('Thiếu sheet "Shop"');
  // LoaiDo và SanPham không bắt buộc.
  const rows = (name) => (book.Sheets[name]
    ? XLSX.utils.sheet_to_json(book.Sheets[name], { header: 1, defval: "", raw: true }) : []);
  return buildData(rows("Shop"), rows("SanPham"), rows("LoaiDo"), rows("DanhGia"));
}

// fallback = true: Google Sheet lỗi, đang dùng file dự phòng.
async function loadData() {
  if (SHEET_ID) {
    try {
      return await loadFrom(`https://docs.google.com/spreadsheets/d/${SHEET_ID}/export?format=xlsx`);
    } catch (err) {
      console.warn("Không đọc được Google Sheet:", err);
      return { ...await loadFrom(LOCAL_FILE), fallback: true };
    }
  }
  return loadFrom(LOCAL_FILE);
}

// Nạp dữ liệu cho trang; không được thì gọi fail(tiêu đề, nội dung) và trả null.
async function loadPage(fail) {
  const fileHelp = () => fail("Chưa đọc được file Excel",
    "Mở trang bằng cách bấm đúp thì trình duyệt không cho đọc file Excel. Chạy <code>python -m http.server</code> trong thư mục dự án rồi mở <a href=\"http://localhost:8000\">http://localhost:8000</a>, hoặc dùng địa chỉ GitHub Pages.");
  if (location.protocol === "file:" && !SHEET_ID) fileHelp();
  else if (!window.XLSX) fail("Chưa tải được thư viện đọc Excel", "Kiểm tra mạng rồi tải lại trang.");
  else {
    try {
      return await loadData();
    } catch (err) {
      console.error(err);
      if (location.protocol === "file:") fileHelp();
      else {
        fail("Không đọc được file dữ liệu", '<button type="button" class="btn primary" id="reload">Tải lại</button>');
        $("#reload").addEventListener("click", () => location.reload());
      }
    }
  }
  return null;
}

/* ---------- Giao diện ---------- */

if (typeof document !== "undefined" && $("#home")) {
  const priceText = (i) => (i.price === null ? "" : money(i.price) + (i.unit ? "/" + donViGon(i.unit) : ""));
  // Trên thẻ: "/ngày" nhỏ và nhạt hơn con số.
  const cardPrice = (i) => esc(money(i.price)) + (i.unit ? `<small>/${esc(donViGon(i.unit))}</small>` : "");
  const digits = (s) => s.replace(/\D/g, "");
  const lowerFirst = (s) => s.charAt(0).toLocaleLowerCase("vi") + s.slice(1);
  const itemHref = (i) => "#/do/" + encodeURIComponent(i.id);
  const shopHref = (s) => "#/shop/" + encodeURIComponent(s.id);
  const photo = (i, lazy = true) =>
    `<img ${srcAttr(i.img)} alt="${esc(i.name)}" width="600" height="800" decoding="async"${lazy ? ' loading="lazy"' : ""}>`;
  // Ảnh https (từ web shop) và ảnh tải lên (data:) là ảnh thật; đường dẫn trong repo (images/) chỉ là ảnh minh họa cho loại đồ.
  const isReal = (src) => /^(https|data|anh):/i.test(src);
  const realPhoto = (i) => isReal(i.img);
  const sample = (i, src = i.img) => (i.link && src && !isReal(src) ? '<span class="sample">Ảnh minh họa</span>' : "");

  // Nhiều ảnh thì có hàng ảnh nhỏ để đổi ảnh lớn.
  const gallery = (i) => {
    const main = `<div class="card detail-photo"><div class="tilt"><span class="frame">${photo(i, false)}${sample(i)}</span></div></div>`;
    if (i.photos.length < 2) return `<div class="gallery">${main}</div>`;
    return `<div class="gallery">${main}<div class="thumbs">${i.photos.map((src, n) =>
      `<button type="button" data-photo="${n}" aria-label="Ảnh ${n + 1} trên ${i.photos.length}"${n ? "" : ' aria-current="true"'}><img ${srcAttr(src)} alt="" width="600" height="800" loading="lazy" decoding="async"></button>`).join("")}</div></div>`;
  };

  const home = $("#home"), view = $("#view");
  const filters = $("#filters"), anchor = $("#list-top");
  const track = $("#featured"), chips = $("#chips"), rail = $("#rail");
  const tabs = $("#tabs"), sheet = $("#filter-sheet");
  const state = { q: "", type: "", area: "", priced: false, stock: "", saved: false, sort: "", tab: "shops" };
  // Phần máy chủ: phần shop sửa nằm thẳng trong items, còn lại giữ ở đây.
  const base = new Map(); // id món → món gốc trong file
  let busy = {}, promos = [], fromServer = [], paintItem = null, account = null, loadedAt = 0, goiSom = null;
  let holdRanges = {}, holdTimer, lichState = API_URL ? "tai" : "loi", lanTai = 0; // lịch đã đặt: "tai" đang tải, "xong", "loi"
  const DANH_MUC = "tdc-danh-muc"; // bản danhMuc lần trước, hiện ngay trong lúc chờ máy chủ
  const shown = { items: PAGE_SIZE, shops: PAGE_SIZE };
  let shops = [], items = [], types = [], sheetReviews = [], reviews = [];
  const homeTitle = document.title;
  let saved = new Set(parseSaved(readRaw(SAVED_KEY)));
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");

  const saveLabel = (i) => `${saved.has(i.id) ? "Đã lưu" : "Lưu"} ${i.name}`;
  const saveAttrs = (i) => `data-save="${esc(i.id)}" aria-pressed="${saved.has(i.id)}" aria-label="${esc(saveLabel(i))}"`;
  const stockChip = (i) => (stockText(i) ? `<span class="stock ${i.stock}">${stockText(i)}</span>` : "");

  // Nút Lưu nằm ngoài thẻ <a>, bên phải dòng tên shop.
  // Các dòng dưới ảnh cao cố định nên giá, tên, shop và nút Lưu thẳng hàng giữa các thẻ; tên bị cắt thì xem ở title.
  const card = (i) => `<li class="card"><div class="tilt"><a href="${esc(itemHref(i))}">
    <span class="frame">${photo(i)}${sample(i)}</span>
    <span class="card-name" title="${esc(i.name)}">${esc(i.name)}</span>
    <span class="card-meta">${i.price === null ? '<span class="muted">Hỏi shop giá thuê</span>' : `<b class="price">${cardPrice(i)}</b>`}${stockChip(i).replace("Đang cho thuê", 'Đang <span class="so">cho </span>thuê')}</span></a>
    <div class="card-foot"><span class="card-shop">${esc(i.shop.name)}<span class="card-area">${i.shop.area ? esc(", " + i.shop.area) : ""}</span></span>${ratingSlot(i.shop.id, i.id)}
    <button type="button" class="save" ${saveAttrs(i)}><span>${saved.has(i.id) ? "Đã lưu" : "Lưu"}</span></button></div></div></li>`;

  /* --- Đánh giá --- */

  const loadReviews = () => (reviews = [...sheetReviews, ...fromServer]);
  // Vẽ lại danh sách đánh giá và điểm; ngày đã chọn, chữ đang gõ giữ nguyên.
  function paintReviews() {
    loadReviews();
    for (const box of document.querySelectorAll(".reviews")) box.refresh?.();
    for (const slot of document.querySelectorAll(".rating")) slot.outerHTML = ratingSlot(slot.dataset.shop, slot.dataset.item);
  }
  // itemId bỏ trống: mọi đánh giá của shop, kể cả đánh giá từng món.
  const reviewsOf = (shopId, itemId) => reviews.filter((r) => r.shop === shopId && (!itemId || r.item === itemId));
  const average = (n) => n.toLocaleString("vi-VN", { minimumFractionDigits: 1 });
  // Ngày dạng dd/mm/yyyy, đảo thành yyyymmdd để so.
  const dateKey = (d) => d.split("/").reverse().map((x) => x.padStart(2, "0")).join("");

  // Chỗ hiện điểm; luôn có trong trang (ẩn khi chưa có) để cập nhật tại chỗ, không vẽ lại cả thẻ.
  function ratingSlot(shopId, itemId = "") {
    const { count, avg } = ratingOf(reviewsOf(shopId, itemId));
    return `<span class="rating" data-shop="${esc(shopId)}" data-item="${esc(itemId)}" role="img"${count
      ? ` aria-label="${average(avg)} trên 5 sao, ${count} đánh giá"><span class="gold">★</span> ${average(avg)}<span class="rating-count"> (${count})</span>` : " hidden>"}</span>`;
  }

  // Dùng chung cho hộp chi tiết món và trang shop (item bỏ trống = đánh giá cả shop).
  function mountReviews(box, shop, item) {
    const p = item ? "item-review" : "shop-review", h = "h2";
    const target = item ? `do:${item.id}` : `shop:${shop.id}`;
    const starRow = (n, label) => `<span class="stars" role="img" aria-label="${label}"><span class="gold">${"★".repeat(n)}</span>${"☆".repeat(5 - n)}</span>`;
    box.innerHTML = `<${h} tabindex="-1">Đánh giá</${h}>
      <div class="review-sum"><p class="average"></p>
        <button type="button" class="btn" data-write aria-expanded="false" aria-describedby="${p}-who">Viết đánh giá</button></div>
      <p class="muted" id="${p}-who">Chỉ khách có đơn đã được shop xác nhận mới viết được đánh giá ${item ? "món này" : "shop này"}.</p>
      <form novalidate hidden>
        <fieldset aria-describedby="${p}-stars-error"><legend>Số sao</legend>${[1, 2, 3, 4, 5].map((n) =>
          `<label class="star"><input type="radio" name="stars" value="${n}"><i aria-hidden="true">★</i><span class="sr">${n} sao</span></label>`).join("")}</fieldset>
        <p class="error" id="${p}-stars-error"></p>
        <label>Nhận xét (hiện công khai cùng tên của bạn)<textarea name="text" rows="4" maxlength="500" required aria-describedby="${p}-text-error"></textarea></label>
        <p class="error" id="${p}-text-error"></p>
        <p class="muted">Đánh giá đã gửi thì không xóa được.</p>
        <div class="actions"><button class="btn primary">Gửi đánh giá</button><button type="button" class="btn" data-cancel>Hủy</button></div>
        <p class="error" data-error role="alert"></p>
      </form>
      <p class="review-status" role="status" aria-live="polite"></p>
      <div class="review-controls" hidden>
        <div role="group" aria-labelledby="${p}-filter-label"><span id="${p}-filter-label">Lọc theo số sao</span>${[5, 4, 3, 2, 1].map((n) =>
          `<button type="button" class="chip" data-star="${n}"><span><span class="gold" aria-hidden="true">★</span> ${n}</span></button>`).join("")}</div>
        <div class="review-sort"><span id="${p}-sort-label">Sắp xếp theo</span><select name="sort"><option value="">Mới nhất</option><option value="high">Điểm cao trước</option><option value="low">Điểm thấp trước</option></select></div>
      </div>
      <p class="sr" role="status" data-filtered></p>
      <div class="review-list"></div>`;
    const heading = $(h, box), form = $("form", box), write = $("[data-write]", box), status = $(".review-status", box);
    const failed = $("[data-error]", form), send = $(".primary", form);
    const list = $(".review-list", box), sort = $("[name=sort]", box), stars = [...box.querySelectorAll("[data-star]")];
    const syncSort = dressSelect(sort, `${p}-sort`);
    syncSort();
    let shown = 3, only = 0; // số đang hiện, số sao đang lọc; giữ nguyên khi vẽ lại

    // Thanh lọc và ô sắp xếp chỉ cập nhật tại chỗ để không mất con trỏ.
    box.refresh = () => {
      const all = reviewsOf(shop.id, item?.id).reverse() // cùng ngày thì viết sau đứng trước
        .sort((a, b) => dateKey(b.date).localeCompare(dateKey(a.date)));
      const { count, avg } = ratingOf(all);
      heading.textContent = count ? `Đánh giá (${count})` : "Đánh giá";
      $(".average", box).innerHTML = count
        ? `<strong aria-hidden="true">${average(avg)}</strong>${starRow(Math.round(avg), `${average(avg)} trên 5 sao, ${count} đánh giá`)}`
        : "Chưa có đánh giá.";
      $(".review-controls", box).hidden = count <= 3;
      if (count <= 3 || !all.some((r) => r.stars === only)) only = 0;
      for (const button of stars) {
        const n = Number(button.dataset.star), has = all.filter((r) => r.stars === n).length;
        button.disabled = !has;
        button.setAttribute("aria-pressed", only === n);
        button.setAttribute("aria-label", `${n} sao, ${has} đánh giá`);
      }
      const found = all.filter((r) => !only || r.stars === only);
      // sort ổn định: bằng điểm thì vẫn mới nhất trước
      if (count > 3 && sort.value) found.sort((a, b) => (sort.value === "high" ? b.stars - a.stars : a.stars - b.stars));
      list.innerHTML = count ? `<ul>${found.slice(0, shown).map((r) => {
        const of = !item && r.item && items.find((i) => i.id === r.item && i.shop === shop);
        return `<li>${starRow(r.stars, `${r.stars} trên 5 sao`)}
          <strong>${esc(r.name)}</strong> <span class="muted">${esc(r.date)}</span>
          <div>${of ? `<a href="${esc(itemHref(of))}">${esc(of.name)}</a>` : ""}
          <p>${esc(r.text)}</p></div></li>`;
      }).join("")}</ul>${found.length > shown ? '<button type="button" class="btn more" data-more>Xem thêm đánh giá</button>' : ""}` : "";
    };
    box.refresh();
    for (const button of stars) button.addEventListener("click", () => {
      const n = Number(button.dataset.star);
      only = only === n ? 0 : n;
      shown = 3;
      box.refresh();
      const total = reviewsOf(shop.id, item?.id).filter((r) => !only || r.stars === only).length;
      $("[data-filtered]", box).textContent = `${total} đánh giá${only ? ` ${only} sao` : ""}`;
    });
    sort.addEventListener("change", () => {
      shown = 3;
      box.refresh();
    });
    list.addEventListener("click", (e) => {
      if (!e.target.closest("[data-more]")) return;
      const first = shown;
      shown += 3;
      box.refresh();
      // Nút vừa bị vẽ lại: chuyển con trỏ tới đánh giá đầu tiên mới hiện.
      const row = list.querySelectorAll("li")[first];
      row.tabIndex = -1;
      row.focus();
    });

    const open = (show) => {
      form.hidden = !show;
      write.hidden = show;
      write.setAttribute("aria-expanded", show);
    };
    const invalid = (fields, id, text) => {
      for (const field of fields) {
        if (text) field.setAttribute("aria-invalid", "true");
        else field.removeAttribute("aria-invalid");
      }
      $("#" + id, form).textContent = text;
    };
    const reset = () => {
      form.reset();
      invalid(form.querySelectorAll("[name=stars]"), `${p}-stars-error`, "");
      invalid([form.elements.text], `${p}-text-error`, "");
      failed.textContent = "";
    };
    // Hỏi trước khi mở form: khách chưa đủ điều kiện thì khỏi mất công viết.
    const begin = async () => {
      status.textContent = "Đang kiểm tra đơn thuê của bạn...";
      write.disabled = true;
      try {
        const orders = await goiPhien("khach", "donCuaToi");
        const ok = orders.some((d) => (item ? d.maDo === item.id : d.maShop === shop.id) && ["xac-nhan", "dang-thue", "da-tra"].includes(d.trangThai));
        status.textContent = ok ? "" : `Bạn viết được đánh giá sau khi shop xác nhận đơn thuê ${item ? "món này" : "đồ của shop này"}.`;
        if (ok) {
          open(true);
          $("[name=stars]", form).focus();
        }
      } catch (err) {
        status.textContent = err.message;
      }
      write.disabled = false;
    };
    write.addEventListener("click", () => {
      status.textContent = "";
      status.classList.remove("ok");
      if (!API_URL) status.textContent = "Đặt thuê trực tuyến chưa được bật.";
      else if (docPhien("khach")) begin();
      else account.signIn(begin);
    });
    $("[data-cancel]", form).addEventListener("click", () => {
      reset();
      open(false);
      write.focus();
    });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const stars = Number(new FormData(form).get("stars")), text = clean(form.elements.text.value);
      const radios = form.querySelectorAll("[name=stars]");
      invalid(radios, `${p}-stars-error`, stars ? "" : "Chọn số sao.");
      invalid([form.elements.text], `${p}-text-error`, text.length >= 5 ? "" : "Viết nhận xét ít nhất 5 ký tự.");
      if (!stars) return radios[0].focus();
      if (text.length < 5) return form.elements.text.focus();
      failed.textContent = "";
      send.disabled = true;
      send.textContent = "Đang gửi...";
      try {
        const saved = await goiPhien("khach", "guiDanhGia", { doiTuong: target, soSao: stars, noiDung: text });
        fromServer = [...fromServer.filter((r) => r.id !== saved.ma), ...serverReviews([saved], items)];
        reset();
        open(false);
        // Bỏ lọc và sắp xếp để đánh giá vừa gửi nằm trên cùng.
        only = 0;
        shown = 3;
        sort.value = "";
        syncSort();
        $("[data-filtered]", box).textContent = "";
        paintReviews();
        status.textContent = "Đã gửi đánh giá.";
        status.classList.add("ok");
        heading.focus();
      } catch (err) {
        failed.textContent = err.message;
      }
      send.disabled = false;
      send.textContent = "Gửi đánh giá";
    });
  }

  // Nút liên hệ: thiếu thông tin nào thì không có nút đó.
  const link = (href, text, label, primary) => `<a class="btn${primary ? " primary" : ""}" href="${esc(href)}"`
    + `${/^https?:/i.test(href) ? ' target="_blank" rel="noopener"' : ""}${label ? ` aria-label="${esc(label)}"` : ""}>${text}</a>`;
  const contact = (shop, primary = true) => [
    digits(shop.phone) && link("tel:" + digits(shop.phone), "Gọi shop", "", primary),
    digits(shop.zalo) && link("https://zalo.me/" + digits(shop.zalo), "Nhắn Zalo"),
    shop.facebook && link(shop.facebook, "Nhắn Facebook", "", primary && !digits(shop.phone)),
  ].filter(Boolean).join("");
  const mapQuery = (s) => encodeURIComponent([s.name, s.address, s.area, "TP.HCM"].filter(Boolean).join(", "));
  const mapUrl = (s) => "https://www.google.com/maps/search/?api=1&query=" + mapQuery(s);
  const fullAddress = (s) => [s.address, norm(s.address).includes(norm(s.area)) ? "" : s.area].filter(Boolean).join(", ");
  // Địa chỉ, chỉ đường và bản đồ nhúng; shop chưa có địa chỉ thì không có khối này.
  const mapBlock = (s) => (s.address ? `<section class="map"><h2>Địa chỉ shop</h2>
    <p>${esc(fullAddress(s))}</p>
    <p>${link(mapUrl(s), "Chỉ đường", `Chỉ đường đến ${s.name}`)}</p>
    <iframe src="${esc(`https://www.google.com/maps?q=${mapQuery(s)}&z=16&hl=vi&output=embed`)}" title="${esc(`Bản đồ ${s.name}`)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe></section>` : "");

  const pills = (names) => (names.length ? `<ul class="types">${names.map((t) => `<li>${esc(spoken(t))}</li>`).join("")}</ul>` : "");

  const illustration = (type) => `<div class="strip solo"><span class="kind"><img src="${esc(type.img)}" alt="${esc(`Ảnh minh họa: ${type.name}`)}" width="600" height="800" loading="lazy" decoding="async"><span class="sample">Ảnh minh họa</span></span></div>`;

  const shopCard = (s) => {
    const own = items.filter((i) => i.shop === s), count = own.length;
    const strip = own.filter(realPhoto).slice(0, 3);
    const type = !strip.length && typeImage(s, types);
    return `<li class="shop-card">
    ${strip.length ? `<div class="strip">${strip.map((i) => photo(i)).join("")}</div>` : type ? illustration(type) : ""}
    <div class="shop-head"><h3><a href="${esc(shopHref(s))}">${esc(s.name)}</a></h3>${ratingSlot(s.id)}</div>
    <p title="${esc(s.address)}"><strong>${esc(s.area)}</strong> <span class="muted">${esc(s.address)}</span></p>
    ${pills(s.types.length > 4 ? [...s.types.slice(0, 4), `+${s.types.length - 4}`] : s.types)}
    ${s.price === null ? '<p class="muted">Chưa có giá, hỏi shop</p>' : `<p class="price">Giá tham khảo từ ${money(s.price)}</p>`}
    <p class="muted">${s.hours ? `Mở cửa: ${esc(s.hours)}` : "Chưa rõ giờ mở cửa"}</p>
    ${count ? `<p><a href="${esc(shopHref(s))}" aria-label="${esc(`Xem ${count} món của ${s.name}`)}">Xem ${count} món</a></p>` : ""}
    <div class="actions">
      ${digits(s.phone) ? link("tel:" + digits(s.phone), "Gọi", `Gọi ${s.name}`, true)
        : s.facebook ? link(s.facebook, "Nhắn Facebook", `Nhắn Facebook ${s.name}`, true) : ""}
      ${s.address ? link(mapUrl(s), "Chỉ đường", `Chỉ đường đến ${s.name}`) : ""}
      ${link(shopHref(s), "Xem shop", `Xem shop ${s.name}`)}
    </div></li>`;
  };

  // Chép tin nhắn; trình duyệt chặn clipboard thì hiện ô chữ để tự chép.
  function wireCopy(button, box, getText) {
    const label = button.textContent;
    let timer;
    button.addEventListener("click", async () => {
      const text = getText();
      try {
        await navigator.clipboard.writeText(text);
        button.textContent = "Đã chép tin nhắn";
        clearTimeout(timer);
        timer = setTimeout(() => (button.textContent = label), 2000);
      } catch {
        box.value = text;
        box.hidden = false;
        box.select();
      }
    });
  }

  /* --- Dropdown --- */

  const thumb = (src) => (src ? `<img ${srcAttr(src)} alt="" width="44" height="56" decoding="async">` : '<span class="no-thumb"></span>');
  const optionBody = (title, note) => `<span class="opt-text"><b>${esc(title)}</b>${note ? `<span>${esc(note)}</span>` : ""}</span>`;
  // Đưa dòng đang chọn bằng phím vào tầm nhìn mà không cuộn trang.
  function activate(owner, list, options, at) {
    options.forEach((o, n) => o.classList.toggle("active", n === at));
    const row = options[at];
    if (!row) return owner.removeAttribute("aria-activedescendant");
    owner.setAttribute("aria-activedescendant", row.id);
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
    // Danh sách gợi ý có thể dài quá mép dưới màn hình: cuộn trang vừa đủ để thấy dòng đang chọn.
    const over = row.getBoundingClientRect().bottom - innerHeight;
    if (over > 0) scrollBy({ top: over, behavior: "instant" });
  }

  // Khoác nút và danh sách lên một <select>. Select vẫn giữ giá trị và phát input, change như khi chọn thật.
  // body(option) trả HTML một dòng; trả về hàm vẽ lại chữ trên nút khi giá trị bị gán bằng code.
  function dressSelect(select, id, body = (o) => optionBody(o.text)) {
    const label = select.previousElementSibling;
    select.insertAdjacentHTML("afterend", `<button type="button" class="pick-btn" id="${id}" role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-controls="${id}-list" aria-labelledby="${label.id}"></button>
      <div class="pick-list" id="${id}-list" role="listbox" aria-labelledby="${label.id}" popover></div>`);
    const button = select.nextElementSibling, list = button.nextElementSibling;
    select.hidden = true;
    let at = -1;
    const isOpen = () => list.matches(":popover-open");
    const rows = () => [...list.children];
    const move = (n) => activate(button, list, rows(), (at = Math.max(0, Math.min(n, list.children.length - 1))));
    const sync = () => (button.textContent = select.value ? select.selectedOptions[0].dataset.short || select.selectedOptions[0].text : select.options[0].text);
    const close = () => isOpen() && list.hidePopover();
    // Danh sách nằm ở lớp trên cùng nên tự đặt theo nút: mở xuống, thiếu chỗ thì mở lên, không lọt ra ngoài màn hình.
    const place = () => {
      const r = button.getBoundingClientRect(), top = button.closest("dialog") ? 8 : $(".site-header").offsetHeight + 4;
      const below = innerHeight - r.bottom - 12, above = r.top - top - 4;
      list.style.minWidth = `${Math.max(r.width, 200)}px`;
      list.style.maxHeight = "";
      const up = below < Math.min(list.scrollHeight, 150) && above > below;
      list.style.maxHeight = `${Math.min(up ? above : below, 420)}px`;
      list.style.left = `${Math.max(8, Math.min(r.left, document.documentElement.clientWidth - list.offsetWidth - 8))}px`;
      list.style.top = `${up ? r.top - 4 - list.offsetHeight : r.bottom + 4}px`;
    };
    const open = () => {
      list.innerHTML = [...select.options].map((o, n) =>
        `<div role="option" id="${id}-${n}" aria-selected="${o.selected}">${body(o)}</div>`).join("");
      list.showPopover();
      place();
      move(select.selectedIndex);
    };
    const choose = (n) => {
      close();
      if (select.selectedIndex === n) return;
      select.selectedIndex = n;
      sync();
      for (const type of ["input", "change"]) select.dispatchEvent(new Event(type, { bubbles: true }));
    };
    // Bấm ra ngoài danh sách là trình duyệt tự đóng trước khi có click, nên nhớ lúc nhấn xuống nó đang mở hay không.
    let wasOpen = false;
    button.addEventListener("pointerdown", () => (wasOpen = isOpen()));
    button.addEventListener("click", () => {
      button.focus({ preventScroll: true }); // cuộn trang là đóng danh sách
      if (wasOpen || isOpen()) close();
      else open();
      wasOpen = false;
    });
    label.addEventListener("click", () => button.focus());
    button.addEventListener("keydown", (e) => {
      const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: select.options.length - 1 }[e.key];
      if (to !== undefined) {
        e.preventDefault();
        // Đang đóng: mở ở dòng đang chọn; "at" lúc này còn là của lần mở trước.
        if (isOpen()) move(to);
        else {
          open();
          if (e.key === "Home" || e.key === "End") move(to);
        }
      } else if (e.key === "Tab") close();
      else if (isOpen() && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        choose(at);
      } else if (isOpen() && e.key === "Escape") {
        e.preventDefault(); // chỉ đóng danh sách, không đóng bảng lọc
        close();
      }
    });
    button.addEventListener("blur", close);
    list.addEventListener("mousedown", (e) => e.preventDefault()); // tiêu điểm ở lại nút
    list.addEventListener("click", (e) => {
      const row = e.target.closest("[role=option]");
      if (row) choose(rows().indexOf(row));
    });
    // beforetoggle chạy ngay lúc đóng mở (toggle thì chạy trễ một nhịp).
    list.addEventListener("beforetoggle", (e) => {
      button.setAttribute("aria-expanded", e.newState === "open");
      if (e.newState !== "open") button.removeAttribute("aria-activedescendant");
    });
    // Chỉ nghe cuộn và đổi cỡ trong lúc mở: ô chọn của trang món bị vẽ lại mỗi lần xem.
    const onScroll = (e) => e.target !== list && close();
    list.addEventListener("toggle", (e) => {
      const nghe = e.newState === "open" ? addEventListener : removeEventListener;
      nghe("scroll", onScroll, true);
      nghe("resize", close);
    });
    return sync;
  }

  const areaNote = (area) => {
    const inArea = (s) => !area || s.area === area;
    return `${shops.filter(inArea).length} shop, ${items.filter((i) => inArea(i.shop)).length} món`;
  };
  const areaBody = (o) => thumb(items.find((i) => (!o.value || i.shop.area === o.value) && realPhoto(i))?.img)
    + optionBody(o.value || "Mọi khu vực", areaNote(o.value));
  let syncPicks = () => {};
  function mountPicks() {
    const all = [dressSelect(hero.elements.area, "hero-area", areaBody), dressSelect(filters.elements.area, "filter-area", areaBody),
      dressSelect(filters.elements.stock, "filter-stock"), dressSelect(filters.elements.sort, "filter-sort")];
    syncPicks = () => all.forEach((sync) => sync());
  }

  // Gợi ý dưới ô tìm: chưa gõ thì các loại đồ, đang gõ thì món và shop khớp.
  function mountSuggest() {
    const input = hero.elements.q, box = $("#suggest");
    let at = -1;
    const rows = () => [...box.querySelectorAll("[role=option]")];
    const move = (n) => {
      activate(input, box, rows(), (at = n));
      rows().forEach((o, i) => o.setAttribute("aria-selected", i === n));
    };
    const close = () => {
      box.hidden = true;
      box.innerHTML = "";
      input.setAttribute("aria-expanded", "false");
      move(-1);
    };
    const open = () => {
      let n = 0;
      const row = (attrs, body) => `<div role="option" id="sg-${n++}" aria-selected="false" ${attrs}>${body}</div>`;
      const note = (text) => `<div role="presentation" class="sg-note">${text}</div>`;
      const area = hero.elements.area.value;
      let html;
      if (!input.value.trim()) {
        html = note("Loại đồ (ảnh minh họa)") + types.map((t) => {
          const count = items.filter((i) => i.type === t.name && (!area || i.shop.area === area)).length;
          const at = count ? 0 : shops.filter((s) => s.types.includes(t.name) && (!area || s.area === area)).length;
          return count || at ? row(`data-cat="${esc(t.name)}"`, thumb(t.img) + optionBody(spoken(t.name), count ? `${count} món` : `${at} shop`)) : "";
        }).join("");
      } else {
        // Cùng điều kiện với danh sách bên dưới nên số ở dòng cuối khớp.
        const found = filterItems(items, state), near = filterShops(shops, state).slice(0, 2);
        html = interleave(found).slice(0, 6).map((i) => row(`data-go="${esc(itemHref(i))}"`, thumb(i.img)
          + optionBody(i.name, [i.price === null ? "Hỏi giá" : priceText(i), i.shop.name, i.shop.area].filter(Boolean).join(", ")))).join("")
          || note("<b>Không có món khớp</b><br>Thử gõ ngắn hơn hoặc chọn khu vực khác.");
        if (near.length) html += note("Shop") + near.map((s) => row(`data-go="${esc(shopHref(s))}"`,
          optionBody(s.name, [s.area, `${items.filter((i) => i.shop === s).length} món`].filter(Boolean).join(", ")))).join("");
        if (found.length) html += row("data-all", `<span class="sg-all">Xem tất cả ${found.length} món</span>`);
      }
      box.innerHTML = html;
      box.hidden = false;
      box.scrollTop = 0;
      box.style.maxHeight = `${Math.max(220, Math.min(560, innerHeight - box.getBoundingClientRect().top - 8))}px`;
      input.setAttribute("aria-expanded", "true");
      move(-1);
    };
    const choose = (el) => {
      const { go, cat } = el.dataset;
      close();
      input.blur();
      if (go) location.hash = go;
      else if (cat) pickType(cat);
      else {
        update({ saved: false, tab: "items" });
        goHome("ds-shop");
      }
    };
    input.addEventListener("focus", open);
    input.addEventListener("click", () => box.hidden && open());
    input.addEventListener("blur", close);
    // Đăng ký sau bộ lọc của form nên state.q đã là chữ mới.
    hero.addEventListener("input", (e) => e.target === input && open());
    hero.addEventListener("submit", close);
    input.addEventListener("keydown", (e) => {
      if (e.isComposing || e.keyCode === 229) return; // đang gõ dấu tiếng Việt
      if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
        if (box.hidden) {
          if (e.key !== "ArrowDown") return;
          open();
        }
        e.preventDefault();
        const last = rows().length - 1;
        if (last >= 0) move({ ArrowDown: at >= last ? 0 : at + 1, ArrowUp: at <= 0 ? last : at - 1, Home: 0, End: last }[e.key]);
      } else if (e.key === "Enter" && at >= 0) {
        e.preventDefault();
        choose(rows()[at]);
      } else if (e.key === "Escape" && !box.hidden) {
        e.preventDefault(); // ô type="search" tự xóa chữ khi bấm Esc
        close();
      }
    });
    box.addEventListener("mousedown", (e) => e.preventDefault()); // tiêu điểm ở lại ô tìm
    box.addEventListener("click", (e) => {
      const el = e.target.closest("[role=option]");
      if (el) choose(el);
    });
  }

  /* --- Ảnh đầu trang chủ --- */

  const hero = $("#hero-form"), banner = $(".hero");
  const broken = new Set(); // món có ảnh tải lỗi
  const holds = new Set(); // lý do tạm dừng: hover, focus, search, hidden, offscreen
  const plainTitle = $("#hero-title").textContent;
  let slides = [], heroKey = "", activeSlide = "";
  let pageLoaded = document.readyState === "complete";

  // Banner lấy ảnh bản lớn; tải lỗi thì về lại ảnh gốc.
  function loadPhotos() {
    for (const [n, img] of [...banner.querySelectorAll(".hero-photos img")].entries()) {
      if (n && !pageLoaded) continue; // ảnh đầu tải ngay, ảnh sau chờ trang tải xong
      const src = slides.find((s) => s.id === img.dataset.slide).src;
      if (img.dataset.done) continue;
      img.dataset.done = "1";
      datAnh(img, bigger(src));
    }
  }
  if (!pageLoaded) addEventListener("load", () => {
    pageLoaded = true;
    loadPhotos();
  });

  // Chỉ chạy khi không có lý do dừng nào.
  function syncHero() {
    const auto = slides.length > 1 && !reduced.matches;
    const searching = holds.has("search") || Boolean(hero.elements.q.value || hero.elements.area.value);
    const run = auto && !searching && !["hidden", "offscreen", "hover", "focus"].some((reason) => holds.has(reason));
    banner.classList.toggle("paused", !run);
    // Banner tự chạy thì không đọc lên.
    $(".hero-caps").setAttribute("aria-live", auto ? "off" : "polite");
  }

  function showSlide(id) {
    const slide = slides.find((s) => s.id === id), was = activeSlide;
    activeSlide = id;
    banner.style.setProperty("--chu", slide.chu);
    banner.classList.toggle("light", slide.chu !== "#fff");
    for (const el of banner.querySelectorAll("[data-slide]")) {
      const on = el.dataset.slide === id;
      el.classList.toggle("on", on);
      el.classList.toggle("was", !on && el.dataset.slide === was);
      if (el.matches("a")) el.inert = !on;
      else if (el.matches("button")) el.setAttribute("aria-pressed", on);
      else if (el.matches("span")) el.setAttribute("aria-hidden", !on);
    }
  }
  const stepSlide = (by) => {
    if (slides.length < 2) return;
    const at = slides.findIndex((s) => s.id === activeSlide);
    showSlide(slides[(at + by + slides.length) % slides.length].id);
  };

  // Banner đầu trang: các món trong SLIDES còn hàng và có ảnh thật; còn một thì đứng yên, hết thì chỉ còn tiêu đề và ô tìm.
  function paintHero() {
    const next = SLIDES.map((s) => ({ ...s, item: items.find((i) => i.id === s.id) }))
      .filter(({ item }) => item && realPhoto(item) && item.qty !== 0 && !broken.has(item.id))
      .map((s) => ({ ...s, src: s.img || s.item.img }));
    const key = JSON.stringify(next.map((s) => [s.id, s.src, s.item.name, priceText(s.item), s.item.shop.name]));
    if (key === heroKey) return;
    heroKey = key;
    slides = next;
    banner.classList.remove("cho"); // hết chờ: từ đây banner cao theo slide, hoặc thu lại khi không có slide
    const focused = banner.contains(document.activeElement) ? document.activeElement.dataset.key : "";
    banner.classList.toggle("plain", !slides.length);
    const each = (html) => slides.map(html).join("");
    $("#hero-title").innerHTML = slides.length
      ? each((s) => `<span data-slide="${esc(s.id)}">${s.tieuDe.map(esc).join(" <br>")}</span>`) : esc(plainTitle);
    $(".hero-bgs").innerHTML = each((s) => `<div data-slide="${esc(s.id)}" style="background:${esc(s.nen)}"></div>`);
    $(".hero-photos").innerHTML = each((s, n) => `<img data-slide="${esc(s.id)}" alt="" width="600" height="900" decoding="async" style="object-position:${esc(s.pos)}"${n ? "" : ' fetchpriority="high"'}>`);
    $(".hero-caps").innerHTML = each(({ id, item }) => `<a data-slide="${esc(id)}" data-key="cap-${esc(id)}" href="${esc(itemHref(item))}"><b>${esc(item.name)}</b><br>${esc(item.price === null ? `Hỏi giá tại ${item.shop.name}` : `${priceText(item)} tại ${item.shop.name}`)}<br><u>Xem món này</u></a>`);
    $(".hero-nav").innerHTML = slides.length < 2 ? "" : each((s) => `<button type="button" data-slide="${esc(s.id)}" data-key="tab-${esc(s.id)}">${esc(s.ten)}<span class="line" aria-hidden="true"><i></i></span></button>`);
    $(".hero-arrows").innerHTML = [[-1, "prev", "Ảnh trước", "M14.5 5 7.5 12l7 7"], [1, "next", "Ảnh tiếp", "M9.5 5l7 7-7 7"]].map(([by, key, label, d]) =>
      `<button type="button" data-by="${by}" data-key="${key}" aria-label="${label}"><svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg></button>`).join("");
    $(".hero-nav").hidden = $(".hero-arrows").hidden = slides.length < 2;
    if (slides.length) showSlide(slides.some((s) => s.id === activeSlide) ? activeSlide : slides[0].id);
    else {
      activeSlide = "";
      banner.style.removeProperty("--chu");
      banner.classList.remove("light");
    }
    loadPhotos();
    syncHero();
    if (focused) $(`[data-key="${CSS.escape(focused)}"]`, banner)?.focus({ preventScroll: true });
  }

  function mountHero() {
    const set = (reason, on) => {
      if (on) holds.add(reason);
      else holds.delete(reason);
      syncHero();
    };
    // Ảnh lỗi: thử ảnh gốc, vẫn lỗi thì bỏ slide đó (sự kiện error không nổi bọt nên bắt ở pha capture).
    banner.addEventListener("error", (e) => {
      const img = e.target.closest(".hero-photos img");
      const slide = img && slides.find((s) => s.id === img.dataset.slide);
      if (!slide) return;
      if (bigger(slide.src) !== slide.src && !img.dataset.again) {
        img.dataset.again = "1";
        return datAnh(img, slide.src);
      }
      broken.add(slide.id);
      paintHero();
    }, true);
    banner.addEventListener("click", (e) => {
      const button = e.target.closest(".hero-nav button, .hero-arrows button");
      if (!button) return;
      if (button.dataset.slide) return showSlide(button.dataset.slide);
      stepSlide(Number(button.dataset.by));
    });
    // Đường vạch đầy là tới lượt slide sau: chỉ có một đồng hồ là hiệu ứng CSS.
    banner.addEventListener("animationend", (e) => e.animationName === "hero-fill" && stepSlide(1));
    for (const [type, on] of [["pointerenter", true], ["pointerleave", false]]) {
      banner.addEventListener(type, (e) => {
        if (e.pointerType === "mouse") set("hover", on);
      });
    }
    banner.addEventListener("focusin", (e) => {
      set("search", hero.contains(e.target));
      // Bấm chuột hay chạm vào tên slide cũng để lại tiêu điểm; chỉ tiêu điểm bàn phím mới giữ banner đứng yên.
      set("focus", e.target.matches(":focus-visible"));
    });
    banner.addEventListener("focusout", (e) => {
      if (banner.contains(e.relatedTarget)) return;
      set("search", false);
      set("focus", false);
    });
    document.addEventListener("visibilitychange", () => set("hidden", document.hidden));
    new IntersectionObserver(([entry]) => set("offscreen", !entry.isIntersecting)).observe(banner);
    reduced.addEventListener("change", syncHero);

    // Vuốt ngang trên màn cảm ứng; cuộn dọc vẫn của trình duyệt (touch-action: pan-y).
    let start = null, swiped = false;
    banner.addEventListener("pointerdown", (e) => {
      swiped = false;
      start = e.pointerType === "mouse" || e.target.closest("form, .hero-nav") ? null : [e.clientX, e.clientY];
    });
    banner.addEventListener("pointercancel", () => (start = null));
    banner.addEventListener("pointerup", (e) => {
      if (!start) return;
      const dx = e.clientX - start[0], dy = e.clientY - start[1];
      start = null;
      if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy)) return;
      swiped = true;
      stepSlide(dx < 0 ? 1 : -1);
    });
    banner.addEventListener("click", (e) => {
      if (swiped) e.preventDefault(); // vuốt trên chú thích thì không mở món
      swiped = false;
    }, true);
  }

  /* --- Trang chủ --- */

  function renderStatic() {
    state.tab = items.length ? "items" : "shops";
    tabs.hidden = !items.length;
    // "giá dưới" chỉ đúng khi mọi món đều có giá, không thì ghi giá thấp nhất.
    const prices = items.map((i) => i.price).filter((p) => p !== null);
    const priceLine = !prices.length ? "" : prices.length === items.length
      ? `, giá dưới ${money((Math.floor(Math.max(...prices) / 100000) + 1) * 100000)}` : `, giá từ ${money(Math.min(...prices))}`;
    $("#hero-line").textContent = items.length
      ? `${items.length} món từ ${new Set(items.map((i) => i.shop)).size} shop ở TP.HCM${priceLine}.`
      : `${shops.length} shop cho thuê ở TP.HCM.`;
    paintHero();
    // Băng chuyền: món có ảnh thật, có giá, chưa hết, không trùng banner. Món chọn sẵn lên trước, còn chỗ thì thêm món khác.
    const slideIds = SLIDES.map((s) => s.id);
    const ready = items.filter((i) => realPhoto(i) && i.price !== null && i.stock !== "out" && !slideIds.includes(i.id));
    const picked = FEATURED.map((id) => ready.find((i) => i.id === id)).filter(Boolean);
    const featured = [...new Set([...picked, ...interleave(ready)])].slice(0, 15);
    track.innerHTML = featured.map(card).join("");
    $("#xem-thu").hidden = !featured.length;

    rail.innerHTML = types.map((t) => `<li><button type="button" class="cat" data-type="${esc(t.name)}" aria-pressed="false">${esc(spoken(t.name))}</button></li>`).join("");
    chips.innerHTML = [{ name: "" }, ...types].map((t) =>
      `<li><button type="button" class="chip" data-type="${esc(t.name)}">${esc(spoken(t.name) || "Tất cả")}</button></li>`).join("");

    // Quận đánh số xếp theo số, sau đó các khu vực khác theo chữ cái.
    const number = (a) => Number(/^Quận (\d+)$/.exec(a)?.[1] ?? Infinity);
    const areas = [...new Set(shops.map((s) => s.area).filter(Boolean))]
      .sort((a, b) => number(a) - number(b) || a.localeCompare(b, "vi"));
    const options = areas.map((a) => `<option value="${esc(a)}" data-short="${esc(a)}">${esc(a)} (${shops.filter((s) => s.area === a).length})</option>`).join("");
    for (const form of [filters, hero]) form.elements.area.insertAdjacentHTML("beforeend", options);

    const latest = shops.map((s) => s.checked).filter(Boolean).sort((a, b) => dateKey(b).localeCompare(dateKey(a)))[0];
    if (latest) $("#checked").textContent = `, kiểm tra ngày ${latest}`;
  }

  const savedItems = () => items.filter((i) => saved.has(i.id));
  // Đang xem "Đã lưu" thì chỉ lọc trong các món đã lưu.
  const pool = () => (state.saved ? savedItems() : items);

  // Cập nhật tại chỗ mọi nút tim và số trên đầu trang.
  function paintSaved() {
    for (const button of document.querySelectorAll("[data-save]")) {
      const item = items.find((i) => i.id === button.dataset.save);
      button.setAttribute("aria-pressed", saved.has(item.id));
      button.setAttribute("aria-label", saveLabel(item));
      const text = $("span", button);
      if (text) text.textContent = saved.has(item.id) ? "Đã lưu" : button.dataset.label || "Lưu";
    }
    const count = savedItems().length;
    $("#saved-count").textContent = `(${count})`;
    $("#saved-count").hidden = !count;
    $("#saved-toggle").setAttribute("aria-label", count ? `Đã lưu, ${count} món` : "Đã lưu");
  }

  let statusTimer;
  function toggleSave(button) {
    const id = button.dataset.save;
    const status = $("#save-status");
    const next = storeSaved(id, !saved.has(id));
    // Thông báo nổi tự ẩn để không che nội dung mãi.
    clearTimeout(statusTimer);
    notice(status, next ? "" : "Trình duyệt không cho lưu nên danh sách đã lưu chưa đổi.", "loi");
    if (!next) {
      statusTimer = setTimeout(() => notice(status, ""), 6000);
      return;
    }
    const at = [...document.querySelectorAll("#items .save")].indexOf(button);
    saved = next;
    paintSaved();
    if (!state.saved) return;
    renderList();
    // Thẻ vừa bỏ lưu biến mất: đưa focus sang nút Lưu kế bên.
    if (at >= 0) {
      const rest = document.querySelectorAll("#items .save");
      (rest[Math.min(at, rest.length - 1)] || $("#empty-items button")).focus();
    }
  }

  // Không còn món nào chỉ vì bộ lọc tình trạng.
  const stockHides = () => Boolean(state.stock) && !filterItems(pool(), state).length
    && filterItems(pool(), { ...state, stock: "" }).length > 0;

  // Các điều kiện đang bật: [khóa trong state, chữ hiện trên chip].
  const active = () => [
    ["q", state.q.trim() && `"${state.q.trim()}"`],
    ["type", spoken(state.type)],
    ["area", state.area],
    ["stock", state.tab === "items" && { in: "Còn hàng", out: "Hết hàng" }[state.stock]],
    ["priced", state.priced && "Có giá"],
    ["saved", state.saved && "Đã lưu"],
  ].filter(([, label]) => label);

  function renderList() {
    const foundShops = filterShops(shops, state);
    const matched = filterItems(pool(), state);
    const filtered = state.q.trim() || state.type || state.area || state.priced || state.stock || state.saved;
    const foundItems = state.sort ? sortItems(matched, state.sort)
      : filtered ? interleave(matched) : defaultOrder(matched, [...SLIDES.map((s) => s.id), ...FEATURED]);
    const onItems = state.tab === "items";
    const q = state.q.trim();
    const kind = state.type ? lowerFirst(spoken(state.type)) : "đồ";
    $("#count").textContent = (onItems
      ? `${foundItems.length} món ${kind}${state.saved ? " đã lưu" : ""}`
      : `${foundShops.length} shop cho thuê ${kind}`)
      + (state.area ? ` ở ${state.area}` : "") + (q ? ` khớp "${q}"` : "");
    $("#sheet-done").textContent = onItems ? `Xem ${foundItems.length} món` : `Xem ${foundShops.length} shop`;

    for (const [name, label, count] of [["items", "Món đồ", foundItems.length], ["shops", "Shop", foundShops.length]]) {
      const tab = $("#tab-" + name);
      tab.innerHTML = `${label} <span>${count}</span>`;
      tab.setAttribute("aria-selected", state.tab === name);
      tab.tabIndex = state.tab === name ? 0 : -1;
      $("#panel-" + name).hidden = state.tab !== name;
    }

    $("#items").innerHTML = foundItems.slice(0, shown.items).map(card).join("");
    $("#more-items").hidden = foundItems.length <= shown.items;
    $("#empty-items").hidden = foundItems.length > 0;
    const byStock = stockHides();
    $("#empty-items p").textContent = byStock
      ? "Chưa có món nào ở tình trạng này. Thử chọn tình trạng khác."
      : state.saved
      ? (savedItems().length ? "Không có món đã lưu nào khớp điều kiện đang chọn." : "Chưa lưu món nào. Bấm Lưu ở thẻ món để lưu.")
      : foundShops.length
      ? `Chưa có món nào khớp trên trang. Có ${foundShops.length} shop phù hợp.`
      : "Chưa có món nào khớp. Thử chọn khu vực khác hoặc bỏ bớt điều kiện.";
    $("#empty-items button").textContent = byStock ? "Bỏ lọc tình trạng"
      : !state.saved && foundShops.length ? `Xem ${foundShops.length} shop phù hợp` : "Xóa bộ lọc";

    $("#shops").innerHTML = foundShops.slice(0, shown.shops).map(shopCard).join("");
    $("#more").hidden = foundShops.length <= shown.shops;
    $("#empty").hidden = foundShops.length > 0;

    const on = active();
    $("#active").innerHTML = on.map(([key, label]) =>
      `<li><button type="button" class="chip" data-drop="${key}" aria-label="${esc(`${label}, bỏ lọc`)}">${esc(label)} <span class="drop">Bỏ lọc</span></button></li>`).join("");
    $("#active-row").hidden = !on.length;
    const inSheet = on.filter(([key]) => ["area", "stock", "priced"].includes(key)).length + (onItems && state.sort ? 1 : 0);
    $("#filter-count").textContent = `(${inSheet})`;
    $("#filter-count").hidden = !inSheet;

    $("#saved-toggle").setAttribute("aria-pressed", state.saved);
    if (hero.elements.q.value !== state.q) hero.elements.q.value = state.q;
    hero.elements.area.value = filters.elements.area.value = state.area;
    syncHero();
    filters.elements.priced.checked = state.priced;
    filters.elements.stock.value = state.stock;
    filters.elements.sort.value = state.sort;
    syncPicks(); // gán .value không phát sự kiện
    filters.elements.stock.parentElement.hidden = !onItems;
    filters.elements.sort.parentElement.hidden = !onItems;
    for (const b of document.querySelectorAll("[data-type]")) b.setAttribute("aria-pressed", b.dataset.type === state.type);
  }

  // Đang cuộn sâu trong danh sách thì đưa đầu danh sách về lại màn hình.
  function refresh(change) {
    Object.assign(state, change);
    renderList();
    if (!home.hidden && anchor.getBoundingClientRect().top < $(".site-header").offsetHeight) anchor.scrollIntoView();
  }

  // Đổi điều kiện lọc thì danh sách quay về trang đầu.
  function update(change) {
    shown.items = shown.shops = PAGE_SIZE;
    refresh(change);
  }

  const clearFilters = () => update({ q: "", type: "", area: "", priced: false, stock: "", saved: false });

  /* --- Trang shop --- */

  function renderShop(shop) {
    const own = items.filter((i) => i.shop === shop);
    const shared = (s) => s.types.filter((t) => shop.types.includes(t)).length;
    const similar = shops.filter((s) => s !== shop && shop.area && s.area === shop.area && shared(s))
      .sort((a, b) => shared(b) - shared(a)).slice(0, 3);
    const tel = (p) => (digits(p) ? `<a href="tel:${digits(p)}">${esc(p)}</a>` : esc(p));
    const external = (url, text) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(text)}</a>`;
    const facts = [
      ["Địa chỉ", esc(fullAddress(shop))],
      ["Điện thoại", tel(shop.phone)],
      ["Số khác", shop.phones.map(tel).join("<br>")],
      ["Giờ mở cửa", esc(shop.hours)],
      ["Giá tham khảo", [shop.price === null ? "" : `Từ ${money(shop.price)}`, esc(shop.priceNote)].filter(Boolean).join("<br>")],
      ["Website", shop.website && external(shop.website, new URL(shop.website).hostname.replace(/^www\./, ""))],
      ["Facebook", shop.facebook && external(shop.facebook, "Trang Facebook")],
    ].filter(([, value]) => value);
    const kind = shop.sourceKind || (shop.source ? "trang nguồn" : "");
    const source = [
      kind && `Nguồn: ${shop.source ? external(shop.source, kind) : esc(kind)}`,
      shop.checked && `${kind ? "kiểm" : "Kiểm"} tra ngày ${esc(shop.checked)}`,
    ].filter(Boolean).join(", ");
    const type = !own.some(realPhoto) && typeImage(shop, types);
    const advice = shop.sourceKind === "Bài tổng hợp" ? "Thông tin từ bài viết, nên gọi trước khi đến." : "Nên gọi trước khi đến.";

    view.innerHTML = `<div class="wrap shop-page">
      <a class="back" href="#/">Về danh sách shop</a>
      <div class="shop-hero">
        <div>
          <h1 tabindex="-1">${esc(shop.name)}</h1>
          ${ratingSlot(shop.id)}
          ${pills(shop.types)}
          ${shop.intro ? `<p>${esc(shop.intro)}</p>` : ""}
          <div class="actions">${contact(shop)}
            <button type="button" class="btn" id="ask">Chép tin nhắn</button></div>
          <textarea id="ask-text" readonly rows="4" aria-label="Tin nhắn hỏi thuê" hidden></textarea>
          <p class="muted">${source ? source + ". " : ""}${advice}</p>
        </div>
        <dl>${facts.map(([term, value]) => `<div><dt>${term}</dt><dd>${value}</dd></div>`).join("")}</dl>
      </div>
      ${mapBlock(shop)}
      ${type ? `${illustration(type)}<p class="muted">Chưa có ảnh món đồ của shop này. Xem ảnh trên trang của shop hoặc nhắn shop gửi ảnh.</p>` : ""}
      ${own.length ? `<h2>Đồ của shop (${own.length} món)</h2><ul class="grid">${own.map(card).join("")}</ul>` : ""}
      <section class="reviews"></section>
      ${similar.length ? `<h2>Shop tương tự ở ${esc(shop.area)}</h2><ul class="shop-grid">${similar.map(shopCard).join("")}</ul>` : ""}</div>`;
    mountReviews($(".reviews", view), shop);

    const wanted = shop.types.includes(state.type) ? lowerFirst(spoken(state.type)) : "đồ";
    wireCopy($("#ask", view), $("#ask-text", view), () =>
      `Chào ${shop.name}, mình muốn hỏi thuê ${wanted}. Shop cho mình xin mẫu, giá thuê và tiền cọc ạ?`);
  }

  /* --- Chi tiết món --- */

  const priceTag = (i) => (i.price === null ? '<span class="price none">Hỏi shop giá thuê</span>' : `<span class="price big">${esc(priceText(i))}</span>`);
  const perDay = (i) => { const d = docDonVi(i.unit); return i.price !== null && d?.ngay === 1 && d.them === 100; };
  // Câu dưới giá khi một lượt nhiều ngày.
  const turnNote = (i) => {
    const d = docDonVi(i.unit);
    if (i.price === null || !(d?.ngay > 1)) return "";
    return `Giá cho ${d.ngay} ngày, tính cả ngày nhận và ngày trả. ${d.them === null ? "Thuê ít hoặc nhiều hơn thì chia đều theo ngày." : `Thuê ít hơn thì chia đều theo ngày, mỗi ngày thêm tính ${d.them}%.`}`;
  };
  const TRIAL = "Hệ thống đang chạy thử. Đơn chỉ chắc chắn khi shop xác nhận, bạn nên gọi shop nếu cần gấp.";
  const promoText = (p) => `Mã ${p.ma}: giảm ${p.phanTram.toLocaleString("vi-VN")}% khi đặt qua website`;

  function renderItem(item, back) {
    const today = todayVN(), last = addDays(today, 180);
    // Món của shop khác lên trước để so giá giữa các shop.
    const similar = sortItems(items.filter((i) => i.type === item.type && i !== item), "asc")
      .sort((a, b) => (a.shop === item.shop) - (b.shop === item.shop)).slice(0, 4);
    const viewed = parseSaved(readRaw(VIEWED_KEY));
    const seen = viewedRow(viewed, items, [item, ...similar]);
    storeViewed(viewedAfter(viewed, item.id));
    const facts = () => [
      ["Tiền cọc", item.deposit === null ? "" : depositText(item.deposit)],
      ["Màu", esc(item.color)],
      ["Dịp", esc(item.occasions.join(", "))],
    ].filter(([, value]) => value).map(([term, value]) => `<div><dt>${term}</dt><dd>${value}</dd></div>`).join("");
    view.innerHTML = `<div class="wrap item-page">
      <a class="back" href="${esc(back)}">${back.startsWith("#/shop/") ? "Quay lại shop" : back === ORDERS ? "Quay lại đơn của tôi" : "Quay lại danh sách"}</a>
      <div class="detail">
        ${gallery(item)}
        <div class="info">
          <p class="muted">${esc(spoken(item.type))}</p>
          <h1 tabindex="-1">${esc(item.name)}</h1>
          <p><a class="shop-link" href="${esc(shopHref(item.shop))}">${esc(item.shop.name)}</a>${item.shop.area ? `<span class="muted">, ${esc(item.shop.area)}</span>` : ""} ${ratingSlot(item.shop.id, item.id)}</p>
          <div class="booking">
            <div class="price-row"></div>
            <p class="muted" id="turn-note"></p>
            <div id="sizes"></div>
            <p class="error" id="size-error" role="alert"></p>
            <p class="muted" id="stock-note"></p>
            <p class="notice" id="stock-out" hidden></p>
            <form id="book" novalidate>
              <div class="lich" id="lich" role="group" aria-label="Lịch đặt thuê" aria-describedby="cost">
                <dl class="lich-chon"><div><dt>Ngày nhận</dt><dd id="lich-from"></dd></div><div><dt>Ngày trả</dt><dd id="lich-to"></dd></div></dl>
                <div class="lich-head"><button type="button" data-thang="-1" aria-label="Tháng trước">‹</button><strong id="lich-month" aria-live="polite"></strong><button type="button" data-thang="1" aria-label="Tháng sau">›</button></div>
                <div class="lich-tuan" aria-hidden="true">${["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((d) => `<span>${d}</span>`).join("")}</div>
                <div class="lich-ngay" id="lich-days"></div>
                <ul class="lich-chu">${[["trong", "Còn trống"], ["giu", "Đang có người giữ"], ["het", "Đã có người thuê"], ["chon", "Ngày bạn chọn"]].map(([c, text]) => `<li><i class="${c}" aria-hidden="true"></i>${text}</li>`).join("")}</ul>
              </div>
              <p id="lich-note" role="status"></p>
              <input type="hidden" id="from"><input type="hidden" id="to">
              <p id="cost" aria-live="polite"></p>
              <label>Lời nhắn cho shop (không bắt buộc)<textarea id="note" rows="1" maxlength="300" placeholder="Ví dụ: mình cao 1m60, nặng 50kg"></textarea></label>
              <p class="muted" id="promo"></p>
              <div class="buy">
                <button class="btn primary" id="order">Đặt thuê</button>
                <button type="button" class="btn txt" data-label="Lưu món này" ${saveAttrs(item)}><span>${saved.has(item.id) ? "Đã lưu" : "Lưu món này"}</span></button>
                <button type="button" class="btn txt" data-contact aria-expanded="false" aria-controls="contact">Liên hệ shop</button>
              </div>
              <p class="trial">${TRIAL}</p>
            </form>
            <div id="contact" hidden>
              <div class="actions">${contact(item.shop, false)}
                <button type="button" class="btn" id="copy">Chép tin nhắn hỏi thuê</button></div>
              <textarea id="copy-text" readonly rows="4" aria-label="Tin nhắn hỏi thuê" hidden></textarea>
            </div>
          </div>
          <dl class="facts"></dl>
          ${item.desc ? `<p>${esc(item.desc)}</p>` : ""}
        </div>
      </div>
      <section class="reviews"></section>
      ${similar.length ? `<h2>So với món cùng loại</h2><ul class="grid">${similar.map(card).join("")}</ul>` : ""}
      ${seen.length ? `<h2>Bạn vừa xem</h2><ul class="grid">${seen.map(card).join("")}</ul>` : ""}
      <div class="buy-bar"><span></span><button type="button" class="btn primary" data-order>Đặt thuê</button></div></div>`;
    mountReviews($(".reviews", view), item.shop, item);

    const from = $("#from", view), to = $("#to", view), cost = $("#cost", view), order = $("#order", view);
    // Đã bấm đặt thì báo cả lỗi "chưa chọn ngày".
    const count = (asked) => {
      const check = checkDates(from.value, to.value, today);
      const complete = from.value && to.value;
      const turn = item.price === null ? null : docDonVi(item.unit); // null: không tính được trên web
      const c = !check.error && turn ? rentalCost(item.price, item.deposit, from.value, to.value, item.unit) : null;
      const bad = check.error && (asked === true || complete || (from.value && from.value < today));
      cost.className = bad ? "error" : "";
      $("#lich", view).classList.toggle("loi", Boolean(bad));
      cost.textContent = bad ? check.error
        : check.error ? (turn ? "Chọn ngày nhận và ngày trả để tính tiền." : `Chọn ngày muốn thuê${item.price === null ? ", shop sẽ báo giá" : ""}.`)
        : !c ? `${check.days} ngày. ${item.price === null ? "Shop sẽ báo giá" : "Shop xác nhận tổng tiền"}.`
        : (perDay(item) ? `${c.days} ngày × ${money(item.price)} = ${money(c.rent)}`
          : c.days === turn.ngay ? `Thuê ${c.days} ngày: ${money(c.rent)}`
          : c.days < turn.ngay || turn.them === null ? `Thuê ${c.days} ngày: ${money(c.rent)} (chia theo ngày từ giá ${money(item.price)} cho ${turn.ngay} ngày)`
          : `Thuê ${c.days} ngày: ${money(c.rent)}, gồm ${c.days - turn.ngay} ngày thêm × ${money(Math.round((item.price * turn.them) / 100))}`)
          + (item.deposit === null ? ". Chưa gồm tiền cọc, hỏi shop."
            : item.deposit === 0 ? ". Không cần cọc."
            : `, cộng cọc ${money(item.deposit)} (hoàn lại khi trả đồ). Cần chuẩn bị ${money(c.total)}.`);
      return check;
    };
    // Bảng size nằm ngay dưới giá, ngoài form đặt; đọc thẳng ô đang chọn.
    const chosen = () => $('[name="size"]:checked', view)?.value || "";
    const needSize = () => item.sizes.length > 0 && !chosen();
    // Bảng chọn size: cột số đo chỉ hiện khi có size ghi số đó, cột kho chỉ hiện khi mọi size đều ghi số bộ.
    const sizeTable = () => {
      if (!item.sizes.length) return '<p class="muted">Shop chưa ghi size. Nhắn chiều cao, cân nặng cho shop khi đặt.</p>';
      const columns = [["bust", "Ngực"], ["waist", "Eo"], ["hip", "Mông"], ["cao", "Cao"], ["nang", "Nặng"]]
        .filter(([key]) => item.soDo?.some((r) => r[key]));
      // Điện thoại: cao, nặng không đủ chỗ thành cột nên gộp xuống dòng hai (ô .phu) của cùng hàng.
      const two = (key) => key === "cao" || key === "nang", hai = columns.some(([key]) => two(key));
      const row = (size) => {
        const k = item.kho?.find((x) => x.size === size), measures = item.soDo?.find((r) => r.size === size);
        const stock = !k ? "" : !k.qty ? "Hết hàng" : rented(item) || k.out >= k.qty ? "Đang cho thuê" : `Còn ${k.qty - k.out} bộ`;
        const phu = [measures?.cao && `cao ${measures.cao} cm`, measures?.nang && `nặng ${measures.nang} kg`].filter(Boolean).join(", ");
        return `<tr${size.length > 4 ? ' class="dai"' : ""}><th scope="row"><label><input class="sr" type="radio" name="size" form="book" value="${esc(size)}"${k && !k.qty ? " disabled" : ""}>${esc(size)}</label></th>`
          + columns.map(([key]) => `<td${two(key) ? ' class="so2"' : ""}>${esc(measures?.[key] || "–")}</td>`).join("")
          + (item.kho ? `<td class="ton">${stock}</td>` : "") + (phu ? `<td class="phu">${esc(phu[0].toUpperCase() + phu.slice(1))}</td>` : "") + "</tr>";
      };
      return `<table class="size-table${hai ? " hai" : ""}"><caption class="sr">Chọn size</caption><thead><tr><th scope="col">Size</th>`
        + columns.map(([key, name]) => `<th scope="col"${two(key) ? ' class="so2"' : ""}>${name}</th>`).join("") + (item.kho ? '<th scope="col" class="ton">Trong kho</th>' : "")
        + `</tr></thead><tbody>${item.sizes.map(row).join("")}</tbody></table>`;
    };
    const paintOrderText = () => {
      order.textContent = $("[data-order]", view).textContent = chosen() ? `Đặt thuê size ${chosen()}` : "Đặt thuê";
    };
    let drawnSizes = "";
    // Chỉ vẽ lại khi size hoặc kho đổi; giữ ô đang chọn và tiêu điểm.
    const paintSizes = () => {
      const box = $("#sizes", view), html = sizeTable();
      if (html === drawnSizes) return;
      drawnSizes = html;
      const picked = chosen(), focused = box.contains(document.activeElement) ? document.activeElement.value : null;
      box.innerHTML = html;
      const radios = [...box.querySelectorAll('[name="size"]')];
      const keep = radios.find((r) => r.value === picked && !r.disabled) || (radios.length === 1 && !radios[0].disabled && radios[0]);
      if (keep) keep.checked = true;
      radios.find((r) => r.value === focused)?.focus({ preventScroll: true });
    };
    /* --- Lịch: ô ngày như sơ đồ ghế; ngày chọn nằm ở hai ô ẩn from, to --- */
    const lich = $("#lich", view), grid = $("#lich-days", view);
    // month: tháng đang xem; at: ngày giữ tabindex; say: câu nói về lần chọn của khách.
    let month = today.slice(0, 7), at = "", say = "", drawnDays = "";
    // Đơn chắc và chỗ đang giữ còn hạn đều chiếm đồ.
    const free = (day) => freeOn(item, [...(Array.isArray(busy[item.id]) ? busy[item.id] : []), ...liveHolds(holdRanges[item.id])], day, chosen());
    const full = (day) => !free(day);
    // Hết đồ chỉ vì đang có người giữ chỗ.
    const onHold = (day) => full(day) && freeOn(item, busy[item.id], day, chosen()) > 0;
    const held = (day) => {
      if (!onHold(day)) return "";
      const until = freeAgain(item, busy[item.id], liveHolds(holdRanges[item.id]), day, chosen());
      return `Ngày ${showDay(day).slice(0, 5)} đang có người giữ chỗ, ${until ? `thử lại sau ${showUntil(until)} hoặc ` : ""}chọn ngày khác.`;
    };
    const dayCell = (day, tab) => {
      const off = day < today || day > last, n = off ? 0 : free(day), giu = !off && !n && onHold(day), het = !off && !n && !giu;
      const part = item.qty > 1 && n > 0 && n < freeOn(item, [], day, chosen());
      const picked = day === from.value || day === to.value, between = day > from.value && day < to.value && from.value !== "";
      const state = off ? "không đặt được" : het ? "đã có người thuê" : giu ? "đang có người giữ chỗ" : part ? `còn ${n}` : "còn trống";
      const thu = ["Chủ nhật", "Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy"][new Date(day + "T00:00:00Z").getUTCDay()];
      const cls = [het && "het", giu && "giu", between && "giua"].filter(Boolean).join(" ");
      return `<button type="button" data-ngay="${day}" tabindex="${day === tab ? 0 : -1}" aria-label="${thu} ${showDay(day)}, ${state}"${cls ? ` class="${cls}"` : ""}`
        + `${off ? " disabled" : ` aria-pressed="${picked || between}"`}${het || giu ? ' aria-disabled="true"' : ""}${day === today ? ' aria-current="date"' : ""}>`
        + `<b>${Number(day.slice(8))}${day.slice(0, 7) === month ? "" : "/" + Number(day.slice(5, 7))}</b><small>${het ? "Hết" : giu ? "Giữ" : part ? `Còn ${n}` : ""}</small></button>`;
    };
    const setText = (el, text) => {
      if (el.textContent !== text) el.textContent = text;
    };
    // Ô đầu là thứ hai của tuần có ngày 1; tháng này thì từ tuần này, bỏ các tuần đã qua.
    // Luôn đủ 6 tuần, nối sang tháng sau, nên đổi tháng không đẩy phần dưới.
    const firstCell = () => {
      const day = month + "-01" < today ? today : month + "-01";
      return addDays(day, -((new Date(day + "T00:00:00Z").getUTCDay() + 6) % 7));
    };
    const inView = (day) => day >= firstCell() && day <= addDays(firstCell(), 41);
    const paintCal = () => {
      // Đổi size hoặc có dữ liệu mới: khoảng đã chọn có ngày kín thì bỏ.
      for (let d = from.value; d && d <= (to.value || from.value); d = addDays(d, 1)) {
        if (!full(d)) continue;
        say = `Ngày ${showDay(d).slice(0, 5)} ${onHold(d) ? "đang có người giữ chỗ" : "đã hết đồ"}${chosen() ? ` size ${chosen()}` : ""}, chọn lại ngày.`;
        from.value = to.value = "";
      }
      const start = firstCell();
      const tab = [at, from.value, today].find((day) => day && inView(day)) || month + "-01";
      const html = Array.from({ length: 42 }, (_, i) => dayCell(addDays(start, i), tab)).join("");
      if (html !== drawnDays) {
        const focused = grid.contains(document.activeElement);
        grid.innerHTML = drawnDays = html;
        if (focused) $('[tabindex="0"]', grid).focus({ preventScroll: true });
      }
      setText($("#lich-month", view), `Tháng ${Number(month.slice(5))}, ${month.slice(0, 4)}`);
      $('[data-thang="-1"]', view).setAttribute("aria-disabled", month <= today.slice(0, 7));
      $('[data-thang="1"]', view).setAttribute("aria-disabled", month >= last.slice(0, 7));
      setText($("#lich-from", view), from.value ? showDay(from.value) : "Chọn trên lịch");
      setText($("#lich-to", view), to.value ? showDay(to.value) : "Chọn trên lịch");
      setText($("#lich-note", view), say || (from.value && !to.value ? "Chọn ngày trả. Thuê một ngày thì bấm lại ngày đó."
        : lichState === "tai" ? "Đang tải lịch đã đặt..."
        : lichState === "loi" ? "Chưa tải được lịch đã đặt, shop sẽ xác nhận ngày cho bạn." : ""));
    };
    const focusDay = () => $('[tabindex="0"]', grid).focus();
    grid.addEventListener("click", (e) => {
      const day = e.target.closest("button:enabled")?.dataset.ngay;
      if (!day) return;
      const next = pickDay(from.value, to.value, day, full, held);
      [from.value, to.value, say, at] = [next.from, next.to, next.note, day];
      paintCal();
      count();
    });
    grid.addEventListener("focusin", (e) => (at = e.target.dataset.ngay));
    grid.addEventListener("keydown", (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
      if (!step || !e.target.dataset.ngay) return;
      e.preventDefault();
      const day = addDays(e.target.dataset.ngay, step);
      if (day < today || day > last) return;
      at = day;
      if (!inView(day)) month = day.slice(0, 7);
      paintCal();
      focusDay();
    });
    for (const button of lich.querySelectorAll("[data-thang]")) {
      button.addEventListener("click", () => {
        if (button.getAttribute("aria-disabled") === "true") return;
        month = new Date(Date.UTC(month.slice(0, 4), month.slice(5) - 1 + Number(button.dataset.thang), 1)).toISOString().slice(0, 7);
        paintCal();
      });
    }

    $("#sizes", view).addEventListener("change", () => {
      $("#size-error", view).textContent = "";
      say = "";
      paintCal();
      count();
      paintOrderText();
    });
    // Bấm chỗ nào trên dòng cũng chọn được size đó.
    $("#sizes", view).addEventListener("click", (e) => {
      if (!e.target.closest("label")) e.target.closest("tbody tr")?.querySelector("input:enabled:not(:checked)")?.click();
    });

    const submit = () => {
      if (item.qty === 0) return;
      if (needSize()) {
        $("#size-error", view).textContent = "Chọn size muốn thuê.";
        return $('[name="size"]:enabled', view)?.focus();
      }
      const check = count(true);
      if (check.error) return focusDay();
      if (!API_URL) {
        cost.className = "error";
        cost.textContent = "Đặt thuê trực tuyến chưa được bật.";
        return;
      }
      const size = chosen();
      account.book(item, { ngayNhan: from.value, ngayTra: to.value, ghiChu: clean($("#note", view).value), ...(size ? { size } : {}) });
    };
    $("#book", view).addEventListener("submit", (e) => {
      e.preventDefault();
      submit();
    });
    // Thanh dưới (điện thoại): chưa chọn size hay ngày thì đưa tới ô đó.
    $("[data-order]", view).addEventListener("click", () => {
      if (needSize()) $("#sizes", view).scrollIntoView({ block: "center" });
      else if (checkDates(from.value, to.value, today).error) lich.scrollIntoView({ block: "center" });
      submit();
    });

    const panel = $("#contact", view), opener = $("[data-contact]", view);
    opener.addEventListener("click", () => {
      panel.hidden = !panel.hidden;
      opener.setAttribute("aria-expanded", !panel.hidden);
    });

    $(".gallery", view).parentElement.addEventListener("click", (e) => {
      const thumb = e.target.closest("[data-photo]");
      if (!thumb) return;
      const src = item.photos[thumb.dataset.photo], frame = $(".detail-photo .frame", view);
      frame.innerHTML = photo({ ...item, img: src }, false) + sample(item, src);
      for (const other of view.querySelectorAll("[data-photo]")) other.toggleAttribute("aria-current", false);
      thumb.setAttribute("aria-current", "true");
    });

    let pictures = JSON.stringify(item.photos);
    // Phần đổi theo máy chủ; vẽ lại riêng để ngày đã chọn và chữ đang gõ giữ nguyên.
    paintItem = () => {
      $(".price-row", view).innerHTML = priceTag(item) + stockChip(item);
      $("#turn-note", view).textContent = turnNote(item);
      $(".buy-bar span", view).innerHTML = priceTag(item);
      const dl = $(".facts", view);
      dl.innerHTML = facts();
      dl.hidden = !dl.innerHTML;
      // Một dòng dưới bảng size: đơn vị số đo và ai cập nhật.
      const cm = item.soDo?.some((r) => r.bust || r.waist || r.hip || r.cao), kg = item.soDo?.some((r) => r.nang), measured = cm || kg;
      const donVi = cm && kg ? "Số đo tính bằng cm, cân nặng tính bằng kg." : cm ? "Số đo tính bằng cm." : kg && "Cân nặng tính bằng kg.";
      const byShop = item.qtyEdited || item.out;
      const web = !item.stock || byShop ? "" : `Theo web shop${item.shop.checked ? `, kiểm tra ngày ${item.shop.checked}` : ""}. Nên gọi hỏi lại.`;
      $("#stock-note", view).textContent = [donVi,
        item.stock && byShop ? `${measured ? "Số đo và số lượng" : "Số lượng"} do shop cập nhật.` : measured ? "Số đo do shop cập nhật." : "", web].filter(Boolean).join(" ");
      const out = $("#stock-out", view);
      out.hidden = item.stock !== "out" && item.qty !== 0;
      out.textContent = item.qty === 0 ? "Món này đang hết hàng nên chưa đặt được. Hỏi shop ngày có lại."
        : rented(item) ? "Món này đang có người thuê. Bạn vẫn đặt được cho ngày khác."
        : stockText(item) === "Đang cho thuê" ? "Món này đang có người thuê. Hỏi shop ngày trả." : "Món này đang hết hàng. Hỏi shop ngày có lại.";
      order.disabled = $("[data-order]", view).disabled = item.qty === 0;
      paintSizes();
      paintCal(); // sau paintSizes: size đang chọn có thể vừa đổi
      paintOrderText();
      $("#promo", view).textContent = promos.map(promoText).join(". ");
      if (pictures !== JSON.stringify(item.photos)) {
        pictures = JSON.stringify(item.photos);
        $(".gallery", view).outerHTML = gallery(item);
      }
      count();
    };
    paintItem();

    wireCopy($("#copy", view), $("#copy-text", view), () => [
      `Chào ${item.shop.name}, mình muốn hỏi thuê "${item.name}".`,
      chosen() && `Size: ${chosen()}.`,
      from.value && `Ngày nhận: ${showDay(from.value)}.`,
      to.value && `Ngày trả: ${showDay(to.value)}.`,
      "Shop cho mình xin thông tin giá thuê và tiền cọc ạ?",
    ].filter(Boolean).join(" "));
  }

  /* --- Máy chủ --- */

  // Thay thẻ tại chỗ: không chạy lại hiệu ứng, không mất chỗ đang cuộn, tiêu điểm hay chữ đang gõ.
  function patchCards(changed) {
    const hrefs = new Map(changed.map((i) => [itemHref(i), i]));
    for (const el of document.querySelectorAll("li.card")) {
      const item = hrefs.get($("a", el)?.getAttribute("href"));
      if (!item) continue;
      const at = el.contains(document.activeElement) ? (document.activeElement.matches("a") ? "a" : ".save") : "";
      const next = document.createRange().createContextualFragment(card(item)).firstElementChild;
      el.replaceWith(next);
      if (at) $(at, next).focus({ preventScroll: true });
    }
  }

  // Lỗi thì danh mục trong file vẫn dùng bình thường.
  async function loadServer() {
    if (!API_URL || Date.now() - loadedAt < 20000) return;
    loadedAt = Date.now();
    const lan = ++lanTai; // câu trả lời của lần gọi cũ (vd. trước khi gửi đơn) thì bỏ
    const som = goiSom;
    goiSom = null; // chỉ dùng một lần; lần sau gọi mới
    let data;
    try {
      data = await (som || goi("danhMuc"));
    } catch (err) {
      if (lan !== lanTai) return;
      loadedAt = 0;
      console.warn("Không tải được phần cập nhật từ máy chủ:", err.code);
      if (lichState === "tai") {
        lichState = "loi";
        paintItem?.();
      }
      return;
    }
    if (lan !== lanTai) return;
    lichState = "xong";
    apDanhMuc(data);
    try {
      localStorage.setItem(DANH_MUC, JSON.stringify(data));
    } catch { /* bị chặn hoặc đầy thì thôi */ }
  }

  // Áp một bản danhMuc lên danh mục trong file; áp lại bản mới thì phần không còn sẽ mất.
  function apDanhMuc(data) {
    const changed = [];
    for (const item of items) {
      const next = withEdit(base.get(item.id), data.sua?.[item.id], data.dangThue?.[item.id], data.dangThueSize?.[item.id]);
      if (next.price !== item.price || next.deposit !== item.deposit || next.qty !== item.qty || JSON.stringify(next.kho) !== JSON.stringify(item.kho || null) || JSON.stringify(next.soDo) !== JSON.stringify(item.soDo || null) || next.out !== (item.out || 0) || JSON.stringify(next.sizes) !== JSON.stringify(item.sizes) || JSON.stringify(next.photos) !== JSON.stringify(item.photos)) changed.push(item);
      Object.assign(item, next);
    }
    busy = isRecord(data.ban) ? data.ban : {};
    holdRanges = isRecord(data.giu) ? data.giu : {}; // máy chủ bản cũ chưa gửi
    waitHolds();
    promos = data.khuyenMai || [];
    fromServer = serverReviews(data.danhGia, items);
    if (changed.length) {
      patchCards(changed);
      paintHero();
      // Đang lọc hoặc xếp theo giá, tình trạng thì thứ tự có thể đổi.
      if (state.stock || state.priced || state.sort) renderList();
    }
    paintItem?.();
    paintReviews();
  }

  // Chỗ giữ sớm nhất hết hạn thì vẽ lại lịch, rồi chờ mốc kế.
  function waitHolds() {
    clearTimeout(holdTimer);
    const now = Date.now(), next = Math.min(...Object.values(holdRanges).flatMap((h) => liveHolds(h, now).map((r) => r[3])));
    if (!Number.isFinite(next)) return;
    holdTimer = setTimeout(() => {
      paintItem?.();
      waitHolds();
    }, Math.min(next - now + 500, 2147483647));
  }

  /* --- Điều hướng --- */

  const ORDERS = "#/don-cua-toi";
  // current: hash đang hiện; baseHash: trang (chủ hoặc shop) để nút quay lại trỏ về; clicked: liên kết món vừa bấm.
  let current = null, baseHash = "#/", pendingScroll = "", clicked = null;
  const scrolls = new Map();

  function showMessage(title, body) {
    home.hidden = true;
    view.hidden = false;
    view.innerHTML = pageMessage(title, body);
  }

  // Trả id trong "#/<kind>/<id>", hoặc null nếu hash không thuộc loại đó.
  function hashId(hash, kind) {
    const prefix = `#/${kind}/`;
    if (!hash.startsWith(prefix)) return null;
    try {
      return decodeURIComponent(hash.slice(prefix.length));
    } catch {
      return "";
    }
  }

  const itemOf = (hash) => items.find((i) => i.id === hashId(hash, "do"));

  function show(hash, from) {
    const item = itemOf(hash);
    const id = hashId(hash, "shop");
    const shop = shops.find((s) => s.id === id);
    const isOrders = hash === ORDERS;
    const isHome = !isOrders && id === null && hashId(hash, "do") === null;
    paintItem = null;
    account.leaveOrders();
    home.hidden = !isHome;
    view.hidden = isHome;
    if (isHome) view.innerHTML = ""; // để thanh mua hàng của trang món không còn chiếm chỗ
    let top = 0;
    if (item) {
      document.title = `${item.name} | ${SITE}`;
      renderItem(item, baseHash);
    } else {
      // Quay từ trang món về đúng chỗ đang xem; trang chủ thì luôn nhớ chỗ cũ.
      if (isHome || (shop && hash === baseHash && from && itemOf(from))) top = scrolls.get(hash) || 0;
      if (isHome) document.title = homeTitle;
      else if (isOrders) {
        document.title = `Đơn của tôi | ${SITE}`;
        account.showOrders(view);
      } else if (shop) {
        document.title = `${shop.name} | ${SITE}`;
        renderShop(shop);
      } else {
        document.title = `Không tìm thấy | ${SITE}`;
        showMessage("Không tìm thấy", 'Shop hoặc món đồ này không có trong danh sách. <a href="#/">Về danh sách shop</a>');
      }
      baseHash = hash;
    }
    scrollTo({ top, behavior: "instant" });
    loadServer();
    if (pendingScroll && isHome) {
      document.getElementById(pendingScroll).scrollIntoView({ behavior: "instant" });
      pendingScroll = "";
    } else if (from !== null) {
      const heading = item ? $("h1", view) : null;
      const card = !item && itemOf(from) && originLink(from);
      // Đang xem "Đã lưu" mà bỏ lưu ở trang món thì thẻ cũ không còn, đưa focus về chỗ gần đó.
      const gone = isHome && state.saved && itemOf(from) && !saved.has(itemOf(from).id);
      const target = heading || (gone ? $("#items .save") || $("#empty-items button") : card || (!isHome && $("h1", view)));
      if (target) target.focus({ preventScroll: true });
    }
  }

  // Liên kết món (đang hiện trên trang) ứng với hash; ưu tiên đúng cái đã bấm.
  function originLink(hash) {
    const root = home.hidden ? view : home;
    if (clicked?.isConnected && root.contains(clicked) && clicked.getAttribute("href") === hash) return clicked;
    return [...root.querySelectorAll("a[href]")].find((a) => a.getAttribute("href") === hash && a.offsetParent);
  }

  function route() {
    const hash = location.hash || "#/";
    const from = current;
    if (hash === from) return;
    if (from !== null) scrolls.set(from, scrollY);
    current = hash;
    const toItem = itemOf(hash), fromItem = from !== null && itemOf(from);
    if (from === null || !document.startViewTransition || reduced.matches) return show(hash, from);
    // Ảnh của thẻ vừa bấm "bay" sang ảnh lớn (và ngược lại khi quay về); tên chuyển cảnh chỉ đặt trên hai ảnh đó.
    let named;
    const name = (img) => {
      if (named) named.style.viewTransitionName = "";
      named = img;
      if (img) img.style.viewTransitionName = "photo";
    };
    // Thẻ nằm ngoài màn hình thì không bay (bấm Quay lại mà món đó có ở "Bạn vừa xem" cuối trang).
    const seen = (img) => { const r = img?.getBoundingClientRect(); return r && r.bottom > 0 && r.top < innerHeight ? img : null; };
    if (toItem) name(seen(originLink(hash)?.querySelector("img")) || (clicked?.getAttribute("href") === hash ? clicked.querySelector("img") : null));
    else if (fromItem) name($(".detail-photo img", view));
    const transition = document.startViewTransition(() => {
      name(null);
      show(hash, from);
      if (toItem) name($(".detail-photo img", view));
      else if (fromItem) name(originLink(from)?.querySelector("img"));
    });
    transition.ready.catch(() => {}); // tab đang ẩn thì trình duyệt bỏ hiệu ứng
    transition.finished.finally(() => name(null)).catch(() => {});
  }

  // Cuộn tới một mục của trang chủ; đang ở trang khác thì về trang chủ trước.
  function goHome(target) {
    if (!home.hidden) return document.getElementById(target).scrollIntoView();
    pendingScroll = target;
    location.hash = "#/";
  }

  // Chọn loại ở ô ảnh: hiện danh sách loại đó, chip tương ứng được kéo vào tầm nhìn.
  function pickType(type) {
    update({ type, saved: false, tab: items.length ? "items" : "shops" });
    chips.scrollLeft = $('[aria-pressed="true"]', chips).offsetLeft - 16;
    goHome("ds-shop");
  }

  async function start() {
    // Hỏi máy chủ ngay, song song với đọc file Excel.
    if (API_URL) (goiSom = goi("danhMuc")).catch(() => {}); // lỗi do loadServer() báo
    const data = await loadPage(showMessage);
    if (!data) return;
    ({ shops, types, reviews: sheetReviews } = data);
    loadReviews();
    $("#notice").hidden = !data.fallback;
    for (const item of data.items) base.set(item.id, item);
    items = data.items.map((item) => withEdit(item));
    account = initKhach({ find: (id) => items.find((i) => i.id === id), itemHref, priceText, perDay, trial: TRIAL, codes: () => promos, promoText,
      refresh: () => { loadedAt = 0; loadServer(); } }); // vẽ lại lịch sau khi gửi đơn hoặc bị từ chối vì kín
    // Bấm Back về từ trang quản trị thì trình duyệt có thể giữ trang cũ.
    addEventListener("pageshow", (e) => {
      if (e.persisted) loadServer();
    });
    history.scrollRestoration = "manual";

    mountHero();
    mountPicks();
    renderStatic();
    renderList();
    paintSaved();

    hero.addEventListener("input", () => update({ q: hero.elements.q.value, area: hero.elements.area.value, saved: false }));
    hero.addEventListener("submit", (e) => {
      e.preventDefault();
      goHome("ds-shop");
    });
    mountSuggest();
    document.addEventListener("click", (e) => {
      clicked = e.target.closest('a[href^="#/do/"]') || clicked;
      const button = e.target.closest("[data-save]");
      if (button) toggleSave(button);
    });
    // Bấm lần nữa khi đang xem món đã lưu thì bỏ lọc; bật thì bỏ các điều kiện khác cho khớp số trên nút.
    $("#saved-toggle").addEventListener("click", () => {
      if (state.saved && !home.hidden) return update({ saved: false });
      update({ q: "", type: "", area: "", priced: false, stock: "", saved: items.length > 0, tab: items.length ? "items" : "shops" });
      goHome("ds-shop");
    });

    const [prev, next] = document.querySelectorAll(".slide-by");
    const ends = () => {
      prev.setAttribute("aria-disabled", track.scrollLeft < 12);
      next.setAttribute("aria-disabled", track.scrollLeft > track.scrollWidth - track.clientWidth - 12);
    };
    // Mỗi lần bấm trượt đúng một màn thẻ.
    for (const [button, dir] of [[prev, -1], [next, 1]]) {
      button.addEventListener("click", () => track.scrollBy({ left: dir * (track.clientWidth - 8) }));
    }
    track.addEventListener("scroll", ends);
    new ResizeObserver(ends).observe(track);

    filters.addEventListener("input", () => update({ area: filters.elements.area.value, priced: filters.elements.priced.checked,
      stock: filters.elements.stock.value, sort: filters.elements.sort.value }));
    filters.addEventListener("submit", (e) => e.preventDefault());
    // Điện thoại: chính form đó được chuyển vào bảng trượt từ dưới lên, không có bản sao thứ hai.
    const narrow = matchMedia("(max-width: 699px)");
    const place = () => {
      if (!narrow.matches && sheet.open) sheet.close();
      $(narrow.matches ? "#sheet-slot" : "#filter-home").append(filters);
    };
    narrow.addEventListener("change", place);
    place();
    $("#filter-open").addEventListener("click", () => sheet.showModal());
    sheet.addEventListener("click", (e) => {
      if (e.target === sheet || e.target.closest("[data-close]")) sheet.close();
    });
    for (const list of [chips, rail]) {
      list.addEventListener("click", (e) => {
        const button = e.target.closest("button");
        if (!button) return;
        if (list === rail) return pickType(button.dataset.type);
        update({ type: button.dataset.type, saved: false });
      });
    }
    $("#active").addEventListener("click", (e) => {
      const button = e.target.closest("[data-drop]");
      if (!button) return;
      const key = button.dataset.drop;
      const at = [...document.querySelectorAll("[data-drop]")].indexOf(button);
      update({ [key]: key === "priced" || key === "saved" ? false : "" });
      // Chip vừa bỏ biến mất: đưa focus sang chip kế bên, hết chip thì về tab đang xem.
      const rest = document.querySelectorAll("[data-drop]");
      (rest[Math.min(at, rest.length - 1)] || (tabs.hidden ? $(".chip", chips) : $("#tab-" + state.tab))).focus({ preventScroll: true });
    });
    tabs.addEventListener("click", (e) => {
      const tab = e.target.closest("[role=tab]");
      if (tab) refresh({ tab: tab.id.slice(4) });
    });
    // Phím mũi tên, Home, End chuyển tab (chỉ có hai tab).
    tabs.addEventListener("keydown", (e) => {
      const next = { ArrowLeft: state.tab === "items" ? "shops" : "items", ArrowRight: state.tab === "items" ? "shops" : "items", Home: "items", End: "shops" }[e.key];
      if (!next) return;
      e.preventDefault();
      refresh({ tab: next });
      $("#tab-" + next).focus();
    });
    $("#clear").addEventListener("click", () => {
      clearFilters();
      $(".chip", chips).focus({ preventScroll: true });
    });
    $("#empty button").addEventListener("click", clearFilters);
    $("#empty-items button").addEventListener("click", () => {
      if (stockHides()) return update({ stock: "" });
      if (state.saved || !filterShops(shops, state).length) return clearFilters();
      refresh({ tab: "shops" });
      $("#tab-shops").focus({ preventScroll: true });
    });
    for (const [button, key] of [["#more", "shops"], ["#more-items", "items"]]) {
      $(button).addEventListener("click", () => {
        shown[key] += PAGE_SIZE;
        renderList();
      });
    }
    for (const button of document.querySelectorAll("[data-scroll]")) {
      button.addEventListener("click", () => goHome(button.dataset.scroll));
    }
    addEventListener("hashchange", route);
    // Áp bản lần trước; hỏng thì bỏ, chờ máy chủ.
    try {
      const cu = JSON.parse(readRaw(DANH_MUC));
      if (isRecord(cu) && (cu.khuyenMai ?? []).every((p) => typeof p.phanTram === "number")) {
        apDanhMuc(cu);
        lichState = "xong";
      }
    } catch {
      apDanhMuc({});
    }
    route();
  }

  start();
}

if (typeof module !== "undefined") {
  module.exports = { norm, esc, parsePrice, safeImg, safeUrl, buildData, filterShops, filterItems, sortItems, interleave, defaultOrder, rentalCost, typeImage, stockOf, stockText,
    safePhoto, photosOf, bigger, measure, depositText, withEdit, parseQty, cleanReviews, serverReviews, ratingOf, parseSaved, storeSaved, viewedAfter, viewedRow, storeViewed, sizeLabel, todayVN, addDays, checkDates, freeOn, pickDay, liveHolds, freeAgain, showUntil, holding, holdText };
}
