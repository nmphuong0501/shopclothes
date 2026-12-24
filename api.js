// Gọi máy chủ, phiên đăng nhập, ảnh tải lên và gọi lặp. Dùng chung cho hai trang, nạp trước app.js.
const API_URL = ["localhost", "127.0.0.1"].includes(globalThis.location?.hostname) ? "/api" : "https://script.google.com/macros/s/AKfycbzImCTdK60oyfXBYkA_qC-hhowAY9H2-RGoRbNuHhCcxEIQQeh3fQ1rS3GmzSADemanqw/exec"; // Máy chủ thật (Apps Script). Chạy thử trên máy dùng "/api".

const loiApi = (code, message) => Object.assign(new Error(message), { code });

/* --- Giá theo lượt, cùng luật với máy chủ (Code.gs) --- */

// "ngày", "3 ngày", "3 ngày (+10%/ngày)" → {ngay: số ngày của giá, them: % mỗi ngày thêm (null: không phụ thu, chia đều)}; đơn vị khác → null.
function docDonVi(unit) {
  const m = /^(?:(\d+) )?ngày(?: \(\+(\d+)%\/ngày\))?$/.exec(String(unit).trim().toLocaleLowerCase("vi"));
  if (!m || m[1] === "0") return null;
  return { ngay: Number(m[1] ?? 1), them: m[2] !== undefined ? Number(m[2]) : m[1] === undefined ? 100 : null }; // "ngày": giá × số ngày
}

// Tiền thuê tạm tính; null là chưa tính được, shop báo. Ít ngày hơn, hoặc nhiều hơn mà không ghi phụ thu:
// chia đều theo ngày, làm tròn 1.000đ. Cùng luật với tienTheoLuot() ở máy chủ.
function tienThueTam(gia, donVi, soNgay) {
  const d = docDonVi(donVi);
  if (gia === null || !d) return null;
  const du = soNgay - d.ngay;
  if (!du) return gia;
  return du < 0 || d.them === null ? Math.round(gia * soNgay / d.ngay / 1000) * 1000 : gia + du * Math.round((gia * d.them) / 100);
}

// Đơn vị ghi sau dấu "/", bỏ phần trong ngoặc.
const donViGon = (unit) => unit.replace(/\s*\(.*\)\s*$/, "");

if (typeof module !== "undefined") module.exports = { docDonVi, tienThueTam, donViGon };

async function goi(action, body = {}) {
  if (!API_URL) throw loiApi("CHUA_BAT", "Đặt thuê trực tuyến chưa được bật.");
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 30000); // tính cả lúc đọc thân trả lời
  let kq;
  try {
    const res = await fetch(API_URL, {
      method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ ...body, action }), redirect: "follow", credentials: "omit", signal: stop.signal,
    });
    kq = await res.json();
  } catch {
    kq = null;
  } finally {
    clearTimeout(timer);
  }
  if (typeof kq?.ok !== "boolean") throw loiApi("MANG", "Không kết nối được máy chủ. Thử lại sau ít phút.");
  if (!kq.ok) throw loiApi(kq.code, kq.message);
  return kq.data;
}

/* --- Phiên: khách dùng chung mọi tab (localStorage), shop riêng từng tab (sessionStorage) --- */

const PHIEN = { khach: ["tdc-khach", () => localStorage], shop: ["tdc-shop", () => sessionStorage], chu: ["tdc-chu", () => sessionStorage] };
const phienTam = {}; // trình duyệt chặn bộ nhớ thì giữ trong trang

function docPhien(loai) {
  const [key, store] = PHIEN[loai];
  try {
    const s = JSON.parse(store().getItem(key));
    return s?.token ? s : null;
  } catch {
    return phienTam[loai] ?? null;
  }
}

function ghiPhien(loai, s) {
  const [key, store] = PHIEN[loai];
  phienTam[loai] = s;
  try {
    if (s) store().setItem(key, JSON.stringify(s));
    else store().removeItem(key);
  } catch { /* chỉ giữ trong trang */ }
}

// Lời gọi cần đăng nhập. Phiên hết hạn thì xóa phiên và phát sự kiện "tdc-het-phien".
async function goiPhien(loai, action, body) {
  const s = docPhien(loai);
  if (!s) throw loiApi("CHUA_DANG_NHAP", "Vui lòng đăng nhập lại.");
  try {
    return await goi(action, { ...body, token: s.token });
  } catch (err) {
    if (err.code === "CHUA_DANG_NHAP" && docPhien(loai)?.token === s.token) {
      ghiPhien(loai, null);
      dispatchEvent(new CustomEvent("tdc-het-phien", { detail: loai }));
    }
    throw err;
  }
}

/* --- Ảnh shop tải lên ("anh:<mã>"): vẽ ảnh tạm trước, cuộn tới mới tải --- */

const anhDaTai = new Map(); // "anh:<mã>" → data URL
const anhDangTai = new Map();

// Thuộc tính src cho thẻ img.
const srcAttr = (src) => (!src?.startsWith("anh:") ? `src="${esc(src || PLACEHOLDER)}"`
  : anhDaTai.has(src) ? `src="${anhDaTai.get(src)}"` : `src="${esc(PLACEHOLDER)}" data-anh="${esc(src)}"`);

function datAnh(img, src) {
  delete img.dataset.anh;
  if (src?.startsWith("anh:") && !anhDaTai.has(src)) {
    img.src = PLACEHOLDER;
    img.dataset.anh = src;
  } else img.src = anhDaTai.get(src) || src || PLACEHOLDER;
}

function taiAnhVe(src) {
  if (anhDaTai.has(src)) return Promise.resolve(anhDaTai.get(src));
  if (!anhDangTai.has(src)) {
    anhDangTai.set(src, goi("anh", { id: src.slice(4) }).then((data) => {
      anhDaTai.set(src, data);
      return data;
    }).finally(() => anhDangTai.delete(src)));
  }
  return anhDangTai.get(src);
}

if (typeof document !== "undefined" && window.IntersectionObserver) {
  const thay = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      const src = target.dataset.anh;
      if (!isIntersecting || !src) continue;
      thay.unobserve(target);
      taiAnhVe(src).then((data) => {
        if (target.dataset.anh !== src) return;
        target.src = data;
        delete target.dataset.anh;
      }, () => {}); // không tải được thì giữ ảnh tạm
    }
  }, { rootMargin: "200px" });
  const theo = (node) => {
    if (node.matches?.("img[data-anh]")) thay.observe(node);
    node.querySelectorAll?.("img[data-anh]").forEach((img) => thay.observe(img));
  };
  new MutationObserver((changes) => {
    for (const c of changes) {
      if (c.type === "attributes") theo(c.target);
      else c.addedNodes.forEach(theo);
    }
  }).observe(document.documentElement, { childList: true, subtree: true, attributeFilter: ["data-anh"] });
}

/* --- Gọi lặp khi tab đang hiện --- */

// Không chồng lượt. dirty() trước và sau mỗi lần ghi: kết quả của lượt bắt đầu trước đó bị bỏ, hỏi lại ngay.
function goiLap(every, ask, apply, fail) {
  let on = false, busy = false, epoch = 0, timer;
  async function run() {
    clearTimeout(timer);
    if (!on || busy || document.hidden) return;
    busy = true;
    const at = epoch;
    try {
      const data = await ask();
      if (on && at === epoch) apply(data);
    } catch (err) {
      if (on && at === epoch) fail(err);
    }
    busy = false;
    if (on) timer = setTimeout(run, at === epoch ? every : 0);
  }
  document.addEventListener("visibilitychange", run);
  return {
    start() { epoch++; on = true; run(); }, // lượt còn dở (của tài khoản trước) bị bỏ
    stop() { on = false; clearTimeout(timer); },
    dirty() { epoch++; },
    now: run,
  };
}

/* --- Hộp thoại dùng chung --- */

// Hỏi trước khi làm việc không hoàn tác được. Trả true khi người dùng đồng ý.
function hoi(title, text, yes, no) {
  const box = $("#ask");
  $("#ask-title").textContent = title;
  $("#ask-body").textContent = text;
  $("[value=yes]", box).textContent = yes;
  $("[value='']", box).textContent = no;
  box.returnValue = "";
  box.showModal();
  return new Promise((resolve) => box.addEventListener("close", () => resolve(box.returnValue === "yes"), { once: true }));
}

// Đổi mật khẩu của tài khoản đang đăng nhập (loai = "khach" hoặc "shop").
function moDoiMatKhau(loai, done) {
  const box = $("#password"), form = $("form", box), error = $("#password-error"), button = $(".primary", form);
  form.reset();
  error.textContent = "";
  box.showModal();
  form.onsubmit = async (e) => {
    e.preventDefault();
    const { cu, moi } = form.elements;
    if (!cu.value || moi.value.length < 6) {
      error.textContent = cu.value ? "Mật khẩu mới cần ít nhất 6 ký tự." : "Nhập mật khẩu đang dùng.";
      return (cu.value ? moi : cu).focus();
    }
    button.disabled = true;
    button.textContent = "Đang lưu...";
    error.textContent = "";
    try {
      await goiPhien(loai, "doiMatKhau", { cu: cu.value, moi: moi.value });
      box.close();
      done();
    } catch (err) {
      if (err.code === "CHUA_DANG_NHAP") box.close();
      error.textContent = err.message;
    }
    button.disabled = false;
    button.textContent = "Đổi mật khẩu";
  };
  $("[data-close]", box).onclick = () => box.close();
}
