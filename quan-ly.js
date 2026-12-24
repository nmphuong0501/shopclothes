// Trang quản lý website: chỉ xem đơn, tiền và hoa hồng của mọi shop. Nạp sau api.js và app.js.
if ($("#tool")) {
  const VIEWS = { "tong-quan": "Tổng quan", "don-thue": "Đơn thuê", shop: "Shop" };
  const TRANG_THAI = { cho: "Chờ xác nhận", "xac-nhan": "Đã xác nhận", "dang-thue": "Đang thuê", "da-tra": "Đã trả đồ", "tu-choi": "Đã từ chối", huy: "Khách đã hủy" };
  const loginBox = $("#login"), loginForm = $("#login-form"), tool = $("#tool"), body = $("#body");
  const month = $("#month"), fShop = $("#f-shop"), fStatus = $("#f-status");
  let loc, data, luot = 0, dangTai = false;
  const nho = new Map(); // yêu cầu → trả lời; chỉ giữ trong trang vì có tên, số điện thoại khách
  const xoaLoc = () => ({ thang: "", maShop: "", trangThai: "", trang: 1 });
  const viewNow = () => (Object.hasOwn(VIEWS, location.hash.slice(1)) ? location.hash.slice(1) : "tong-quan");

  // Số từ máy chủ luôn ép kiểu trước khi vào HTML.
  const so = (n) => Number(n).toLocaleString("vi-VN");
  const tien = (n) => money(Number(n));
  const ngay = (d) => esc(showDay(d));
  const tenThang = (t) => { const [n, th] = String(t).split("-"); return th ? `Tháng ${th}/${n}` : String(t); };
  // Đơn bị từ chối, bị hủy không tính tiền; đơn chưa xác nhận thì chưa có số.
  const tienDon = (d, n) => (["tu-choi", "huy"].includes(d.trangThai) ? '<span class="muted">Không tính</span>'
    : n === null || n === undefined ? '<span class="muted">Chưa chốt</span>' : tien(n));

  /* --- Vẽ --- */

  // cot: [tên cột, class]; hang: mảng HTML đã escape, cùng thứ tự với cột.
  const bang = (ten, cot, hang) => `<table class="bang" aria-label="${ten}">
    <thead><tr>${cot.map(([t, c = ""]) => `<th scope="col" class="${c}">${t}</th>`).join("")}</tr></thead>
    <tbody>${hang.map((o) => `<tr>${o.map((v, i) => `<td class="${cot[i][1] || ""}" data-label="${cot[i][0]}"><div>${v}</div></td>`).join("")}</tr>`).join("")}</tbody></table>`;
  const trong = '<p class="muted trong">Chưa có đơn nào.</p>';

  function tongQuan() {
    const t = data.tong;
    const so3 = [["Đơn thuê", so(t.don), `${so(t.cho)} đơn chờ shop xác nhận`], ["Tiền thuê", tien(t.tienThue), `Đã giảm ${tien(t.tienGiam)}`], ["Hoa hồng website", tien(t.hoaHong), "Đã trừ mã giảm giá"]];
    return `<dl class="so-lon">${so3.map(([ten, n, phu]) => `<div><dt>${ten}</dt><dd>${n}</dd><dd class="muted">${phu}</dd></div>`).join("")}</dl>
      <h2>Hoa hồng theo tình trạng đồ</h2>
      <dl class="summary tach"><div><dt>Đơn đã trả đồ</dt><dd>${tien(t.hoaHongDaTra)}</dd></div><div><dt>Đơn chưa trả đồ</dt><dd>${tien(t.hoaHongChuaTra)}</dd></div></dl>
      <h2>Theo tháng</h2>
      ${data.theoThang.length ? bang("Theo tháng", [["Tháng"], ["Đơn", "num"], ["Tiền thuê", "num"], ["Tiền giảm", "num"], ["Hoa hồng", "num"], ["Đơn đã trả đồ", "num"], ["Đơn chưa trả đồ", "num"]],
        data.theoThang.map((m) => [esc(tenThang(m.thang)), so(m.don), tien(m.tienThue), tien(m.tienGiam), tien(m.hoaHong), tien(m.hoaHongDaTra), tien(m.hoaHongChuaTra)])) : trong}`;
  }

  function donThue() {
    if (!data.don.length) return trong;
    return bang("Đơn thuê", [["Mã đơn"], ["Shop"], ["Món đồ"], ["Khách"], ["Ngày thuê"], ["Trạng thái"], ["Tiền thuê", "num"], ["Giảm", "num"], ["Hoa hồng", "num"]], data.don.map((d) => {
      const sdt = String(d.dienThoai ?? "");
      return [
        `<b>${esc(d.maDon)}</b><small>Tạo ${ngay(String(d.ngayTao ?? "").slice(0, 10))}</small>`,
        esc(d.tenShop),
        `${esc(d.tenDo)}${d.size ? `<small>Size ${esc(d.size)}</small>` : ""}${d.ghiChu ? `<small>Khách ghi: ${esc(d.ghiChu)}</small>` : ""}${d.loiNhan ? `<small>Shop nhắn: ${esc(d.loiNhan)}</small>` : ""}`,
        `${esc(d.tenKhach)}${sdt ? `<a class="sdt" href="tel:${sdt.replace(/[^\d+]/g, "")}">${esc(sdt)}</a>` : ""}`,
        `${ngay(d.ngayNhan)} đến ${ngay(d.ngayTra)}<small>${so(d.soNgay)} ngày</small>`,
        `<span class="status ${Object.hasOwn(TRANG_THAI, d.trangThai) ? d.trangThai : ""}">${esc(TRANG_THAI[d.trangThai] || d.trangThai)}</span>`,
        tienDon(d, d.tienThue),
        `${tienDon(d, d.tienGiam)}${d.maGiam ? `<small>Mã ${esc(d.maGiam)}</small>` : ""}`,
        tienDon(d, d.hoaHong),
      ];
    }));
  }

  function shopBang() {
    if (!data.shop.length) return '<p class="muted trong">Chưa có shop nào.</p>';
    return `<div class="actions"><button type="button" class="btn" id="bao-cao">Tải báo cáo Excel</button></div>` +
      bang("Shop", [["Shop"], ["Món đồ", "num"], ["Đơn", "num"], ["Chờ xác nhận", "num"], ["Tiền thuê", "num"], ["Tiền giảm", "num"], ["Hoa hồng", "num"], ["Tỷ lệ", "num"], ["Đơn thuê"]], data.shop.map((s) => [
        `<a class="ten" href="index.html#/shop/${encodeURIComponent(s.maShop)}">${esc(s.tenShop)}</a>`,
        so(s.soMon), so(s.don), so(s.cho), tien(s.tienThue), tien(s.tienGiam), tien(s.hoaHong), `${so(s.tyLe)}%`,
        `<button type="button" class="link" data-shop="${esc(s.maShop)}">Xem đơn</button>`,
      ]));
  }

  function chon(select, rows, value) {
    // Danh sách không đổi thì không dựng lại, kẻo ô đang mở bị giật.
    if (JSON.stringify(rows) !== select.dataset.rows) {
      select.dataset.rows = JSON.stringify(rows);
      select.length = 1; // giữ dòng "Tất cả"
      for (const [v, ten] of rows) select.add(new Option(ten, v));
    }
    select.value = value;
  }

  function paint() {
    chon(month, data.cacThang.map((t) => [t, tenThang(t)]), loc.thang);
    chon(fShop, data.shop.map((s) => [s.maShop, s.tenShop]), loc.maShop);
    const view = viewNow();
    body.innerHTML = view === "don-thue" ? donThue() : view === "shop" ? shopBang() : tongQuan();
    $("#count").textContent = `${so(data.soDon)} đơn, trang ${so(data.trang)}/${so(Math.max(1, data.soTrang))}`;
    $("#prev").disabled = data.trang <= 1;
    $("#next").disabled = data.trang >= data.soTrang;
    paintTime();
  }

  const paintTime = () => ($("#time").textContent = `Cập nhật lúc ${new Date().toLocaleTimeString("vi-VN")}`);

  /* --- Tải --- */

  async function load() {
    const at = ++luot, view = viewNow(), theoDon = view === "don-thue";
    // Bộ lọc shop và trạng thái chỉ của trang Đơn thuê.
    const gui = theoDon ? { ...loc } : { thang: loc.thang, maShop: "", trangThai: "", trang: 1 };
    const khoa = JSON.stringify(gui), cu = nho.get(khoa);
    dangTai = !cu;
    data = cu || null;
    if (cu) {
      paint();
      $("#time").textContent = "Đang cập nhật...";
    } else {
      body.innerHTML = '<p class="muted trong">Đang tải...</p>';
      $("#count").textContent = $("#time").textContent = "";
    }
    try {
      const kq = await goiPhien("chu", "tongHop", gui);
      if (at !== luot) return; // đã đổi bộ lọc hoặc đã thoát
      nho.set(khoa, kq);
      data = kq;
      dangTai = false;
      if (cu && JSON.stringify(kq) === JSON.stringify(cu)) return paintTime();
      // Vẽ lại ngầm: trả tiêu điểm về đúng nút đang chọn.
      // So cả ô đầu của dòng: một khách nhiều đơn thì link điện thoại giống hệt nhau.
      const dau = (el) => el.outerHTML + (el.closest("tr")?.cells[0].textContent ?? "");
      const chonCu = cu && body.contains(document.activeElement) ? dau(document.activeElement) : "";
      paint();
      if (chonCu) [...body.querySelectorAll("a, button")].find((el) => dau(el) === chonCu)?.focus({ preventScroll: true });
    } catch (err) {
      if (at !== luot) return;
      if (err.code === "CHUA_DANG_NHAP") return showLogin("Phiên đăng nhập đã hết. Đăng nhập lại.");
      if (cu) return void ($("#time").textContent = err.message);
      $("#prev").disabled = $("#next").disabled = true;
      body.innerHTML = `<div class="trong"><p class="error" role="alert">${esc(err.message)}</p><button type="button" class="btn primary" id="again">Thử lại</button></div>`;
    }
  }

  function closeMenu() {
    $("#admin-nav").classList.remove("open");
    $("#menu-toggle").setAttribute("aria-expanded", "false");
    $("#account-more").open = false;
  }

  function showView(focus) {
    if (tool.hidden) return;
    const view = viewNow();
    closeMenu();
    tool.dataset.view = view;
    for (const link of $("#views").children) {
      if (link.hash === `#${view}`) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    $("#title").textContent = VIEWS[view];
    if (focus) {
      scrollTo(0, 0);
      $("#title").focus();
    }
    load();
  }

  /* --- Vào, ra --- */

  function enter() {
    loc = xoaLoc();
    month.value = fShop.value = fStatus.value = "";
    loginBox.hidden = true;
    tool.hidden = false;
    document.body.classList.add("in-shell");
    showView();
  }

  function showLogin(note = "") {
    luot++; // trả lời đến muộn không được vẽ dữ liệu khách sau khi đã thoát
    data = null;
    nho.clear();
    body.innerHTML = "";
    closeMenu();
    for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
    notice($("#status"), "");
    tool.hidden = true;
    document.body.classList.remove("in-shell");
    loginBox.hidden = false;
    $("#login-error").textContent = note;
  }

  addEventListener("tdc-het-phien", (e) => e.detail === "chu" && showLogin("Phiên đăng nhập đã hết. Đăng nhập lại."));
  addEventListener("hashchange", () => showView(true));
  addEventListener("pageshow", (e) => e.persisted && !tool.hidden && !docPhien("chu") && location.reload());

  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const { user, pass } = loginForm.elements;
    const button = loginForm.querySelector(".primary"), error = $("#login-error");
    for (const field of [user, pass]) field.removeAttribute("aria-invalid");
    error.textContent = "";
    const wrong = (field, text) => {
      error.textContent = text;
      field.setAttribute("aria-invalid", "true");
      field.focus();
    };
    if (!user.value.trim()) return wrong(user, "Nhập tài khoản.");
    if (!pass.value) return wrong(pass, "Nhập mật khẩu.");
    button.disabled = true;
    button.textContent = "Đang đăng nhập...";
    try {
      const s = await goi("dangNhap", { taiKhoan: user.value.trim(), matKhau: pass.value, vaiTro: "chu" });
      ghiPhien("chu", { token: s.token });
      loginForm.reset();
      enter();
    } catch (err) {
      wrong(user, err.message);
    }
    button.disabled = false;
    button.textContent = "Đăng nhập";
  });

  $("#peek").addEventListener("click", () => {
    const pass = loginForm.elements.pass, show = pass.type === "password";
    pass.type = show ? "text" : "password";
    $("#peek").textContent = show ? "Ẩn" : "Hiện";
  });

  $("#logout").addEventListener("click", async (e) => {
    e.currentTarget.disabled = true;
    luot++; // trả lời đến trong lúc đang thoát thì bỏ
    nho.clear();
    const s = docPhien("chu");
    try {
      if (s) await goi("dangXuat", { token: s.token });
    } catch { /* máy chủ chưa nhận thì phiên tự hết hạn */ }
    ghiPhien("chu", null);
    history.replaceState(null, "", location.pathname);
    location.reload();
  });
  $("#change-password").addEventListener("click", () => moDoiMatKhau("chu", () => notice($("#status"), "Đã đổi mật khẩu.", "ok")));
  $("#menu-toggle").addEventListener("click", (e) => e.currentTarget.setAttribute("aria-expanded", $("#admin-nav").classList.toggle("open")));
  // Bấm ra ngoài, bấm một việc trong menu, hoặc Escape thì đóng menu Tài khoản.
  const account = $("#account-more");
  document.addEventListener("click", (e) => {
    if (e.target.closest("#admin-nav a")) return closeMenu();
    if (!e.target.closest("#account-more") || e.target.closest("#account-more button")) account.open = false;
  });
  account.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    account.open = false;
    account.querySelector("summary").focus();
  });

  /* --- Lọc, trang, báo cáo --- */

  const locLai = (moi) => { Object.assign(loc, { trang: 1 }, moi); load(); };
  month.addEventListener("change", () => locLai({ thang: month.value }));
  fShop.addEventListener("change", () => locLai({ maShop: fShop.value }));
  fStatus.addEventListener("change", () => locLai({ trangThai: fStatus.value }));
  chon(fStatus, Object.entries(TRANG_THAI), "");
  $("#reload").addEventListener("click", load);
  $("#prev").addEventListener("click", () => !dangTai && locLai({ trang: loc.trang - 1 }));
  $("#next").addEventListener("click", () => !dangTai && locLai({ trang: loc.trang + 1 }));

  function taiBaoCao() {
    const cot = [["Mã shop", "maShop"], ["Shop", "tenShop"], ["Món đồ", "soMon"], ["Đơn", "don"], ["Chờ xác nhận", "cho"], ["Tiền thuê", "tienThue"], ["Tiền giảm", "tienGiam"], ["Hoa hồng", "hoaHong"],
      ["Hoa hồng đơn đã trả đồ", "hoaHongDaTra"], ["Hoa hồng đơn chưa trả đồ", "hoaHongChuaTra"], ["Tỷ lệ (%)", "tyLe"]];
    const tong = cot.map(([, k], i) => (i === 0 ? "Tổng" : k === "tenShop" || k === "tyLe" ? "" : data.shop.reduce((a, s) => a + Number(s[k]), 0)));
    const rows = [cot.map(([t]) => t), ...data.shop.map((s) => cot.map(([, k]) => s[k])), tong];
    // Mảng ô: chữ luôn là chữ, tên bắt đầu bằng "=" không thành công thức.
    const trang = XLSX.utils.aoa_to_sheet(rows), tep = XLSX.utils.book_new();
    trang["!cols"] = cot.map(([, k]) => ({ wch: k === "tenShop" ? 34 : 16 }));
    XLSX.utils.book_append_sheet(tep, trang, "Theo shop");
    XLSX.writeFile(tep, `bao-cao-shop-${loc.thang || "tat-ca"}.xlsx`);
  }

  body.addEventListener("click", (e) => {
    const button = e.target.closest("button");
    if (!button) return;
    if (button.id === "again") load();
    else if (button.id === "bao-cao") taiBaoCao();
    else if (button.dataset.shop) {
      Object.assign(loc, { maShop: button.dataset.shop, trangThai: "", trang: 1 });
      fStatus.value = "";
      location.hash = "don-thue"; // hashchange sẽ tải
    }
  });

  if (docPhien("chu")) enter();
  else showLogin();
}
