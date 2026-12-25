// Phần của khách trên trang chủ: tài khoản, gửi yêu cầu thuê, "Đơn của tôi".
// Nạp trước app.js, chỉ gọi hàm dùng chung khi initKhach() được gọi.
function initKhach({ find, itemHref, priceText, perDay, trial, codes, promoText, refresh }) {
  const auth = $("#auth"), authForm = $("#auth-form"), order = $("#order-dialog"), body = $("#order-body");
  const account = $("#account"), menu = $("#account-menu");
  let mode = "login", afterSignIn = null, attempt = null, sending = false, toastTimer;

  const toast = (text, loai) => {
    clearTimeout(toastTimer);
    notice($("#save-status"), text, loai);
    toastTimer = setTimeout(() => notice($("#save-status"), ""), 6000);
  };
  const phoneOf = (s) => String(s ?? "").replace(/\D/g, "");

  /* --- Đầu trang --- */

  function paintAccount() {
    const s = docPhien("khach");
    $("span", account).textContent = s ? s.ten.split(/\s+/).pop() : "Đăng nhập";
    account.setAttribute("aria-label", s ? `Tài khoản của ${s.ten}` : "Đăng nhập");
    account.classList.toggle("signed", Boolean(s));
    if (s) account.setAttribute("aria-haspopup", "true");
    else account.removeAttribute("aria-haspopup");
    $("#account-name").textContent = s ? s.ten : "";
  }

  account.addEventListener("click", () => (docPhien("khach") ? menu.togglePopover() : signIn()));
  menu.addEventListener("click", async (e) => {
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (!e.target.closest("a, button")) return;
    menu.hidePopover();
    if (act === "password") moDoiMatKhau("khach", () => toast("Đã đổi mật khẩu.", "ok"));
    if (act !== "logout") return;
    const s = docPhien("khach");
    ghiPhien("khach", null);
    signedChanged();
    toast("Đã đăng xuất.", "ok");
    account.focus();
    try {
      if (s) await goi("dangXuat", { token: s.token });
    } catch { /* máy chủ chưa nhận thì phiên tự hết hạn */ }
  });

  function signedChanged() {
    paintAccount();
    if (!$("#orders-body")) return;
    list = null;
    paintOrders();
    if (docPhien("khach")) poll.start();
    else poll.stop();
  }

  // Phiên hết hạn, hoặc tab khác vừa đăng nhập, đăng xuất.
  addEventListener("tdc-het-phien", (e) => e.detail === "khach" && signedChanged());
  addEventListener("storage", (e) => e.key === "tdc-khach" && signedChanged());

  /* --- Đăng nhập, tạo tài khoản --- */

  function setMode(next) {
    mode = next;
    const register = mode === "register";
    for (const b of auth.querySelectorAll("[data-mode]")) b.setAttribute("aria-pressed", b.dataset.mode === mode);
    $("#auth-title").textContent = register ? "Tạo tài khoản" : "Đăng nhập";
    $("#auth-submit").textContent = register ? "Tạo tài khoản" : "Đăng nhập";
    for (const el of auth.querySelectorAll("[data-register]")) el.hidden = !register;
    authForm.elements.matkhau.autocomplete = register ? "new-password" : "current-password";
    clearErrors();
  }

  function clearErrors() {
    for (const el of authForm.querySelectorAll("[data-for]")) el.textContent = "";
    for (const el of authForm.querySelectorAll("input")) el.removeAttribute("aria-invalid");
    $("#auth-error").textContent = "";
  }

  function signIn(then, note = "") {
    afterSignIn = then || null;
    authForm.reset();
    setMode("login");
    $("#auth-note").textContent = note;
    $("#auth-peek").textContent = "Hiện";
    authForm.elements.matkhau.type = "password";
    auth.showModal();
    authForm.elements.sdt.focus();
  }

  for (const b of auth.querySelectorAll("[data-mode]")) b.addEventListener("click", () => setMode(b.dataset.mode));
  $("#auth-peek").addEventListener("click", () => {
    const field = authForm.elements.matkhau, show = field.type === "password";
    field.type = show ? "text" : "password";
    $("#auth-peek").textContent = show ? "Ẩn" : "Hiện";
  });

  authForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearErrors();
    const { ten, sdt, matkhau } = authForm.elements;
    const register = mode === "register";
    // "+84 90..." → "090...", giống máy chủ.
    const phone = sdt.value.replace(/[\s.()-]/g, "").replace(/^\+?84(?=\d{9}$)/, "0");
    const problems = [
      register && ten.value.trim().length < 2 && [ten, "Nhập họ tên, ít nhất 2 ký tự."],
      !/^0\d{9}$/.test(phone) && [sdt, "Nhập số điện thoại 10 số, bắt đầu bằng 0."],
      register ? matkhau.value.length < 6 && [matkhau, "Mật khẩu cần ít nhất 6 ký tự."] : !matkhau.value && [matkhau, "Nhập mật khẩu."],
    ].filter(Boolean);
    if (problems.length) {
      for (const [field, text] of problems) {
        field.setAttribute("aria-invalid", "true");
        $(`[data-for="${field.name}"]`, authForm).textContent = text;
      }
      return problems[0][0].focus();
    }
    const button = $("#auth-submit"), label = button.textContent;
    button.disabled = true;
    button.textContent = register ? "Đang tạo tài khoản..." : "Đang đăng nhập...";
    try {
      const s = await goi(register ? "dangKy" : "dangNhap", register
        ? { ten: ten.value.trim(), dienThoai: phone, matKhau: matkhau.value }
        : { taiKhoan: phone, matKhau: matkhau.value, vaiTro: "khach" });
      ghiPhien("khach", { token: s.token, ten: s.ten, sdt: phone });
      signedChanged();
      const then = afterSignIn;
      afterSignIn = null;
      if (auth.open) {
        auth.close();
        if (then) then();
        else toast(`Chào ${s.ten}, bạn đã đăng nhập.`, "ok");
      }
    } catch (err) {
      $("#auth-error").textContent = err.message;
    }
    button.disabled = false;
    button.textContent = label;
  });

  /* --- Gửi yêu cầu thuê --- */

  const priceLine = (item, days) => {
    if (item.price === null) return "Shop sẽ báo giá";
    const rent = tienThueTam(item.price, item.unit, days);
    if (rent === null) return "Shop xác nhận tổng tiền";
    return (perDay(item) ? `${days} ngày × ${money(item.price)} = ` : "") + money(rent);
  };

  function book(item, dates, ma) {
    if (!docPhien("khach")) return signIn(() => book(item, dates, ma), "Đăng nhập để gửi yêu cầu thuê. Ngày bạn chọn vẫn còn đó, nhưng chưa giữ chỗ.");
    const s = docPhien("khach");
    // Mở lại hộp thoại sau lần gửi lỗi mạng: giữ mã đã nhập để gửi lại đúng yêu cầu cũ.
    ma ??= (attempt?.payload.maDo === item.id && attempt.payload.maGiam) || "";
    const days = checkDates(dates.ngayNhan, dates.ngayTra, todayVN()).days;
    const rows = [
      ["Món", esc(item.name)],
      ["Shop", esc(item.shop.name)],
      dates.size && ["Size", esc(dates.size)],
      ["Ngày nhận", showDay(dates.ngayNhan)],
      ["Ngày trả", showDay(dates.ngayTra)],
      ["Số ngày", days],
      !perDay(item) && item.price !== null && ["Giá niêm yết", esc(priceText(item))],
      ["Tiền thuê", esc(priceLine(item, days))],
      ["Tiền cọc", item.deposit === null ? "Chưa gồm, hỏi shop" : esc(depositText(item.deposit) + (item.deposit ? " (hoàn lại khi trả đồ)" : ""))],
      dates.ghiChu && ["Lời nhắn", esc(dates.ghiChu)],
      ["Người thuê", esc([s.ten, s.sdt].filter(Boolean).join(", "))],
    ].filter(Boolean);
    body.innerHTML = `<div class="order-head"><img ${srcAttr(item.img)} alt="" width="72" height="96"><h2 id="order-title">Xác nhận yêu cầu thuê</h2></div>
      <dl class="summary">${rows.map(([term, value]) => `<div><dt>${term}</dt><dd>${value}</dd></div>`).join("")}</dl>
      <label>Mã giảm giá (không bắt buộc)<input id="order-code" maxlength="30" autocapitalize="characters" autocomplete="off" spellcheck="false" aria-describedby="order-code-note order-error" value="${esc(ma)}"></label>
      ${codes().map((p) => `<p class="muted">${esc(promoText(p))}</p><p><button type="button" class="btn" data-code="${esc(p.ma)}">Dùng mã ${esc(p.ma)}</button></p>`).join("")}
      <p class="muted" id="order-code-note">Tiền giảm được trừ khi shop xác nhận tiền thuê.</p>
      <p class="trial">${trial}</p>
      <p class="error" id="order-error" role="alert"></p>
      <div class="actions"><button type="button" class="btn" data-close>Quay lại</button><button type="button" class="btn primary" id="send">Gửi yêu cầu</button></div>`;
    if (!order.open) order.showModal();
    $("#send", body).focus();
    const code = $("#order-code", body);
    code.addEventListener("input", () => code.removeAttribute("aria-invalid"));
    for (const b of body.querySelectorAll("[data-code]")) {
      b.addEventListener("click", () => {
        code.value = b.dataset.code;
        code.removeAttribute("aria-invalid");
      });
    }
    $("#send", body).addEventListener("click", () => send(item, dates, s));
  }

  async function send(item, dates, s) {
    if (sending) return;
    sending = true;
    const button = $("#send", body), error = $("#order-error", body), code = $("#order-code", body);
    const ma = code.value.trim().toUpperCase();
    // Cùng nội dung thì giữ cùng mã để gửi lại không sinh đơn trùng; đổi ngày, lời nhắn, mã giảm thì là yêu cầu mới.
    const payload = { maDo: item.id, ...dates, ...(ma ? { maGiam: ma } : {}) };
    const key = JSON.stringify([s.sdt, payload]);
    if (attempt?.key !== key) attempt = { key, payload, maYeuCau: crypto.randomUUID() };
    const mine = attempt;
    code.removeAttribute("aria-invalid");
    button.disabled = true;
    button.textContent = "Đang gửi yêu cầu...";
    error.textContent = "";
    let don;
    try {
      don = await goiPhien("khach", "datThue", { ...mine.payload, maYeuCau: mine.maYeuCau });
    } catch (err) {
      sending = false;
      if (err.code === "CHUA_DANG_NHAP" && order.open) {
        order.close();
        return signIn(() => book(item, dates, ma), "Phiên đăng nhập đã hết. Đăng nhập lại để gửi tiếp.");
      }
      if (["KIN_LICH", "HET_HANG"].includes(err.code)) refresh(); // lịch trên trang đã cũ
      // Lỗi mạng hoặc máy chủ bận thì gửi lại có ích; lỗi nghiệp vụ (kín lịch, hết hàng) thì không.
      const retry = ["MANG", "BAN", "LOI"].includes(err.code);
      const text = `${err.message} ${retry ? "Yêu cầu chưa được xác nhận là đã gửi, bạn có thể thử lại." : "Yêu cầu chưa được gửi."}`;
      if (!order.open || !button.isConnected) return toast(text, "loi");
      button.disabled = false;
      button.textContent = retry ? "Thử gửi lại" : "Gửi yêu cầu";
      error.textContent = text;
      if (err.code !== "MA_GIAM") return button.focus();
      error.textContent += " Bạn có thể sửa hoặc xóa mã rồi gửi lại.";
      code.setAttribute("aria-invalid", "true");
      return code.focus();
    }
    sending = false;
    attempt = null;
    // Bỏ ngày đã chọn trước khi tải lịch mới, kẻo chính đơn vừa gửi bị báo là "người khác đang giữ".
    for (const input of document.querySelectorAll("#from, #to")) input.value = "";
    refresh();
    if (!order.open || !button.isConnected) return toast(`Đã gửi yêu cầu, mã đơn ${don.maDon}.`, "ok");
    body.innerHTML = `<div class="sent">
      <svg viewBox="0 0 48 48" aria-hidden="true"><circle class="quay" cx="24" cy="24" r="22"/><circle class="nen" cx="24" cy="24" r="17.5"/><path d="m14 25 7 7 13-15"/></svg>
      <h2 id="order-title" tabindex="-1">Đã gửi yêu cầu</h2>
      <p>Mã đơn <strong>${esc(don.maDon)}</strong></p>
      <p><span class="status cho">Đơn đang chờ shop xác nhận</span></p>
      ${holdText(don) ? `<p>${esc(holdText(don))}</p>` : ""}
      <p>${esc(don.tenDo)}${don.size ? `, size ${esc(don.size)}` : ""}, ${showDay(don.ngayNhan)} đến ${showDay(don.ngayTra)}</p>
      <p class="trial">${trial}</p>
      <div class="actions">${phoneOf(item.shop.phone) ? `<a class="btn" href="tel:${phoneOf(item.shop.phone)}">Gọi shop</a>` : ""}
        <button type="button" class="btn" data-close>Đóng</button><a class="btn primary" href="#/don-cua-toi" data-close>Xem đơn của tôi</a></div></div>`;
    $("h2", body).focus();
  }

  order.addEventListener("cancel", (e) => sending && e.preventDefault());
  for (const dialog of [auth, order]) {
    dialog.addEventListener("click", (e) => {
      if (e.target.closest("[data-close]") || (e.target === dialog && !sending)) dialog.close();
    });
  }
  auth.addEventListener("close", () => {
    if (!docPhien("khach")) afterSignIn = null;
  });

  /* --- Đơn của tôi --- */

  let list = null, filter = "", problem = "", drawn = "";

  const poll = goiLap(15000, () => goiPhien("khach", "donCuaToi"), (next) => {
    const before = new Map((list || []).map((d) => [d.maDon, d.trangThai]));
    const moved = next.filter((d) => before.has(d.maDon) && before.get(d.maDon) !== d.trangThai && d.trangThai !== "huy");
    if (moved.length) toast(`Đơn ${moved[0].maDon}: ${STATUS[moved[0].trangThai]}.`, { "xac-nhan": "ok", "dang-thue": "ok", "da-tra": "ok", "tu-choi": "loi" }[moved[0].trangThai]);
    list = next;
    problem = "";
    $("#orders-time").textContent = `Cập nhật lúc ${new Date().toLocaleTimeString("vi-VN")}`;
    paintOrders();
  }, (err) => {
    if (err.code === "CHUA_DANG_NHAP") return poll.stop();
    problem = err.message;
    paintOrders();
  });

  function orderCard(d) {
    const item = find(d.maDo);
    const tam = tienThueTam(d.gia, d.donVi, d.soNgay);
    const price = d.gia === null ? "Shop sẽ báo giá"
      : `${money(d.gia)}${d.donVi ? "/" + donViGon(d.donVi) : ""}, ${tam === null ? "shop báo tổng tiền" : `tạm tính ${money(tam)}`}`;
    const code = d.maGiam && d.trangThai === "cho" ? `Mã ${d.maGiam}, giảm ${d.phanTram.toLocaleString("vi-VN")}% khi shop xác nhận tiền thuê` : "";
    const paid = d.tienThue != null && ["xac-nhan", "dang-thue", "da-tra"].includes(d.trangThai)
      ? `Tiền thuê ${money(d.tienThue)}${d.maGiam ? `, giảm ${money(d.tienGiam)} (${d.maGiam})` : ""}, bạn trả shop ${money(d.tienThue - d.tienGiam)}${d.trangThai !== "xac-nhan" || d.tienCoc > 0 ? "" : d.tienCoc === 0 ? ", không cần cọc" : ", chưa gồm tiền cọc, hỏi shop"}` : code;
    // Cọc theo đơn; máy chủ bản cũ không gửi thì coi như chưa ghi.
    const coc = d.tienCoc ?? null, hoan = d.cocHoan ?? null;
    const deposit = coc === null ? ""
      : d.trangThai === "cho" ? (coc ? `Cọc dự kiến ${money(coc)}, trả lại khi trả đồ` : "Không cần cọc")
      : !coc ? ""
      : d.trangThai === "xac-nhan" && d.tienThue != null ? `Khi lấy đồ bạn đưa shop ${money(d.tienThue - d.tienGiam + coc)}, gồm cọc ${money(coc)}. Cọc trả lại khi trả đồ.`
      : d.trangThai === "dang-thue" ? `Shop đang giữ cọc ${money(coc)}, trả lại khi trả đồ.`
      : d.trangThai !== "da-tra" || hoan === null ? ""
      : hoan >= coc ? `Shop đã hoàn cọc ${money(hoan)}.` : `Shop hoàn cọc ${money(hoan)}, giữ lại ${money(coc - hoan)}.`;
    return `<li class="order" data-id="${esc(d.maDon)}">
      <img ${srcAttr(item?.img)} alt="" width="90" height="120" loading="lazy">
      <div class="order-info">
        <p><span class="status ${esc(d.trangThai)}">${esc(STATUS[d.trangThai] || d.trangThai)}</span></p>
        ${holdText(d) ? `<p>${esc(holdText(d))}</p>` : ""}
        <h2>${esc(d.tenDo)}</h2>
        <p class="muted">${esc(d.tenShop)}</p>
        ${d.size ? `<p><strong>Size ${esc(d.size)}</strong></p>` : ""}
        <p><strong>${showDay(d.ngayNhan)} đến ${showDay(d.ngayTra)}</strong> (${d.soNgay} ngày)</p>
        <p>${esc(price)}</p>
        ${paid ? `<p><strong>${esc(paid)}</strong></p>` : ""}
        ${deposit ? `<p>${esc(deposit)}</p>` : ""}
        ${d.loiNhan ? `<p class="reply"><strong>Shop nhắn:</strong> ${esc(d.loiNhan)}</p>` : ""}
        <p class="muted">Mã ${esc(d.maDon)}, gửi lúc ${esc(d.ngayTao.slice(11, 16))} ngày ${showDay(d.ngayTao.slice(0, 10))}</p>
      </div>
      <div class="actions">
        ${item ? `<a class="btn" href="${esc(itemHref(item))}">Xem món</a>` : ""}
        ${phoneOf(item?.shop.phone) ? `<a class="btn" href="tel:${phoneOf(item.shop.phone)}">Gọi shop<span class="so"> ${esc(item.shop.phone)}</span></a>` : ""}
        ${d.trangThai === "cho" ? '<button type="button" class="btn" data-huy>Hủy đơn</button>' : ""}
      </div></li>`;
  }

  function paintOrders() {
    const box = $("#orders-body");
    if (!box) return;
    const signed = Boolean(docPhien("khach"));
    const shown = (list || []).filter((d) => !filter || d.trangThai === filter);
    const state = JSON.stringify([signed, list, filter, problem, (list || []).map((d) => holding(d))]); // hết giờ giữ cũng phải vẽ lại
    if (state === drawn && box.childElementCount) return;
    drawn = state;
    // Vẽ lại thì giữ tiêu điểm ở đúng nút.
    const active = box.contains(document.activeElement) ? document.activeElement : null;
    const key = active && [active.closest(".order")?.dataset.id, active.dataset.filter, active.textContent];
    $("#orders-reload").hidden = !signed;
    if (!signed) {
      $("#orders-time").textContent = "";
      box.innerHTML = '<div class="empty"><p>Đăng nhập để xem các đơn thuê bạn đã gửi.</p><button type="button" class="btn primary" data-login>Đăng nhập</button></div>';
    } else if (!list) {
      box.innerHTML = problem ? `<div class="empty"><p role="alert">${esc(problem)}</p><button type="button" class="btn primary" data-retry>Thử lại</button></div>`
        : '<p role="status">Đang tải đơn của bạn...</p><div class="order skeleton-row" aria-hidden="true"></div><div class="order skeleton-row" aria-hidden="true"></div>';
    } else {
      const chips = [["", "Tất cả"], ...Object.entries(STATUS)].filter(([id]) => !id || id === filter || list.some((d) => d.trangThai === id));
      box.innerHTML = `${problem ? `<p class="notice" role="alert">${esc(problem)} Danh sách có thể đã cũ.</p>` : ""}
        ${list.length ? `<div class="chips" role="group" aria-label="Lọc theo trạng thái">${chips.map(([id, label]) =>
          `<button type="button" class="chip" data-filter="${id}" aria-pressed="${id === filter}">${label} (${list.filter((d) => !id || d.trangThai === id).length})</button>`).join("")}</div>
        <ul class="orders">${shown.map(orderCard).join("") || '<li class="empty">Không có đơn nào ở trạng thái này.</li>'}</ul>`
        : '<div class="empty"><p>Bạn chưa gửi yêu cầu thuê nào.</p><a class="btn primary" href="#/">Tìm đồ để thuê</a></div>'}`;
    }
    if (key) {
      [...box.querySelectorAll("a, button")].find((el) => el.closest(".order")?.dataset.id === key[0]
        && el.dataset.filter === key[1] && (key[1] !== undefined || el.textContent === key[2]))?.focus({ preventScroll: true });
    }
  }

  async function cancel(id, button) {
    if (!await hoi("Hủy đơn này?", "Shop sẽ thấy đơn đã được bạn hủy.", "Hủy đơn", "Giữ đơn")) return;
    button.disabled = true;
    button.textContent = "Đang hủy...";
    poll.dirty();
    try {
      await goiPhien("khach", "huyDon", { maDon: id });
      toast("Đã hủy đơn.", "ok");
      refresh(); // chỗ giữ của đơn vừa hủy đã nhả
      const d = list?.find((x) => x.maDon === id);
      if (d) d.trangThai = "huy";
    } catch (err) {
      toast(err.message, "loi");
    }
    drawn = "";
    poll.dirty();
    paintOrders();
    $("#orders-title")?.focus();
    poll.now();
  }

  function showOrders(view) {
    view.innerHTML = `<div class="wrap orders-page">
      <div class="section-head"><h1 id="orders-title" tabindex="-1">Đơn của tôi</h1>
        <span class="muted" id="orders-time"></span><button type="button" class="btn" id="orders-reload">Tải lại</button></div>
      <div id="orders-body"></div></div>`;
    drawn = "";
    problem = "";
    paintOrders();
    $("#orders-reload", view).addEventListener("click", () => poll.now());
    $("#orders-body", view).addEventListener("click", (e) => {
      if (e.target.closest("[data-login]")) return signIn();
      if (e.target.closest("[data-retry]")) return poll.now();
      const chip = e.target.closest("[data-filter]");
      if (chip) {
        filter = chip.dataset.filter;
        return paintOrders();
      }
      const button = e.target.closest("[data-huy]");
      if (button) cancel(button.closest(".order").dataset.id, button);
    });
    if (docPhien("khach")) poll.start();
  }

  paintAccount();
  return { signIn, book, showOrders, leaveOrders: () => poll.stop() };
}
