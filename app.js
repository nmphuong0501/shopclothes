// ID của Google Sheet (đoạn nằm giữa /d/ và /edit trên đường dẫn). Để trống = dùng file Excel trong thư mục data.
// Sheet phải được chia sẻ "Bất kỳ ai có đường liên kết" thì trang mới đọc được.
const SHEET_ID = "";
// File Excel dự phòng, đường dẫn tương đối để chạy được trên GitHub Pages.
const LOCAL_FILE = "./data/shops.xlsx";

const SITE = "Tủ Đồ Chung";
const PAGE_SIZE = 12;
// Mã đồ hiện ở hàng ảnh đầu trang, theo thứ tự. Mã không còn, chưa có giá hoặc hết hàng thì tự bỏ qua.
const FEATURED = ["D029", "D069", "D331", "D241", "D345", "D127", "D330", "D085", "D023", "D249", "D239", "D089", "D100", "D047", "D011"];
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
const stockText = (i) => (i.qty > 0 ? `Còn ${i.qty}`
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
      price: parsePrice(r["Giá thuê/ngày"]), unit: clean(r["Đơn vị giá"]), deposit: parsePrice(r["Tiền cọc"]),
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

// from, to dạng yyyy-mm-dd; tính cả ngày nhận và ngày trả. Chưa biết tiền cọc thì total chỉ gồm tiền thuê.
function rentalCost(price, deposit, from, to) {
  const utc = (s) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
    const t = m ? Date.UTC(m[1], m[2] - 1, m[3]) : NaN;
    // Ngày không tồn tại (31/02) bị Date.UTC đẩy sang tháng sau nên phải loại.
    return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== s ? NaN : t;
  };
  const days = (utc(to) - utc(from)) / 86400000 + 1;
  if (price === null || !(days >= 1)) return null;
  return { days, rent: days * price, total: days * price + (deposit ?? 0) };
}

/* ---------- Thay đổi mẫu từ trang quản trị (chỉ lưu trên trình duyệt này) ---------- */

const STORE_KEY = "tdc-quan-tri-mau";
const isRecord = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

// Ảnh đã lưu: ảnh tải lên (data URL ảnh) hoặc đường dẫn qua được safeImg.
const safePhoto = (src) => (typeof src !== "string" ? ""
  : /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(src) ? src : safeImg(src));

// Đọc chuỗi đã lưu; hỏng hoặc không đúng định dạng thì coi như chưa sửa gì.
function parseEdits(raw) {
  try {
    const data = JSON.parse(raw);
    if (data?.v === 1 && isRecord(data.items)) return data;
  } catch { /* JSON hỏng */ }
  return { v: 1, items: {} };
}

// Trình duyệt có thể chặn localStorage, khi đó trang chạy như chưa sửa gì.
function readRaw(key = STORE_KEY) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

const readEdits = () => parseEdits(readRaw());

const editOf = (edits, id) => {
  const all = isRecord(edits?.items) ? edits.items : {};
  return Object.hasOwn(all, id) && isRecord(all[id]) ? all[id] : {};
};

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

const photosOf = (item, edit) => editedPhotos(edit?.photos) || (item.img ? [{ src: item.img, hidden: false }] : []);

// Trả về bản sao các món đã áp thay đổi; món gốc giữ nguyên. Phần dữ liệu sai kiểu bị bỏ qua.
function applyEdits(items, edits) {
  return items.map((item) => {
    const edit = editOf(edits, item.id);
    const photos = photosOf(item, edit).filter((p) => !p.hidden).map((p) => p.src);
    const out = { ...item, photos, img: photos[0] || "" };
    if (editedPhotos(edit.photos)) out.edited = true;
    if (edit.price === null || (Number.isFinite(edit.price) && edit.price >= 0)) {
      out.price = edit.price;
      out.edited = true;
    }
    // "status" là kiểu sửa cũ, người dùng có thể còn lưu trong trình duyệt.
    const status = typeof edit.status === "string" && (edit.status === "" || stockOf(edit.status));
    const qty = edit.qty === null || (typeof edit.qty === "number" && parseQty(edit.qty) !== null);
    if (status) out.status = edit.status;
    if (qty) out.qty = edit.qty;
    if (status || qty) {
      out.stock = stockFor(out.qty, out.status);
      out.edited = true;
      if (qty || out.qty == null) out.statusEdited = true;
    }
    return out;
  });
}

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

// Dòng cuối thẻ món: size, quá ba size thì gộp; không có size thì hiện khu vực.
const sizeLabel = (i) => (i.sizes.length > 3 ? "Nhiều size" : i.sizes.join(", ") || i.shop.area);

/* ---------- Đánh giá (bản mẫu: viết trên trang thì chỉ lưu trong trình duyệt này) ---------- */

const REVIEW_KEY = "tdc-danh-gia-mau";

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

function ratingOf(reviews) {
  const count = reviews.length;
  return { count, avg: count ? Math.round((reviews.reduce((sum, r) => sum + r.stars, 0) / count) * 10) / 10 : null };
}

function parseReviews(raw) {
  try {
    const data = JSON.parse(raw);
    if (data?.v === 1) return cleanReviews(data.reviews).map((r) => ({ ...r, local: true }));
  } catch { /* JSON hỏng */ }
  return [];
}

// Đọc lại bản đã lưu rồi ghi. Trả false khi trình duyệt chặn hoặc đầy bộ nhớ.
function saveReviews(change) {
  try {
    const reviews = change(parseReviews(localStorage.getItem(REVIEW_KEY)));
    localStorage.setItem(REVIEW_KEY, JSON.stringify({ v: 1, reviews }));
    return true;
  } catch (err) {
    console.warn("Không lưu được đánh giá:", err);
    return false;
  }
}

/* ---------- Dùng chung cho index.html và quan-tri.html ---------- */

const $ = (sel, root = document) => root.querySelector(sel);
const money = (n) => n.toLocaleString("vi-VN") + "đ";
const PLACEHOLDER = "data:image/svg+xml," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400"><path fill="#F8F7F5" d="M0 0h300v400H0z"/><path fill="none" stroke="#1C1C1C" stroke-opacity=".45" stroke-width="4" stroke-linecap="round" d="M150 190v-12c0-6 12-8 12-18a12 12 0 0 0-24 0M150 190l-70 40q-8 8 4 8h132q12 0 4-8z"/></svg>');
const message = (title, body) => `<div class="wrap message"><h1>${title}</h1><p>${body}</p></div>`;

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
  const priceText = (i) => (i.price === null ? "" : money(i.price) + (i.unit ? "/" + i.unit : ""));
  const digits = (s) => s.replace(/\D/g, "");
  const lowerFirst = (s) => s.charAt(0).toLocaleLowerCase("vi") + s.slice(1);
  const itemHref = (i) => "#/do/" + encodeURIComponent(i.id);
  const shopHref = (s) => "#/shop/" + encodeURIComponent(s.id);
  const photo = (i, lazy = true) =>
    `<img src="${esc(i.img || PLACEHOLDER)}" alt="${esc(i.name)}" width="600" height="800"${lazy ? ' loading="lazy"' : ""}>`;
  // Ảnh https (từ web shop) và ảnh tải lên (data:) là ảnh thật; đường dẫn trong repo (images/) chỉ là ảnh minh họa cho loại đồ.
  const isReal = (src) => /^(https|data):/i.test(src);
  const realPhoto = (i) => isReal(i.img);
  const sample = (i, src = i.img) => (i.link && src && !isReal(src) ? '<span class="sample">Ảnh minh họa</span>' : "");

  // Nhiều ảnh thì có hàng ảnh nhỏ để đổi ảnh lớn.
  const gallery = (i) => {
    const main = `<span class="frame">${photo(i)}${sample(i)}</span>`;
    if (i.photos.length < 2) return main;
    return `<div class="gallery">${main}<div class="thumbs">${i.photos.map((src, n) =>
      `<button type="button" data-photo="${n}" aria-label="Ảnh ${n + 1} trên ${i.photos.length}"${n ? "" : ' aria-current="true"'}><img src="${esc(src)}" alt="" width="600" height="800" loading="lazy"></button>`).join("")}</div></div>`;
  };

  const home = $("#home"), view = $("#view"), dialog = $("#item"), sheet = $(".sheet", dialog);
  const filters = $("#filters"), hero = $("#hero-form"), anchor = $("#list-top");
  const band = $(".band"), cats = $("#cats"), track = $("#featured");
  const tabs = $("#tabs"), sortSelect = $("#sort");
  const state = { q: "", type: "", area: "", priced: false, stock: "", saved: false, sort: "", tab: "shops" };
  const shown = { items: PAGE_SIZE, shops: PAGE_SIZE };
  let shops = [], items = [], types = [], sheetReviews = [], reviews = [];
  let baseHash = "#/", renderedBase = null, baseTitle = document.title, homeScroll = 0, pendingScroll = "";
  const homeTitle = document.title;
  let saved = new Set(parseSaved(readRaw(SAVED_KEY)));

  const HEART = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-8-4.8-8-10.7C4 6.4 6 4.5 8.4 4.5c1.6 0 2.9.9 3.6 2.2.7-1.3 2-2.2 3.6-2.2C18 4.5 20 6.4 20 9.3 20 15.2 12 20 12 20z"/></svg>';
  const saveLabel = (i) => `${saved.has(i.id) ? "Bỏ lưu" : "Lưu"} ${i.name}`;
  const saveAttrs = (i) => `data-save="${esc(i.id)}" aria-pressed="${saved.has(i.id)}" aria-label="${esc(saveLabel(i))}"`;

  // Nút tim nằm ngoài thẻ <a>, đè lên góc ảnh.
  const card = (i) => `<li class="card"><a href="${esc(itemHref(i))}">
    <span class="frame">${photo(i)}${sample(i)}</span>
    <span class="brand">${esc(i.shop.name)}</span>
    <span class="card-name">${esc(i.name)}</span>
    ${i.price === null ? `<span class="muted">Hỏi shop giá thuê</span>` : `<span class="price">Thuê ${esc(priceText(i))}</span>`}
    <span class="card-meta">${stockText(i) ? `<span class="stock ${i.stock}">${stockText(i)}</span>` : ""}${ratingSlot(i.shop.id, i.id)}</span>
    <span class="card-foot"><u>${esc(i.type)}</u>${sizeLabel(i) ? " • " + esc(sizeLabel(i)) : ""}</span></a>
    <button type="button" class="heart" ${saveAttrs(i)}>${HEART}</button></li>`;

  /* --- Đánh giá --- */

  const loadReviews = () => (reviews = [...sheetReviews, ...parseReviews(readRaw(REVIEW_KEY))]);
  // itemId bỏ trống: mọi đánh giá của shop, kể cả đánh giá từng món.
  const reviewsOf = (shopId, itemId) => reviews.filter((r) => r.shop === shopId && (!itemId || r.item === itemId));
  const average = (n) => n.toLocaleString("vi-VN", { minimumFractionDigits: 1 });
  // Ngày dạng dd/mm/yyyy, đảo thành yyyymmdd để so.
  const dateKey = (d) => d.split("/").reverse().map((x) => x.padStart(2, "0")).join("");

  // Chỗ hiện điểm; luôn có trong trang (ẩn khi chưa có) để cập nhật tại chỗ, không vẽ lại cả thẻ.
  function ratingSlot(shopId, itemId = "") {
    const { count, avg } = ratingOf(reviewsOf(shopId, itemId));
    return `<span class="rating" data-shop="${esc(shopId)}" data-item="${esc(itemId)}" role="img"${count
      ? ` aria-label="${average(avg)} trên 5 sao, ${count} đánh giá">★ ${average(avg)} (${count})` : " hidden>"}</span>`;
  }

  // Dùng chung cho hộp chi tiết món và trang shop (item bỏ trống = đánh giá cả shop).
  function mountReviews(box, shop, item) {
    const p = item ? "item-review" : "shop-review", h = item ? "h3" : "h2";
    box.innerHTML = `<${h} tabindex="-1">Đánh giá</${h}>
      <div class="review-list"></div>
      <button type="button" class="btn" data-write aria-expanded="false">Viết đánh giá</button>
      <form novalidate hidden>
        <fieldset aria-describedby="${p}-stars-error"><legend>Số sao</legend>${[1, 2, 3, 4, 5].map((n) =>
          `<label class="star"><input type="radio" name="stars" value="${n}">${n} sao</label>`).join("")}</fieldset>
        <p class="error" id="${p}-stars-error"></p>
        <label>Tên của bạn (không bắt buộc)<input name="name" maxlength="60" autocomplete="off"></label>
        <label>Nhận xét<textarea name="text" rows="4" maxlength="600" required aria-describedby="${p}-text-error"></textarea></label>
        <p class="error" id="${p}-text-error"></p>
        <div class="actions"><button class="btn primary">Gửi đánh giá</button><button type="button" class="btn" data-cancel>Hủy</button></div>
        <p class="error" data-error role="alert"></p>
      </form>
      <p class="muted">Bản mẫu: đánh giá chỉ lưu trên trình duyệt này, người khác chưa thấy.</p>
      <p class="review-status" role="status" aria-live="polite"></p>`;
    const heading = $(h, box), form = $("form", box), write = $("[data-write]", box), status = $(".review-status", box);
    const failed = $("[data-error]", form);

    box.refresh = () => {
      const found = reviewsOf(shop.id, item?.id).reverse() // cùng ngày thì viết sau đứng trước
        .sort((a, b) => dateKey(b.date).localeCompare(dateKey(a.date)));
      const { count, avg } = ratingOf(found);
      $(".review-list", box).innerHTML = count ? `<p class="average"><strong>★ ${average(avg)}</strong> trên 5, ${count} đánh giá</p><ul>${found.map((r) => {
        const of = !item && r.item && items.find((i) => i.id === r.item && i.shop === shop);
        return `<li><span class="stars" role="img" aria-label="${r.stars} trên 5 sao">${"★".repeat(r.stars)}${"☆".repeat(5 - r.stars)}</span>
          <strong>${esc(r.name)}</strong> <span class="muted">${esc(r.date)}</span>
          ${of ? `<a href="${esc(itemHref(of))}">${esc(of.name)}</a>` : ""}
          <p>${esc(r.text)}</p>
          ${r.local ? `<span class="muted">Chỉ trên máy này</span>
          <button type="button" class="btn" data-delete="${esc(r.id)}" aria-label="${esc(`Xóa đánh giá của ${r.name}`)}">Xóa</button>` : ""}</li>`;
      }).join("")}</ul>` : `<p>Chưa có đánh giá. Bạn đã thuê ${item ? "món này" : "đồ của shop này"}? Viết đánh giá đầu tiên.</p>`;
    };
    box.refresh();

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
    // Cập nhật danh sách đánh giá và điểm ở mọi nơi; phần còn lại (ngày đã chọn, chữ đang gõ) giữ nguyên.
    const changed = (text) => {
      loadReviews();
      for (const other of document.querySelectorAll(".reviews")) other.refresh();
      for (const slot of document.querySelectorAll(".rating")) slot.outerHTML = ratingSlot(slot.dataset.shop, slot.dataset.item);
      status.textContent = text;
      heading.focus();
    };

    write.addEventListener("click", () => {
      status.textContent = "";
      open(true);
      $("[name=stars]", form).focus();
    });
    $("[data-cancel]", form).addEventListener("click", () => {
      reset();
      open(false);
      write.focus();
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const data = new FormData(form), stars = Number(data.get("stars")), text = clean(data.get("text"));
      const radios = form.querySelectorAll("[name=stars]");
      invalid(radios, `${p}-stars-error`, stars ? "" : "Chọn số sao.");
      invalid([form.elements.text], `${p}-text-error`, text ? "" : "Viết vài dòng nhận xét.");
      if (!stars) return radios[0].focus();
      if (!text) return form.elements.text.focus();
      const [review] = cleanReviews([{ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        shop: shop.id, item: item?.id ?? "", stars, name: data.get("name"), text, date: new Date().toLocaleDateString("en-GB") }]);
      if (!saveReviews((list) => [...list, review])) {
        failed.textContent = "Trình duyệt không cho lưu nên đánh giá chưa được gửi.";
        return;
      }
      reset();
      open(false);
      changed("Đã gửi đánh giá.");
    });
    $(".review-list", box).addEventListener("click", (e) => {
      const id = e.target.closest("[data-delete]")?.dataset.delete;
      if (!id) return;
      if (!saveReviews((list) => list.filter((r) => r.id !== id))) {
        status.textContent = "Trình duyệt không cho lưu nên đánh giá chưa được xóa.";
        return;
      }
      changed("Đã xóa đánh giá.");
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
  const mapUrl = (s) => "https://www.google.com/maps/search/?api=1&query="
    + encodeURIComponent([s.name, s.address, s.area, "TP.HCM"].filter(Boolean).join(", "));

  const pills = (names) => (names.length ? `<ul class="types">${names.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : "");

  const illustration = (type) => `<div class="strip solo"><span class="kind"><img src="${esc(type.img)}" alt="${esc(`Ảnh minh họa: ${type.name}`)}" width="600" height="800" loading="lazy"><span class="sample">Ảnh minh họa</span></span></div>`;

  const shopCard = (s) => {
    const own = items.filter((i) => i.shop === s), count = own.length;
    const strip = own.filter(realPhoto).slice(0, 3);
    const type = !strip.length && typeImage(s, types);
    return `<li class="shop-card">
    ${strip.length ? `<div class="strip">${strip.map((i) => photo(i)).join("")}</div>` : type ? illustration(type) : ""}
    <div class="shop-head"><h3><a href="${esc(shopHref(s))}">${esc(s.name)}</a></h3>${ratingSlot(s.id)}</div>
    <p><strong>${esc(s.area)}</strong> <span class="muted">${esc(s.address)}</span></p>
    ${pills(s.types.length > 4 ? [...s.types.slice(0, 4), `+${s.types.length - 4}`] : s.types)}
    ${s.price === null ? '<p class="muted">Chưa có giá, hỏi shop</p>' : `<p class="price">Giá tham khảo từ ${money(s.price)}</p>`}
    ${s.hours ? `<p class="muted">Mở cửa: ${esc(s.hours)}</p>` : ""}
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

  /* --- Trang chủ --- */

  const countType = (type) => shops.filter((s) => s.types.includes(type)).length;

  function renderStatic() {
    state.tab = items.length ? "items" : "shops";
    tabs.hidden = !items.length;
    $("#hero-line").textContent = (items.length ? `${items.length} món đồ và ` : "")
      + `${shops.length} shop cho thuê ở TP.HCM`;
    // Băng chuyền: món có ảnh thật, có giá, chưa hết. Món chọn sẵn lên trước, còn chỗ thì thêm món khác xen kẽ giữa các shop.
    const ready = items.filter((i) => realPhoto(i) && i.price !== null && i.stock !== "out");
    const picked = FEATURED.map((id) => ready.find((i) => i.id === id)).filter(Boolean);
    const featured = [...new Set([...picked, ...interleave(ready)])].slice(0, 15);
    track.innerHTML = featured.map(card).join("");
    track.parentElement.hidden = !featured.length;
    $("#rail").innerHTML = types.map((t) => `<li><button type="button" class="cat" data-type="${esc(t.name)}" aria-pressed="false">
      <span class="cat-photo"><img src="${esc(t.img || PLACEHOLDER)}" alt="" width="600" height="800"></span>
      <span class="cat-name">${esc(t.name)}</span>
      <span class="muted">${countType(t.name)} shop</span></button></li>`).join("");

    cats.innerHTML = [{ name: "" }, ...types].map((t) =>
      `<li><button type="button" data-type="${esc(t.name)}">${esc(t.name || "Tất cả")}</button></li>`).join("");

    // Quận đánh số xếp theo số, sau đó các khu vực khác theo chữ cái.
    const number = (a) => Number(/^Quận (\d+)$/.exec(a)?.[1] ?? Infinity);
    const areas = [...new Set(shops.map((s) => s.area).filter(Boolean))]
      .sort((a, b) => number(a) - number(b) || a.localeCompare(b, "vi"));
    const options = areas.map((a) => `<option value="${esc(a)}">${esc(a)} (${shops.filter((s) => s.area === a).length})</option>`).join("");
    filters.elements.area.insertAdjacentHTML("beforeend", options);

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
      if (text) text.textContent = saved.has(item.id) ? "Đã lưu" : "Lưu";
    }
    $("#saved-count").textContent = `(${savedItems().length})`;
  }

  let statusTimer;
  function toggleSave(button) {
    const id = button.dataset.save;
    const status = dialog.open ? $("[data-save-status]", sheet) : $("#save-status");
    const next = storeSaved(id, !saved.has(id));
    status.textContent = next ? "" : "Trình duyệt không cho lưu nên danh sách đã lưu chưa đổi.";
    // Thông báo nổi ở trang thì tự ẩn để không che nội dung mãi.
    clearTimeout(statusTimer);
    if (!next) {
      statusTimer = setTimeout(() => ($("#save-status").textContent = ""), 6000);
      return;
    }
    // Lưu được rồi thì xóa thông báo lỗi còn sót ở trang.
    $("#save-status").textContent = "";
    const at = [...document.querySelectorAll("#items .heart")].indexOf(button);
    saved = next;
    paintSaved();
    if (!state.saved) return;
    renderList();
    // Thẻ vừa bỏ lưu biến mất: đưa focus sang tim kế bên.
    if (at >= 0) {
      const hearts = document.querySelectorAll("#items .heart");
      (hearts[Math.min(at, hearts.length - 1)] || $("#empty-items button")).focus();
    }
  }

  // Không còn món nào chỉ vì bộ lọc tình trạng.
  const stockHides = () => Boolean(state.stock) && !filterItems(pool(), state).length
    && filterItems(pool(), { ...state, stock: "" }).length > 0;

  function renderList() {
    const foundShops = filterShops(shops, state);
    const matched = filterItems(pool(), state);
    const foundItems = state.sort ? sortItems(matched, state.sort) : interleave(matched);
    const onItems = state.tab === "items";
    const q = state.q.trim();
    const kind = state.type ? lowerFirst(state.type) : "đồ";
    $("#count").textContent = (onItems
      ? `${foundItems.length} món ${kind}${state.saved ? " đã lưu" : ""}`
      : `${foundShops.length} shop cho thuê ${kind}`)
      + (state.area ? ` ở ${state.area}` : "") + (q ? ` khớp "${q}"` : "");

    for (const [name, label, count] of [["items", "Món đồ", foundItems.length], ["shops", "Shop", foundShops.length]]) {
      const tab = $("#tab-" + name);
      tab.textContent = `${label} (${count})`;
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
      ? (savedItems().length ? "Không có món đã lưu nào khớp điều kiện đang chọn." : "Chưa lưu món nào. Bấm hình tim trên ảnh để lưu.")
      : foundShops.length
      ? `Chưa có món nào khớp trên trang. Có ${foundShops.length} shop phù hợp.`
      : "Chưa có món nào khớp. Thử chọn khu vực khác hoặc bỏ bớt điều kiện.";
    $("#empty-items button").textContent = byStock ? "Bỏ lọc tình trạng"
      : !state.saved && foundShops.length ? `Xem ${foundShops.length} shop phù hợp` : "Xóa bộ lọc";

    $("#shops").innerHTML = foundShops.slice(0, shown.shops).map(shopCard).join("");
    $("#more").hidden = foundShops.length <= shown.shops;
    $("#empty").hidden = foundShops.length > 0;

    $("#clear").hidden = !(q || state.type || state.area || state.priced || state.stock || state.saved);
    $("#saved-toggle").setAttribute("aria-pressed", state.saved);
    if (hero.elements.q.value !== state.q) hero.elements.q.value = state.q;
    filters.elements.area.value = state.area;
    filters.elements.priced.checked = state.priced;
    filters.elements.stock.value = state.stock;
    filters.elements.stock.parentElement.hidden = !onItems;
    sortSelect.parentElement.hidden = !onItems;
    for (const b of document.querySelectorAll("[data-type]")) b.setAttribute("aria-pressed", b.dataset.type === state.type);
  }

  // Đang cuộn sâu trong danh sách thì đưa đầu danh sách về lại màn hình.
  function refresh(change) {
    Object.assign(state, change);
    renderList();
    if (anchor.getBoundingClientRect().top < band.getBoundingClientRect().bottom) anchor.scrollIntoView();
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
      ["Địa chỉ", esc([shop.address, norm(shop.address).includes(norm(shop.area)) ? "" : shop.area].filter(Boolean).join(", "))],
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
      <a class="back" href="#/">← Về danh sách shop</a>
      <h1>${esc(shop.name)}</h1>
      ${ratingSlot(shop.id)}
      ${pills(shop.types)}
      <div class="shop-cols">
        <div class="panel">
          <div class="actions">${contact(shop)}
            ${shop.address ? link(mapUrl(shop), "Chỉ đường") : ""}
            <button type="button" class="btn" id="ask">Chép tin nhắn hỏi thuê</button></div>
          <textarea id="ask-text" readonly rows="4" aria-label="Tin nhắn hỏi thuê" hidden></textarea>
          <p class="muted">${source ? source + ". " : ""}${advice}</p>
        </div>
        <div class="facts">
          ${shop.intro ? `<p>${esc(shop.intro)}</p>` : ""}
          <dl>${facts.map(([term, value]) => `<dt>${term}</dt><dd>${value}</dd>`).join("")}</dl>
        </div>
      </div>
      ${type ? `${illustration(type)}<p>Chưa có ảnh món đồ của shop này. Xem ảnh trên trang của shop hoặc nhắn shop gửi ảnh.</p>` : ""}
      ${own.length ? `<h2>Đồ của shop (${own.length} món)</h2><ul class="grid">${own.map(card).join("")}</ul>` : ""}
      <section class="reviews"></section>
      ${similar.length ? `<h2>Shop tương tự ở ${esc(shop.area)}</h2><ul class="shop-grid">${similar.map(shopCard).join("")}</ul>` : ""}</div>`;
    mountReviews($(".reviews", view), shop);

    const wanted = shop.types.includes(state.type) ? lowerFirst(state.type) : "đồ";
    wireCopy($("#ask", view), $("#ask-text", view), () =>
      `Chào ${shop.name}, mình muốn hỏi thuê ${wanted}. Shop cho mình xin mẫu, giá thuê và tiền cọc ạ?`);
  }

  /* --- Điều hướng --- */

  function showMessage(title, body) {
    home.hidden = true;
    view.hidden = false;
    view.innerHTML = message(title, body);
  }

  function showBase(hash) {
    if (!home.hidden && renderedBase !== null) homeScroll = scrollY;
    renderedBase = baseHash = hash;
    const id = hashId(hash, "shop");
    const shop = shops.find((s) => s.id === id);
    const isHome = id === null && hashId(hash, "do") === null;
    home.hidden = !isHome;
    view.hidden = isHome;
    baseTitle = homeTitle;
    if (shop) {
      baseTitle = `${shop.name} | ${SITE}`;
      renderShop(shop);
    } else if (!isHome) {
      baseTitle = `Không tìm thấy | ${SITE}`;
      showMessage("Không tìm thấy", 'Shop hoặc món đồ này không có trong danh sách. <a href="#/">Về danh sách shop</a>');
    }
    scrollTo({ top: isHome ? homeScroll : 0, behavior: "instant" });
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

  function route() {
    const hash = location.hash || "#/";
    const itemId = hashId(hash, "do");
    const item = items.find((i) => i.id === itemId);
    if (item) {
      if (renderedBase === null) showBase("#/");
      openItem(item);
      return;
    }
    if (dialog.open) dialog.close();
    if (hash !== renderedBase) showBase(hash);
    document.title = baseTitle;
    if (pendingScroll) {
      document.getElementById(pendingScroll).scrollIntoView();
      pendingScroll = "";
    }
  }

  // Cuộn tới một mục của trang chủ; đang ở trang khác thì về trang chủ trước.
  function goHome(target) {
    if (!home.hidden) return document.getElementById(target).scrollIntoView();
    pendingScroll = target;
    location.hash = "#/";
  }

  // Chọn loại ở hàng trên cùng hoặc ô ảnh: hiện danh sách loại đó.
  function pickType(type) {
    update({ type, saved: false });
    // Hàng loại đồ trượt ngang tới loại vừa chọn.
    cats.scrollLeft = $('[aria-pressed="true"]', cats).offsetLeft - 8;
    goHome("ds-shop");
  }

  /* --- Chi tiết món --- */

  function openItem(item) {
    const today = new Date().toLocaleDateString("sv-SE"); // yyyy-mm-dd theo giờ máy
    // Món của shop khác lên trước để so giá giữa các shop.
    const similar = sortItems(items.filter((i) => i.type === item.type && i !== item), "asc")
      .sort((a, b) => (a.shop === item.shop) - (b.shop === item.shop)).slice(0, 3);
    // Chỉ tính được tiền khi shop báo giá theo ngày.
    const daily = item.price !== null && item.unit.toLocaleLowerCase("vi") === "ngày";
    const facts = [
      ["Tiền cọc", item.deposit === null ? "" : money(item.deposit)],
      ["Size", esc(item.sizes.join(", "))],
      ["Màu", esc(item.color)],
      ["Dịp", esc(item.occasions.join(", "))],
    ].filter(([, value]) => value);
    sheet.innerHTML = `
      <button type="button" class="close" data-close aria-label="Đóng"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <div class="detail">
        ${gallery(item)}
        <div>
          <h2 id="item-title">${esc(item.name)}</h2>
          <p><a href="${esc(shopHref(item.shop))}">${esc(item.shop.name)}</a>${item.shop.area ? " · " + esc(item.shop.area) : ""}</p>
          ${ratingSlot(item.shop.id, item.id)}
          <button type="button" class="btn" ${saveAttrs(item)}>${HEART}<span>${saved.has(item.id) ? "Đã lưu" : "Lưu"}</span></button>
          <p class="error" data-save-status role="status"></p>
          ${item.price === null ? `<p class="muted">Hỏi shop giá thuê</p>` : `<p class="price big">${esc(priceText(item))}</p>`}
          ${item.stock ? `<p><span class="stock ${item.stock}">${stockText(item)}</span></p>
          <p class="muted">${item.statusEdited ? "Theo thay đổi mẫu trên máy này" : `Theo web shop${item.shop.checked ? `, kiểm tra ngày ${esc(item.shop.checked)}` : ""}`}. Nên gọi hỏi lại.</p>` : ""}
          ${item.stock === "out" ? `<p class="notice">${stockText(item) === "Đang cho thuê"
            ? "Món này đang có người thuê. Hỏi shop ngày trả." : "Món này đang hết hàng. Hỏi shop ngày có lại."}</p>` : ""}
          <div class="booking">
          ${daily ? `<h3>Tính tiền thuê</h3>
          <div class="dates">
            <label>Ngày nhận<input type="date" id="from" min="${today}"></label>
            <label>Ngày trả<input type="date" id="to" min="${today}"></label>
          </div>
          <p id="cost" aria-live="polite">Chọn ngày nhận và ngày trả để tính tiền.</p>`
          : item.price === null ? "<p>Chưa có giá thuê được xác nhận cho món này. Xem web shop hoặc hỏi shop.</p>"
          : "<p>Hỏi shop về số ngày thuê và tiền cọc.</p>"}
          ${item.link ? `<div class="actions">${link(item.link, realPhoto(item) ? "Xem trên web shop" : "Xem ảnh thật tại web shop", "", true)}</div>` : ""}
          <div class="actions">${contact(item.shop, !item.link)}
            <button type="button" class="btn" id="copy">Chép tin nhắn hỏi thuê</button></div>
          <textarea id="copy-text" readonly rows="4" aria-label="Tin nhắn hỏi thuê" hidden></textarea>
          </div>
          ${facts.length ? `<dl>${facts.map(([term, value]) => `<dt>${term}</dt><dd>${value}</dd>`).join("")}</dl>` : ""}
          ${item.desc ? `<p>${esc(item.desc)}</p>` : ""}
        </div>
      </div>
      <section class="reviews"></section>
      ${similar.length ? `<h3>So với món cùng loại</h3><ul class="similar">${similar.map((i) => `<li><a href="${esc(itemHref(i))}">
        ${photo(i)}<span><b>${esc(i.name)}</b><span class="muted">${esc(i.shop.name)}${i.stock === "out" ? " · " + stockText(i) : ""}</span></span>
        ${i.price === null ? `<span class="muted">Hỏi shop giá thuê</span>` : `<span class="price">${esc(priceText(i))}</span>`}</a></li>`).join("")}</ul>` : ""}`;
    mountReviews($(".reviews", sheet), item.shop, item);

    const thumbs = sheet.querySelectorAll("[data-photo]");
    for (const thumb of thumbs) {
      thumb.addEventListener("click", () => {
        const src = item.photos[thumb.dataset.photo], frame = $(".gallery .frame", sheet);
        frame.innerHTML = photo({ ...item, img: src }, false) + sample(item, src);
        for (const other of thumbs) other.toggleAttribute("aria-current", false);
        thumb.setAttribute("aria-current", "true");
      });
    }

    const from = $("#from", sheet), to = $("#to", sheet), cost = $("#cost", sheet);
    const update = () => {
      to.min = from.value || today;
      const c = rentalCost(item.price, item.deposit, from.value, to.value);
      cost.className = "";
      if ((from.value && from.value < today) || (to.value && to.value < today)) {
        cost.className = "error";
        cost.textContent = "Ngày nhận và ngày trả không được trước hôm nay.";
      } else if (from.value && to.value && to.value < from.value) {
        cost.className = "error";
        cost.textContent = "Ngày trả phải từ ngày nhận trở đi.";
      } else if (!c) {
        cost.textContent = "Chọn ngày nhận và ngày trả để tính tiền.";
      } else {
        cost.textContent = `${c.days} ngày × ${money(item.price)} = ${money(c.rent)}`
          + (item.deposit === null ? ". Chưa gồm tiền cọc, hỏi shop."
            : `, cộng cọc ${money(item.deposit)} (hoàn lại khi trả đồ). Cần chuẩn bị ${money(c.total)}.`);
      }
    };
    from?.addEventListener("input", update);
    to?.addEventListener("input", update);

    wireCopy($("#copy", sheet), $("#copy-text", sheet), () => {
      const day = (v) => v.split("-").reverse().join("/");
      return [
        `Chào ${item.shop.name}, mình muốn hỏi thuê "${item.name}".`,
        from?.value && `Ngày nhận: ${day(from.value)}.`,
        to?.value && `Ngày trả: ${day(to.value)}.`,
        "Shop cho mình xin thông tin giá thuê và tiền cọc ạ?",
      ].filter(Boolean).join(" ");
    });

    document.title = `${item.name} | ${SITE}`;
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    $("[data-close]", sheet).focus({ preventScroll: true });
  }

  // Bôi đen chữ trong form rồi thả chuột ngoài nền cũng ra "click" trên dialog, nên phải xét cả chỗ bắt đầu bấm.
  let pressed;
  dialog.addEventListener("mousedown", (e) => (pressed = e.target));
  dialog.addEventListener("click", (e) => {
    if ((e.target === dialog && pressed === dialog) || e.target.closest("[data-close]")) dialog.close();
  });
  // Đóng bằng nút, Esc hoặc bấm nền: trả hash về trang đang xem, không cuộn trang.
  dialog.addEventListener("close", () => {
    // Đang xem "Đã lưu" mà bỏ lưu trong hộp thì thẻ đã mở hộp không còn, đưa focus về chỗ gần đó.
    if (state.saved && !home.hidden && document.activeElement === document.body) {
      ($("#items .heart") || $("#empty-items button")).focus({ preventScroll: true });
    }
    if (hashId(location.hash, "do") === null) return;
    history.replaceState(null, "", baseHash);
    document.title = baseTitle;
  });

  async function start() {
    const data = await loadPage(showMessage);
    if (!data) return;
    ({ shops, types, reviews: sheetReviews } = data);
    loadReviews();
    $("#notice").hidden = !data.fallback;
    const raw = readRaw();
    items = applyEdits(data.items, parseEdits(raw));
    $("#demo-bar").hidden = !items.some((i) => i.edited);
    // Bấm Back về từ trang quản trị thì trình duyệt có thể giữ trang cũ, phải nạp lại.
    addEventListener("pageshow", (e) => {
      if (e.persisted && readRaw() !== raw) location.reload();
    });

    renderStatic();
    renderList();
    paintSaved();

    hero.addEventListener("input", () => update({ q: hero.elements.q.value, saved: false }));
    hero.addEventListener("submit", (e) => {
      e.preventDefault();
      goHome("ds-shop");
    });
    document.addEventListener("click", (e) => {
      const button = e.target.closest("[data-save]");
      if (button) toggleSave(button);
    });
    // Bấm lần nữa khi đang xem món đã lưu thì bỏ lọc; bật thì bỏ các điều kiện khác cho khớp số trên nút.
    $("#saved-toggle").addEventListener("click", () => {
      if (state.saved && !home.hidden) return update({ saved: false });
      update({ q: "", type: "", area: "", priced: false, stock: "", saved: items.length > 0, tab: items.length ? "items" : "shops" });
      goHome("ds-shop");
    });

    const [prev, next] = document.querySelectorAll(".round");
    const ends = () => {
      prev.setAttribute("aria-disabled", track.scrollLeft < 2);
      next.setAttribute("aria-disabled", track.scrollLeft > track.scrollWidth - track.clientWidth - 2);
    };
    // Mỗi lần bấm trượt đúng một màn thẻ.
    for (const [button, dir] of [[prev, -1], [next, 1]]) {
      button.addEventListener("click", () => track.scrollBy({ left: dir * (track.clientWidth + parseFloat(getComputedStyle(track).columnGap)) }));
    }
    track.addEventListener("scroll", ends);
    new ResizeObserver(ends).observe(track);

    filters.addEventListener("input", () => update({ area: filters.elements.area.value, priced: filters.elements.priced.checked, stock: filters.elements.stock.value }));
    filters.addEventListener("submit", (e) => e.preventDefault());
    cats.addEventListener("click", (e) => {
      const button = e.target.closest("button");
      if (button) pickType(button.dataset.type);
    });
    $("#rail").addEventListener("click", (e) => {
      const cat = e.target.closest(".cat");
      if (cat) pickType(cat.dataset.type);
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
    sortSelect.addEventListener("input", () => update({ sort: sortSelect.value }));
    $("#clear").addEventListener("click", clearFilters);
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
    route();
  }

  start();
}

if (typeof module !== "undefined") {
  module.exports = { norm, esc, parsePrice, safeImg, safeUrl, buildData, filterShops, filterItems, sortItems, interleave, rentalCost, typeImage, stockOf, stockText,
    safePhoto, parseEdits, readEdits, photosOf, applyEdits, parseQty, cleanReviews, ratingOf, parseReviews,
    parseSaved, storeSaved, sizeLabel };
}
