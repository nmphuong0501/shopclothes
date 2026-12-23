// Trang quản trị. Dùng chung hàm với api.js, app.js (nạp trước); đơn thuê và món đồ lưu trên máy chủ.
// Bọc trong khối để tên biến không đụng với app.js.
{
  const DUPLICATE = "Ảnh này đã có trong món.";
  const MAX_PHOTOS = 6, MAX_BYTES = 15 * 1024 * 1024, MAX_SIDE = 900;
  const MAX_DATA = 140000; // máy chủ nhận data URL tối đa 140000 ký tự

  const list = $("#list"), find = $("#find"), fileInput = $("#file");
  const statusLine = $("#status"), undoButton = $("#undo"), confirmBox = $("#confirm"), rejectBox = $("#reject");
  const acceptBox = $("#accept"), acceptForm = $("form", acceptBox);
  const loginBox = $("#login"), loginForm = $("#login-form"), tool = $("#tool");
  let shops = [], items = [], shop, shopName = "", statusTimer, undo, picking, filter = "all";
  const byId = new Map(); // món gốc trong file, chỉ của shop đang đăng nhập
  let saved = {};         // id món → phần sửa máy chủ đang giữ
  let pending = {};       // id món → phần vừa sửa, chưa được máy chủ nhận
  const queues = new Map(), timers = new Map(); // mỗi món một hàng đợi để sửa nhanh không đè nhau
  let ready = false;      // đã tải được phần sửa; chưa thì không cho sửa kẻo ghi đè ảnh đã lưu
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

  const VIEWS = [
    { id: "tong-quan", label: "Tổng quan", icon: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" },
    { id: "don-thue", label: "Đơn thuê", icon: "M7 3v4M17 3v4M4 7h16v13H4zM4 11h16M9 15l2 2 4-4" },
    { id: "mon-do", label: "Món đồ", icon: "M12 9V8c0-1 2-1 2-3a2 2 0 0 0-4 0M12 9l-9 7q-1 2 1 2h16q2 0 1-2z" },
  ];
  // chip: false = chỉ hiện chip khi đang lọc theo nó (mở từ Tổng quan).
  const FILTERS = [
    { id: "all", label: "Tất cả", chip: true, test: () => true },
    { id: "in", label: "Còn hàng", test: (i) => i.stock === "in" },
    { id: "out", label: "Hết hàng", chip: true, test: (i) => i.stock === "out" },
    { id: "noprice", label: "Chưa có giá", chip: true, test: (i) => i.price === null },
    { id: "noqty", label: "Chưa có số lượng", chip: true, test: (i) => i.qty == null },
    { id: "nophoto", label: "Chưa có ảnh", test: (i) => !i.photos.length },
    { id: "edited", label: "Đã sửa", chip: true, test: (i) => i.edited },
  ];
  const testOf = (id) => FILTERS.find((x) => x.id === id).test;
  const shown = new Map(); // id món → ảnh đang vẽ (gồm cả ảnh ẩn)

  const editNow = (id) => ({ ...saved[id], ...pending[id] });
  // Số đơn đang thuê của món, lấy từ danh sách đơn (đổi ngay khi giao hoặc nhận lại đồ).
  const outOf = (id) => (orders || []).filter((d) => d.maDo === id && d.trangThai === "dang-thue").length;
  const current = (id) => withEdit(byId.get(id), editNow(id), outOf(id));
  const photosNow = (id) => photosOf(byId.get(id), editNow(id)).map((p) => ({ ...p }));
  const qtyValue = (i) => String(i.qty ?? "");
  const priceValue = (i) => (i.price === null ? "" : i.price.toLocaleString("vi-VN"));
  const sizeValue = (i) => i.sizes.join(", ");
  const card = (id) => [...list.children].find((li) => li.dataset.id === id);

  function say(text, loai, undoAction) {
    clearTimeout(statusTimer);
    notice(statusLine, text, loai);
    undo = undoAction;
    undoButton.hidden = !undoAction;
    if (text && !undoAction) statusTimer = setTimeout(() => notice(statusLine, ""), 4000);
  }

  function fail(id, part, text) {
    const box = card(id)?.querySelector(`[data-error="${part}"]`);
    if (box) box.textContent = text;
  }

  function mark(id, text) {
    const box = card(id)?.querySelector("[data-saving]");
    if (!box) return;
    box.textContent = text;
    box.dataset.loai = { "Đã lưu": "ok", "Chưa lưu": "loi" }[text] || "";
  }

  /* --- Lưu --- */

  // Việc của một món chạy lần lượt. Trả true khi việc xong; lỗi thì báo cạnh ô và trả false.
  function enqueue(id, part, job) {
    const of = shop;
    const next = (queues.get(id) || Promise.resolve()).then(async () => {
      if (shop !== of) return false;
      mark(id, "Đang lưu…");
      fail(id, part, "");
      try {
        await job();
        mark(id, "Đã lưu");
        return true;
      } catch (err) {
        mark(id, "Chưa lưu");
        fail(id, part, err.message);
        say(err.message, "loi");
        return false;
      } finally {
        updateCard(id);
        updateSummary();
      }
    });
    queues.set(id, next);
    return next;
  }

  // Gửi phần đang chờ của món. Máy chủ từ chối thì bỏ phần đó, ô trở về giá trị đã lưu.
  async function send(id) {
    const fields = { ...pending[id] };
    if (!Object.keys(fields).length) return;
    const body = { ...fields };
    // Ảnh giống hệt ảnh gốc thì gửi null để máy chủ dọn phần sửa ảnh.
    if (body.anh && JSON.stringify(body.anh) === JSON.stringify(photosOf(byId.get(id)))) body.anh = null;
    try {
      saved[id] = await goiPhien("shop", "suaMon", { maDo: id, ...body });
    } finally {
      // Ô nào vừa được sửa tiếp trong lúc gửi thì giữ lại cho lượt sau.
      for (const key of Object.keys(fields)) {
        if (pending[id]?.[key] === fields[key]) delete pending[id][key];
      }
    }
  }

  // Ghi vào phần chờ rồi gửi; delay để bấm + - liên tiếp chỉ gửi một lần.
  function change(id, part, fields, delay = 0) {
    pending[id] = { ...pending[id], ...fields };
    updateCard(id);
    updateSummary();
    mark(id, "Đang lưu…");
    const waiting = timers.get(id);
    clearTimeout(waiting?.timer);
    return new Promise((resolve) => {
      const run = () => {
        timers.delete(id);
        const done = enqueue(id, part, () => send(id));
        waiting?.resolve(done);
        resolve(done);
      };
      timers.set(id, { run, resolve, timer: setTimeout(run, delay) });
    });
  }

  // Gửi ngay mọi thay đổi đang chờ và đợi xong (trước khi đăng xuất, khôi phục).
  function flush() {
    for (const { run, timer } of [...timers.values()]) {
      clearTimeout(timer);
      run();
    }
    return Promise.all(queues.values());
  }
  addEventListener("beforeunload", (e) => {
    if (Object.values(pending).some((p) => Object.keys(p).length)) e.preventDefault();
  });

  function savePhotos(id, edit, done = "Đã lưu", undoAction) {
    fail(id, "photo", "");
    const photos = photosNow(id);
    const problem = edit(photos);
    if (problem) {
      fail(id, "photo", problem);
      say(problem, "loi");
      return Promise.resolve(false);
    }
    return change(id, "photo", { anh: photos }).then((ok) => {
      if (ok) say(done, "ok", undoAction);
      return ok;
    });
  }

  function addPhoto(photos, src) {
    if (photos.some((p) => p.src === src)) return DUPLICATE;
    if (photos.length >= MAX_PHOTOS) return `Mỗi món tối đa ${MAX_PHOTOS} ảnh. Xóa bớt rồi thêm.`;
    photos.push({ src, hidden: false });
  }

  function replacePhoto(photos, old, src) {
    const at = photos.findIndex((p) => p.src === old);
    if (at < 0) return "Ảnh cần thay không còn nữa.";
    if (photos.some((p) => p.src === src)) return DUPLICATE;
    photos[at] = { src, hidden: photos[at].hidden };
  }

  /* --- Thêm ảnh --- */

  // Thu nhỏ (cạnh dài tối đa 900px, nền trắng, JPEG) đến khi đủ nhỏ để gửi.
  async function shrink(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Chỉ nhận ảnh JPG, PNG hoặc WebP.");
    if (file.size > MAX_BYTES) throw new Error("Ảnh lớn hơn 15 MB. Chọn ảnh nhỏ hơn.");
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      throw new Error("Không đọc được ảnh này. Thử ảnh khác.");
    }
    const canvas = document.createElement("canvas");
    const pen = canvas.getContext("2d");
    let data = "";
    for (let side = MAX_SIDE; side >= 200; side = Math.round(side * 0.8)) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      pen.fillStyle = "#fff";
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.8, 0.65, 0.5]) {
        data = canvas.toDataURL("image/jpeg", quality);
        if (data.length <= MAX_DATA) break;
      }
      if (data.length <= MAX_DATA) break;
    }
    bitmap.close();
    if (data.length > MAX_DATA) throw new Error("Ảnh này quá nặng. Thử ảnh khác.");
    return data;
  }

  // Tải ảnh lên rồi gắn vào món trong cùng một việc: máy chủ dọn ảnh đã tải mà không món nào dùng.
  async function upload(id, data, edit) {
    const check = edit(photosNow(id), "anh:moi");
    if (check) throw new Error(check);
    const { src } = await goiPhien("shop", "taiAnh", { maDo: id, duLieu: data });
    anhDaTai.set(src, data);
    const photos = photosNow(id);
    const problem = edit(photos, src);
    if (problem) throw new Error(problem);
    pending[id] = { ...pending[id], anh: photos };
    await send(id);
  }

  // old: ảnh cần thay; không có thì thêm mới.
  async function addFiles(id, files, old) {
    if (!ready) return;
    const errors = [];
    let count = 0;
    for (const file of files) {
      mark(id, "Đang tải ảnh lên…");
      say("Đang tải ảnh lên…");
      let data;
      try {
        data = await shrink(file);
      } catch (err) {
        errors.push(`${file.name}: ${err.message}`);
        continue;
      }
      const ok = await enqueue(id, "photo", () => upload(id, data, (photos, src) => (old ? replacePhoto(photos, old, src) : addPhoto(photos, src))));
      if (!ok) {
        errors.push(`${file.name}: ${card(id)?.querySelector('[data-error="photo"]').textContent}`);
        break;
      }
      count++;
    }
    mark(id, errors.length && !count ? "Chưa lưu" : "Đã lưu");
    fail(id, "photo", errors.join(" "));
    say(count ? `Đã lưu ${count} ảnh` : errors.join(" "), count ? "ok" : "loi");
  }

  const loads = (url) => new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => resolve(false), 8000);
    img.onload = img.onerror = (e) => {
      clearTimeout(timer);
      resolve(e.type === "load");
    };
    img.src = url;
  });

  async function addLink(id, input) {
    const url = safeImg(input.value);
    if (!/^https:\/\/[^\s"'<>\\]+$/i.test(url) || url.length > 500) return fail(id, "photo", "Chỉ nhận đường dẫn https:// không có khoảng trắng, tối đa 500 ký tự.");
    fail(id, "photo", "");
    say("Đang tải ảnh từ link…");
    if (!await loads(url)) {
      say("");
      return fail(id, "photo", "Không tải được ảnh từ link này. Kiểm tra lại đường dẫn ảnh.");
    }
    if (await savePhotos(id, (photos) => addPhoto(photos, url))) input.value = "";
  }

  async function removePhoto(id, n, src) {
    const name = byId.get(id).name;
    // Ảnh đã tải lên bị máy chủ xóa hẳn khi gỡ, nên giữ lại dữ liệu trước để hoàn tác được.
    let data;
    if (src.startsWith("anh:")) {
      try {
        data = await taiAnhVe(src);
      } catch { /* không lấy được thì gỡ luôn, không có hoàn tác */ }
    }
    let removed, position;
    const restore = async () => {
      say("Đang đưa lại ảnh…");
      const put = (photos, newSrc) => {
        const problem = addPhoto(photos, newSrc);
        if (problem) return problem;
        photos.pop();
        photos.splice(position, 0, { src: newSrc, hidden: removed.hidden });
      };
      const ok = data ? await enqueue(id, "photo", () => upload(id, data, put))
        : await savePhotos(id, (photos) => put(photos, removed.src));
      if (!ok) return;
      say(`Đã đưa lại ảnh của ${name}.`, "ok");
      card(id)?.querySelector('[data-act="add"]').focus();
    };
    const done = await savePhotos(id, (photos) => {
      position = photos.findIndex((p) => p.src === src);
      if (position < 0) return "Ảnh này không còn nữa.";
      [removed] = photos.splice(position, 1);
    }, `Đã xóa ảnh ${n + 1} của ${name}.`, src.startsWith("anh:") && !data ? undefined : restore);
    if (done && !undoButton.hidden) undoButton.focus();
  }

  /* --- Vẽ --- */

  function tile(item, p, n, isMain) {
    const button = (act, text) =>
      `<button type="button" class="act" data-act="${act}" data-n="${n}" aria-label="${esc(`${text}: ảnh ${n + 1} của ${item.name}`)}">${text}</button>`;
    return `<li class="tile${p.hidden ? " off" : ""}">
      <span class="shot"><img ${srcAttr(p.src)} draggable="false" alt="${esc(`Ảnh ${n + 1} của ${item.name}`)}" width="600" height="800" loading="lazy">
      <span class="tile-state">${p.hidden ? "Đang ẩn" : isMain ? "Ảnh chính" : ""}</span></span>
      ${isMain ? "" : button("main", "Đặt làm ảnh chính")}
      ${button("hide", p.hidden ? "Hiện" : "Ẩn")}
      ${button("replace", "Thay ảnh")}
      ${button("delete", "Xóa")}</li>`;
  }

  // force: ghi đè cả ô đang gõ (khi khôi phục).
  function updateCard(id, force) {
    const li = card(id);
    if (!li) return;
    const item = current(id), photos = photosNow(id);
    const grid = li.querySelector(".photos");

    const signature = JSON.stringify(photos);
    if (grid.dataset.signature !== signature) {
      // Vẽ lại lưới ảnh thì trả tiêu điểm về đúng nút của đúng ảnh.
      const focused = grid.contains(document.activeElement) ? document.activeElement : null;
      const src = focused && shown.get(id)[focused.dataset.n]?.src;
      const main = photos.findIndex((p) => !p.hidden);
      grid.innerHTML = photos.map((p, n) => tile(item, p, n, n === main)).join("")
        || '<li class="no-photo muted">Chưa có ảnh. Kéo ảnh vào đây hoặc bấm Thêm ảnh.</li>';
      grid.dataset.signature = signature;
      shown.set(id, photos);
      datAnh(li.querySelector(".row-open img"), item.img);
      if (focused) {
        const n = photos.findIndex((p) => p.src === src);
        (grid.querySelector(`[data-n="${n}"][data-act="${focused.dataset.act}"]`)
          || grid.querySelector(`[data-n="${n}"]`) || li.querySelector('[data-act="add"]')).focus();
      }
    }

    li.querySelector(".badge").hidden = li.querySelector('[data-act="revert"]').hidden = !item.edited;
    li.querySelector("[data-price]").textContent = item.price === null ? "Chưa có giá"
      : money(item.price) + (item.unit ? `/${item.unit}` : "");
    const total = item.qty ?? 1;
    li.querySelector("[data-rented]").textContent = item.out
      ? `Trong kho ${Math.max(total - item.out, 0)} / tổng ${total}, đang cho thuê ${item.out}` : "";
    const stock = li.querySelector("[data-public]");
    stock.textContent = stockText(item) || "Chưa nhập";
    stock.className = `stock ${item.stock}`;
    const [minus, plus] = li.querySelectorAll('[data-act="step"]');
    minus.setAttribute("aria-disabled", !item.qty);
    plus.setAttribute("aria-disabled", item.qty >= 9999);

    for (const [name, value] of [["price", priceValue(item)], ["qty", qtyValue(item)], ["size", sizeValue(item)]]) {
      const field = li.querySelector(`[name="${name}"]`);
      // Đang gõ hoặc còn chữ không hợp lệ thì không ghi đè.
      const busy = field.value !== field.defaultValue && (field === document.activeElement || field.hasAttribute("aria-invalid"));
      if (!force && busy) continue;
      field.value = field.defaultValue = value;
      field.removeAttribute("aria-invalid");
    }
  }

  // Số liệu ở Tổng quan và trên các chip lọc.
  function updateSummary() {
    if (!shop) return;
    const all = [...byId.keys()].map(current);
    const count = (id) => all.filter(testOf(id)).length;
    $("#stats").innerHTML = [["all", "Món đồ"], ["in", "Còn hàng"], ["out", "Hết hàng"]].map(([id, label]) =>
      `<li><button type="button" data-filter="${id}"><b>${count(id)}</b>${label}</button></li>`).join("");
    $("#todo").innerHTML = [["noqty", "Món chưa nhập số lượng"], ["noprice", "Món chưa có giá"], ["nophoto", "Món chưa có ảnh"]].map(([id, label]) => {
      const n = count(id);
      return `<li><button type="button" data-filter="${id}" class="${n ? "" : "done"}"><b>${n}</b><span>${label}</span><i>${n ? "Xem" : "Đã đủ"}</i></button></li>`;
    }).join("");
    // Sửa chip tại chỗ: vẽ lại đúng lúc người dùng đang bấm thì cú bấm bị mất.
    const chips = $("#filters"), shownChips = FILTERS.filter((x) => x.chip || x.id === filter);
    if ([...chips.children].map((c) => c.dataset.filter).join() !== shownChips.map((x) => x.id).join()) {
      chips.innerHTML = shownChips.map((x) => `<button type="button" class="chip" data-filter="${x.id}"></button>`).join("");
    }
    shownChips.forEach((x, n) => {
      chips.children[n].textContent = `${x.label} (${count(x.id)})`;
      chips.children[n].setAttribute("aria-pressed", x.id === filter);
    });
  }

  const viewNow = () => VIEWS.find((v) => `#${v.id}` === location.hash) || VIEWS[0];

  // Chỉ lọc lại khi đổi từ khóa, đổi chip hoặc mở lại danh sách: đang sửa thì món không tự biến mất.
  function filterCards() {
    const q = norm(find.value), test = testOf(filter);
    for (const li of list.children) {
      li.hidden = !norm(byId.get(li.dataset.id).name).includes(q) || !test(current(li.dataset.id));
    }
    const total = list.children.length, seen = [...list.children].filter((li) => !li.hidden).length;
    $("#summary").textContent = `Đang hiện ${seen} trên ${total} món`;
    $("#empty").hidden = viewNow().id !== "mon-do" || !ready || seen > 0;
    $("#empty").textContent = total ? "Không có món nào khớp. Thử bỏ bớt từ khóa hoặc chọn Tất cả."
      : "Shop này chưa có món nào trên trang.";
  }

  function showView() {
    if (!shop) return;
    const view = viewNow();
    for (const v of VIEWS) $(`#view-${v.id}`).hidden = v !== view;
    for (const link of $("#views").children) {
      if (link.hash === `#${view.id}`) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    filterCards();
    scrollTo(0, 0);
    $(`#view-${view.id} h1`).focus();
  }

  const skeleton = (i, n) => `<li class="admin-item" data-id="${esc(i.id)}">
    <div class="row">
      <button type="button" class="row-open" data-act="open" aria-expanded="false" aria-controls="panel-${n}">
        <img ${srcAttr(i.img)} alt="" width="56" height="72" loading="lazy">
        <span class="row-name"><b>${esc(i.name)}</b> <span class="badge" hidden>Đã sửa</span></span>
        <span class="row-meta"><span>${esc(i.type)}</span><span data-price></span><span data-rented></span><span class="saving" data-saving role="status"></span></span>
        <span class="chev" aria-hidden="true"></span>
      </button>
      <div class="stepper" role="group" aria-label="${esc(`Tổng số lượng: ${i.name}`)}">
        <button type="button" data-act="step" data-by="-1" aria-label="${esc(`Bớt 1: ${i.name}`)}">−</button>
        <input name="qty" type="text" inputmode="numeric" placeholder="–" autocomplete="off" aria-label="${esc(`Tổng số lượng của ${i.name}`)}">
        <button type="button" data-act="step" data-by="1" aria-label="${esc(`Thêm 1: ${i.name}`)}">+</button>
      </div>
      <span class="stock" data-public></span>
      <p class="error" data-error="qty" role="alert"></p>
    </div>
    <div class="panel" id="panel-${n}" hidden>
      <div class="panel-head">
        <a href="${esc("index.html#/do/" + encodeURIComponent(i.id))}" aria-label="${esc(`Xem trên trang: ${i.name}`)}">Xem trên trang</a>
        <button type="button" class="btn" data-act="revert" aria-label="${esc(`Hoàn tác món này: ${i.name}`)}" hidden>Hoàn tác món này</button>
      </div>
      <ul class="photos" aria-label="${esc(`Ảnh của ${i.name}`)}"></ul>
      <div class="actions"><button type="button" class="btn primary" data-act="add" aria-label="${esc(`Thêm ảnh cho ${i.name}`)}">Thêm ảnh</button></div>
      <form class="link-form" novalidate>
        <label>Dán link ảnh<input type="url" name="url" placeholder="https://..." autocomplete="off"></label>
        <button class="btn" aria-label="${esc(`Thêm ảnh từ link cho ${i.name}`)}">Thêm từ link</button>
      </form>
      <p class="error" data-error="photo" role="alert"></p>
      <label class="price-field">Giá thuê (đ${i.unit ? "/" + esc(i.unit) : ""})<input name="price" inputmode="numeric" placeholder="Chưa có giá" autocomplete="off"></label>
      <p class="error" data-error="price" role="alert"></p>
      <label class="price-field">Size<input name="size" maxlength="60" placeholder="Ví dụ: S, M, L" autocomplete="off"></label>
      <p class="error" data-error="size" role="alert"></p>
      <p class="muted">Số lượng là tổng số món shop có, kể cả món đang cho thuê. Nhập 0 thì món hiện là Hết hàng và khách không đặt được.</p>
    </div>
  </li>`;

  // Tải phần shop đã sửa. Chưa tải được thì chưa cho sửa món.
  async function loadEdits() {
    const of = shop;
    ready = false;
    $("#overview").hidden = $("#items-tools").hidden = list.hidden = true;
    $("#items-load").innerHTML = '<p role="status">Đang tải dữ liệu shop...</p><div class="skeleton-row"></div><div class="skeleton-row"></div>';
    let data;
    try {
      data = await goi("danhMuc");
    } catch (err) {
      if (shop !== of) return;
      $("#items-load").innerHTML = `<div class="empty"><p role="alert">${esc(err.message)} Chưa tải được món đồ nên chưa sửa được.</p><button type="button" class="btn primary" id="retry">Thử lại</button></div>`;
      $("#retry").addEventListener("click", loadEdits);
      return;
    }
    if (shop !== of) return;
    saved = data.sua || {};
    ready = true;
    $("#items-load").innerHTML = "";
    list.innerHTML = [...byId.keys()].map((id, n) => skeleton(current(id), n)).join("");
    for (const id of byId.keys()) updateCard(id, true);
    $("#overview").hidden = false;
    $("#items-tools").hidden = list.hidden = !byId.size;
    updateSummary();
    filterCards();
    $("#stats").classList.add("enter");
    $("#todo").classList.add("enter");
  }

  /* --- Đơn thuê --- */

  const TABS = [
    { id: "cho", label: "Chờ xác nhận", test: (d) => d.trangThai === "cho", empty: "Không có đơn nào đang chờ." },
    { id: "xac-nhan", label: "Đã xác nhận", test: (d) => d.trangThai === "xac-nhan", empty: "Chưa có đơn nào chờ khách đến lấy đồ." },
    { id: "dang-thue", label: "Đang thuê", test: (d) => d.trangThai === "dang-thue", empty: "Không có món nào đang cho thuê." },
    { id: "xong", label: "Đã xong", test: (d) => ["da-tra", "tu-choi", "huy"].includes(d.trangThai), empty: "Chưa có đơn nào đã xong." },
  ];
  const SHOP_STATUS = { cho: "Chờ xác nhận", "xac-nhan": "Đã xác nhận", "dang-thue": "Đang thuê", "tu-choi": "Đã từ chối", huy: "Khách đã hủy", "da-tra": "Đã trả đồ" };
  const BUSY_TEXT = { "xac-nhan": "Đang xác nhận...", "tu-choi": "Đang từ chối...", "dang-thue": "Đang lưu...", "da-tra": "Đang lưu..." };
  let rentedKey = ""; // món đang cho thuê đã vẽ lên thẻ món
  let orders = null, orderTab = "cho", orderProblem = "", newTimer;
  const working = new Map(), orderErrors = new Map(); // mã đơn → việc đang gửi / lỗi

  const poll = goiLap(12000, () => goiPhien("shop", "donShop"), (next) => {
    const known = orders && new Set(orders.map((d) => d.maDon));
    const fresh = known ? next.filter((d) => d.trangThai === "cho" && !known.has(d.maDon)) : [];
    // Máy chủ đã nhận dù lời trả bị rớt: trạng thái đổi thì bỏ lỗi cũ của đơn đó.
    for (const d of orders || []) if (next.find((n) => n.maDon === d.maDon)?.trangThai !== d.trangThai) orderErrors.delete(d.maDon);
    orders = next;
    orderProblem = "";
    $("#orders-time").textContent = `Cập nhật lúc ${new Date().toLocaleTimeString("vi-VN")}`;
    paintOrders();
    if (!fresh.length) return;
    clearTimeout(newTimer);
    $("#new-order").innerHTML = `<span>Có đơn mới: ${esc(fresh[0].tenKhach)}, ${esc(fresh[0].tenDo)}${fresh.length > 1 ? ` và ${fresh.length - 1} đơn khác` : ""}</span> <a href="#don-thue">Xem đơn</a>`;
    newTimer = setTimeout(() => ($("#new-order").innerHTML = ""), 10000);
  }, (err) => {
    if (err.code === "CHUA_DANG_NHAP") return;
    orderProblem = err.message;
    paintOrders();
  });

  const overdue = (d) => d.trangThai === "dang-thue" && d.ngayTra < todayVN();

  // Đơn đang chờ trùng ngày với đơn đã xác nhận của cùng món.
  const clash = (d) => d.trangThai === "cho" && orders.find((o) => (o.trangThai === "xac-nhan" || o.trangThai === "dang-thue") && o.maDo === d.maDo
    && o.ngayNhan <= d.ngayTra && (overdue(o) ? todayVN() : o.ngayTra) >= d.ngayNhan);

  // Tính như máy chủ: website chịu phần giảm, không vượt hoa hồng của đơn.
  function moneyText(d, tien) {
    const gop = Math.round(tien * d.tyLe / 100);
    const giam = Math.min(Math.round(tien * d.phanTram / 100), gop);
    return `Thu khách ${money(tien - giam)}. Trả website ${money(gop - giam)} (hoa hồng ${d.tyLe.toLocaleString("vi-VN")}%${d.maGiam ? ", đã trừ mã giảm" : ""}).`;
  }

  function orderCard(d) {
    const paid = d.tienThue != null && ["xac-nhan", "dang-thue", "da-tra"].includes(d.trangThai)
      ? `Thu khách ${money(d.tienThue - d.tienGiam)}. Trả website ${money(d.hoaHong)} (hoa hồng ${d.tyLe.toLocaleString("vi-VN")}%${d.maGiam ? ", đã trừ mã giảm" : ""}).` : "";
    const item = byId.has(d.maDo) ? current(d.maDo) : null;
    const doing = working.get(d.maDon), other = clash(d);
    const daily = d.donVi.toLocaleLowerCase("vi") === "ngày";
    const price = d.gia === null ? "Chưa có giá, shop báo khách"
      : daily ? `${money(d.gia)}/ngày, tạm tính ${money(d.gia * d.soNgay)}` : `${money(d.gia)}${d.donVi ? "/" + d.donVi : ""}`;
    const button = (act, text, primary) => `<button type="button" class="btn${primary ? " primary" : ""}" data-order="${act}"${doing ? " disabled" : ""}>${doing === act ? BUSY_TEXT[act] : text}</button>`;
    return `<li class="order" data-id="${esc(d.maDon)}"${doing ? ' aria-busy="true"' : ""}>
      <img ${srcAttr(item?.img)} alt="" width="90" height="120" loading="lazy">
      <div class="order-info">
        <p><span class="status ${esc(d.trangThai)}">${esc(SHOP_STATUS[d.trangThai] || d.trangThai)}</span></p>
        <h2>${esc(d.tenDo)}</h2>
        <p><strong>${esc(d.tenKhach)}</strong> <a class="tel" href="tel:${esc(String(d.dienThoai).replace(/\D/g, ""))}">${esc(d.dienThoai)}</a></p>
        <p><strong>${showDay(d.ngayNhan)} đến ${showDay(d.ngayTra)}</strong> (${d.soNgay} ngày)</p>
        <p>${esc(price)}</p>
        ${d.maGiam ? `<p>Mã giảm giá ${esc(d.maGiam)} (giảm ${d.phanTram.toLocaleString("vi-VN")}%)</p>` : ""}
        ${paid ? `<p><strong>${esc(paid)}</strong></p>` : ""}
        ${d.ghiChu ? `<p class="reply"><strong>Khách nhắn:</strong> ${esc(d.ghiChu)}</p>` : ""}
        ${d.loiNhan ? `<p class="muted">Bạn đã nhắn: ${esc(d.loiNhan)}</p>` : ""}
        <p class="muted">Mã ${esc(d.maDon)}, nhận lúc ${esc(d.ngayTao.slice(11, 16))} ngày ${showDay(d.ngayTao.slice(0, 10))}</p>
        ${overdue(d) ? `<p class="clash">Quá hạn trả: hẹn trả ngày ${showDay(d.ngayTra)}.</p>` : ""}
        ${other ? `<p class="clash">Trùng ngày với đơn đã xác nhận ${esc(other.maDon)} (${showDay(other.ngayNhan)} đến ${showDay(other.ngayTra)}).</p>` : ""}
        <p class="error" role="alert">${esc(orderErrors.get(d.maDon) || "")}</p>
      </div>
      <div class="actions">${d.trangThai === "cho" ? button("xac-nhan", "Xác nhận", true) + button("tu-choi", "Từ chối")
        : d.trangThai === "xac-nhan" ? button("dang-thue", "Đã cọc, giao đồ", true) + button("tu-choi", "Khách không đến")
        : d.trangThai === "dang-thue" ? button("da-tra", "Đã trả đồ", true) : ""}</div></li>`;
  }

  function paintOrders() {
    // Món đang cho thuê đổi thì vẽ lại thẻ món (ô đang gõ dở được giữ nguyên).
    const rentedNow = (orders || []).filter((d) => d.trangThai === "dang-thue").map((d) => d.maDo).sort().join();
    if (ready && rentedNow !== rentedKey) {
      rentedKey = rentedNow;
      for (const id of byId.keys()) updateCard(id);
      updateSummary();
    }
    const box = $("#orders-body"), waiting = (orders || []).filter(TABS[0].test).length;
    document.title = `${waiting ? `(${waiting}) ` : ""}${shopName} | Quản trị`;
    const badge = $('#views [href="#don-thue"] .bubble');
    badge.textContent = waiting;
    badge.hidden = !waiting;
    $("#waiting").innerHTML = !orders ? `<p class="muted" role="status">${esc(orderProblem || "Đang tải đơn thuê...")}</p>`
      : `<a class="waiting${waiting ? " some" : ""}" href="#don-thue"><b>${waiting}</b><span>đơn chờ xác nhận</span><i>Xem đơn thuê</i></a>`;
    for (const tab of $("#order-tabs").children) {
      const t = TABS.find((x) => x.id === tab.dataset.tab);
      tab.textContent = orders ? `${t.label} (${orders.filter(t.test).length})` : t.label;
      tab.setAttribute("aria-pressed", t.id === orderTab);
    }
    const t = TABS.find((x) => x.id === orderTab);
    const html = !orders ? (orderProblem ? `<div class="empty"><p role="alert">${esc(orderProblem)}</p></div>` : '<p role="status">Đang tải đơn thuê...</p><div class="skeleton-row"></div>')
      : `${orderProblem ? `<p class="notice" role="alert">${esc(orderProblem)} Danh sách có thể đã cũ.</p>` : ""}
        <ul class="orders">${orders.filter(t.test).map(orderCard).join("") || `<li class="empty">${t.empty}</li>`}</ul>`;
    if (box.drawn === html) return;
    // Vẽ lại thì giữ tiêu điểm ở đúng nút của đúng đơn.
    const active = box.contains(document.activeElement) ? document.activeElement : null;
    const key = active && [active.closest(".order")?.dataset.id, active.dataset.order];
    box.innerHTML = html;
    box.drawn = html;
    if (key) {
      const li = [...box.querySelectorAll(".order")].find((el) => el.dataset.id === key[0]);
      (li?.querySelector(key[1] ? `[data-order="${key[1]}"]` : ".tel") || $("#view-don-thue h1")).focus({ preventScroll: true });
    }
  }

  async function setStatus(id, trangThai, loiNhan, tienThue) {
    if (working.has(id)) return;
    working.set(id, trangThai);
    orderErrors.delete(id);
    poll.dirty();
    paintOrders();
    try {
      const don = await goiPhien("shop", "capNhatDon", { maDon: id, trangThai, ...(loiNhan ? { loiNhan } : {}), ...(tienThue ? { tienThue } : {}) });
      orders = orders.map((d) => (d.maDon === id ? don : d));
      say({ "xac-nhan": "Đã xác nhận đơn.", "tu-choi": "Đã từ chối đơn.", "dang-thue": "Đã giao đồ, tồn kho trừ 1.", "da-tra": "Đã nhận lại đồ, tồn kho cộng 1." }[trangThai], "ok");
    } catch (err) {
      orderErrors.set(id, err.message);
      say(err.message, "loi");
    }
    working.delete(id);
    poll.dirty();
    paintOrders();
    poll.now(); // có thể máy chủ đã nhận dù báo lỗi mạng: hỏi lại cho chắc
  }

  $("#order-tabs").addEventListener("click", (e) => {
    const tab = e.target.closest("[data-tab]");
    if (!tab) return;
    orderTab = tab.dataset.tab;
    paintOrders();
  });
  $("#orders-body").addEventListener("click", async (e) => {
    const button = e.target.closest("[data-order]");
    if (!button) return;
    const id = button.closest(".order").dataset.id;
    if (button.dataset.order === "xac-nhan") return askMoney(id);
    if (button.dataset.order === "dang-thue") {
      const d = orders.find((o) => o.maDon === id);
      if (await hoi("Giao đồ cho khách?", `${d.tenKhach} đã đặt cọc và nhận "${d.tenDo}". Tồn kho trừ 1.`, "Đã cọc, giao đồ", "Chưa giao")) setStatus(id, "dang-thue");
      return;
    }
    if (button.dataset.order !== "tu-choi") return setStatus(id, button.dataset.order);
    rejectBox.returnValue = "";
    rejectBox.dataset.id = id;
    $("textarea", rejectBox).value = "";
    rejectBox.showModal();
  });
  rejectBox.addEventListener("close", () => {
    if (rejectBox.returnValue === "reject") setStatus(rejectBox.dataset.id, "tu-choi", $("textarea", rejectBox).value.trim());
  });
  /* Xác nhận đơn: shop nhập tiền thuê đã thống nhất. */
  const moneyField = acceptForm.elements.tien;
  // "300.000" → 300000; gõ sai hoặc ngoài khoảng → null.
  const typedMoney = () => {
    const text = moneyField.value.replace(/[\s.]|đ$/g, ""), n = Number(text);
    return /^\d+$/.test(text) && n >= 1 && n <= 1e9 ? n : null;
  };
  function paintMoney() {
    const d = orders?.find((o) => o.maDon === acceptBox.dataset.id), tien = typedMoney();
    moneyField.removeAttribute("aria-invalid");
    $("#accept-error").textContent = "";
    $("#accept-sum").textContent = !d || tien === null ? ""
      : d.tyLe === null ? `Thu khách ${money(tien)}. Hoa hồng tính theo tỷ lệ hiện hành khi xác nhận.` // đơn cũ
      : moneyText(d, tien);
  }
  function askMoney(id) {
    const d = orders.find((o) => o.maDon === id);
    const daily = d.donVi.toLocaleLowerCase("vi") === "ngày";
    acceptBox.dataset.id = id;
    moneyField.value = d.gia === null ? "" : (daily ? d.gia * d.soNgay : d.gia).toLocaleString("vi-VN");
    paintMoney();
    acceptBox.showModal();
    moneyField.focus();
  }
  moneyField.addEventListener("input", paintMoney);
  $("[data-close]", acceptBox).addEventListener("click", () => acceptBox.close());
  acceptForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const tien = typedMoney();
    if (tien === null) {
      $("#accept-error").textContent = "Nhập tiền thuê từ 1 đến 1.000.000.000 đồng.";
      moneyField.setAttribute("aria-invalid", "true");
      return moneyField.focus();
    }
    acceptBox.close();
    setStatus(acceptBox.dataset.id, "xac-nhan", "", tien);
  });
  $("#orders-reload").addEventListener("click", async (e) => {
    const button = e.currentTarget;
    button.disabled = true;
    button.textContent = "Đang tải...";
    await poll.now();
    button.disabled = false;
    button.textContent = "Tải lại";
  });
  $("#new-order").addEventListener("click", (e) => {
    if (!e.target.closest("a")) return;
    orderTab = "cho";
    paintOrders();
    $("#new-order").innerHTML = "";
  });

  /* --- Vào, ra --- */

  // Vào khung quản trị của đúng shop máy chủ trả về.
  function enter(of, name) {
    shop = of;
    shopName = name || of.name;
    byId.clear();
    for (const item of items.filter((i) => i.shop === shop)) byId.set(item.id, item);
    saved = {};
    pending = {};
    queues.clear();
    shown.clear();
    list.innerHTML = "";
    orders = null;
    orderTab = "cho";
    orderProblem = "";
    orderErrors.clear();
    $("#orders-body").drawn = "";
    loginBox.hidden = true;
    loginBox.classList.remove("leaving");
    tool.hidden = false;
    document.body.classList.add("in-shell");
    $("#who").textContent = $("#shop-name").textContent = shopName;
    $("#mark").textContent = [...shopName][0];
    $("#shop-link").href = `index.html#/shop/${encodeURIComponent(shop.id)}`;
    find.value = "";
    filter = "all";
    paintOrders();
    showView();
    loadEdits();
    poll.start();
  }

  function showLogin(note = "") {
    shop = null;
    poll.stop();
    for (const { timer } of timers.values()) clearTimeout(timer);
    timers.clear();
    pending = {};
    $("#new-order").innerHTML = "";
    for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
    say("");
    tool.hidden = true;
    document.body.classList.remove("in-shell");
    document.title = "Đăng nhập shop | Tủ Đồ Chung";
    loginBox.hidden = false;
    const button = loginForm.querySelector(".primary");
    button.disabled = false;
    button.textContent = "Đăng nhập";
    $("#login-error").textContent = note;
    const photo = items.find((i) => i.id === "D069" && i.img) || items.find((i) => i.img);
    $("#login-photo").src = photo?.img || PLACEHOLDER;
  }

  addEventListener("tdc-het-phien", (e) => e.detail === "shop" && showLogin("Phiên đăng nhập đã hết. Đăng nhập lại."));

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
      const s = await goi("dangNhap", { taiKhoan: user.value.trim(), matKhau: pass.value, vaiTro: "shop" });
      const found = shops.find((x) => x.id === s.maShop);
      if (!found) throw new Error("Shop của tài khoản này chưa có trên trang.");
      ghiPhien("shop", { token: s.token, ten: s.ten, maShop: s.maShop });
      pass.value = "";
      loginBox.classList.add("leaving");
      // Hẹn giờ thay vì chờ transitionend: giảm chuyển động thì sự kiện đó không bao giờ tới.
      setTimeout(() => enter(found, s.ten), reducedMotion.matches ? 0 : 250);
    } catch (err) {
      button.disabled = false;
      button.textContent = "Đăng nhập";
      wrong(user, err.message);
    }
  });

  $("#peek").addEventListener("click", () => {
    const pass = loginForm.elements.pass, show = pass.type === "password";
    pass.type = show ? "text" : "password";
    $("#peek").textContent = show ? "Ẩn" : "Hiện";
  });

  // Tải lại trang để không còn hoàn tác hay ảnh đang xử lý của shop vừa thoát.
  $("#logout").addEventListener("click", async (e) => {
    e.currentTarget.disabled = true;
    say("Đang đăng xuất…");
    await flush();
    const s = docPhien("shop");
    try {
      if (s) await goi("dangXuat", { token: s.token });
    } catch { /* máy chủ chưa nhận thì phiên tự hết hạn */ }
    ghiPhien("shop", null);
    history.replaceState(null, "", location.pathname);
    location.reload();
  });
  $("#change-password").addEventListener("click", () => moDoiMatKhau("shop", () => say("Đã đổi mật khẩu.", "ok")));

  /* --- Sự kiện món đồ --- */

  // Kiểm tra rồi lưu giá, số lượng hoặc size của một món.
  function commit(id, field, value, invalid, delay) {
    const name = field.name;
    if (invalid) {
      field.setAttribute("aria-invalid", "true");
      const text = name === "size" ? "Size dài quá 60 ký tự nên chưa lưu. Viết ngắn lại, ví dụ S, M, L."
        : name === "price" ? "Giá không hợp lệ nên chưa lưu. Gõ số, ví dụ 250000 hoặc 250.000."
        : "Số lượng không hợp lệ nên chưa lưu. Nhập số nguyên từ 0 đến 9999.";
      fail(id, name, text);
      return say(text, "loi");
    }
    field.removeAttribute("aria-invalid");
    fail(id, name, "");
    field.value = field.defaultValue = name === "price" ? priceValue({ price: value }) : name === "qty" ? qtyValue({ qty: value }) : value ?? "";
    change(id, name, { [{ price: "gia", qty: "soLuong", size: "size" }[name]]: value }, delay);
  }

  function toggle(li) {
    const button = li.querySelector(".row-open");
    const open = button.getAttribute("aria-expanded") !== "true";
    button.setAttribute("aria-expanded", open);
    li.querySelector(".panel").hidden = !open;
    li.classList.toggle("open", open);
  }

  list.addEventListener("click", (e) => {
    const li = e.target.closest(".admin-item");
    if (!li) return;
    const button = e.target.closest("button[data-act]");
    // Bấm vào chỗ trống của dòng cũng mở món.
    if (!button) return void (e.target.closest(".row") && !e.target.closest(".stepper") && toggle(li));
    const id = li.dataset.id;
    const act = button.dataset.act;
    const n = Number(button.dataset.n);
    if (act === "open") return toggle(li);
    if (act === "step") {
      if (button.getAttribute("aria-disabled") === "true") return;
      return commit(id, li.querySelector('[name="qty"]'), (current(id).qty ?? 0) + Number(button.dataset.by), false, 600);
    }
    const src = shown.get(id)[n]?.src;
    const at = (photos) => photos.findIndex((p) => p.src === src);
    const gone = "Ảnh này không còn nữa.";

    if (act === "add" || act === "replace") {
      picking = { id, old: act === "replace" ? src : undefined };
      fileInput.multiple = act === "add";
      fileInput.click();
    } else if (act === "main") {
      savePhotos(id, (photos) => {
        if (at(photos) < 0) return gone;
        const [p] = photos.splice(at(photos), 1);
        photos.unshift({ ...p, hidden: false });
      });
    } else if (act === "hide") {
      const hidden = !shown.get(id)[n].hidden;
      savePhotos(id, (photos) => {
        if (at(photos) < 0) return gone;
        photos[at(photos)].hidden = hidden;
      });
    } else if (act === "delete") {
      removePhoto(id, n, src);
    } else if (act === "revert") {
      const original = byId.get(id);
      change(id, "photo", { gia: original.price, soLuong: original.qty, size: sizeValue(original) || null, anh: photosOf(original) }).then((ok) => {
        if (!ok) return;
        updateCard(id, true);
        say(`Đã khôi phục ${original.name}.`, "ok");
        card(id)?.querySelector('[data-act="add"]').focus();
      });
    }
  });

  undoButton.addEventListener("click", () => undo?.());

  list.addEventListener("change", (e) => {
    const field = e.target;
    const name = field.name;
    if (name !== "price" && name !== "qty" && name !== "size") return;
    const id = field.closest(".admin-item").dataset.id;
    const text = field.value.trim();
    if (name === "size") { // chuẩn hóa dấu phẩy và khoảng trắng như cột Size trong Excel
      const size = sizeValue(withEdit(byId.get(id), { size: text }));
      return commit(id, field, size || null, size.length > 60);
    }
    const value = text ? (name === "price" ? parsePrice : parseQty)(text) : null;
    commit(id, field, value, text !== "" && value === null);
  });

  list.addEventListener("submit", (e) => {
    e.preventDefault();
    addLink(e.target.closest(".admin-item").dataset.id, e.target.elements.url);
  });

  fileInput.addEventListener("change", () => {
    const files = [...fileInput.files];
    fileInput.value = "";
    if (files.length && picking) addFiles(picking.id, files, picking.old);
  });

  // Kéo thả ảnh vào khung ảnh. Thả trượt ra ngoài thì không để trình duyệt mở file, mất trang.
  const hasFiles = (e) => e.dataTransfer?.types.includes("Files");
  const clearOver = () => list.querySelector(".over")?.classList.remove("over");
  addEventListener("dragover", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    const grid = e.target.closest?.(".photos");
    e.dataTransfer.dropEffect = grid ? "copy" : "none";
    if (!grid?.classList.contains("over")) clearOver();
    grid?.classList.add("over");
  });
  addEventListener("dragleave", (e) => {
    if (!e.relatedTarget) clearOver();
  });
  addEventListener("drop", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    clearOver();
    const grid = e.target.closest?.(".photos");
    if (grid) addFiles(grid.closest(".admin-item").dataset.id, [...e.dataTransfer.files]);
  });

  find.addEventListener("input", filterCards);

  // Ô số liệu ở Tổng quan mở danh sách đã lọc; chip lọc ngay tại chỗ.
  tool.addEventListener("click", (e) => {
    const button = e.target.closest("button[data-filter]");
    if (!button) return;
    const jump = !button.closest("#filters");
    if (jump) find.value = "";
    filter = button.dataset.filter;
    updateSummary();
    filterCards();
    if (jump) location.hash = "mon-do";
  });

  $("#reset").addEventListener("click", () => {
    confirmBox.returnValue = "";
    confirmBox.showModal();
  });
  confirmBox.addEventListener("close", async () => {
    if (confirmBox.returnValue !== "reset") return;
    const button = $("#reset");
    button.disabled = true;
    button.textContent = "Đang khôi phục...";
    await flush();
    try {
      await goiPhien("shop", "khoiPhuc");
      saved = {};
      pending = {};
      for (const id of byId.keys()) updateCard(id, true);
      updateSummary();
      filterCards();
      say("Đã khôi phục dữ liệu gốc.", "ok");
    } catch (err) {
      say(err.message, "loi");
    }
    button.disabled = false;
    button.textContent = "Khôi phục dữ liệu gốc";
  });

  /* --- Khởi động --- */

  async function restore() {
    const s = docPhien("shop");
    if (!s) return showLogin();
    $("#load").hidden = false;
    $("#load").innerHTML = '<p role="status">Đang kiểm tra đăng nhập...</p>';
    let me;
    try {
      me = await goiPhien("shop", "toi"); // máy chủ quyết định là shop nào
    } catch (err) {
      if (err.code === "CHUA_DANG_NHAP") {
        $("#load").hidden = true;
        return showLogin("Phiên đăng nhập đã hết. Đăng nhập lại.");
      }
      $("#load").innerHTML = `<div class="empty"><p role="alert">${esc(err.message)}</p><button type="button" class="btn primary" id="again">Thử lại</button></div>`;
      $("#again").addEventListener("click", restore);
      return;
    }
    $("#load").hidden = true;
    const found = shops.find((x) => x.id === me.maShop);
    if (found) enter(found, me.ten);
    else showLogin("Shop của tài khoản này chưa có trên trang.");
  }

  async function start() {
    const data = await loadPage((title, body) => ($("#load").innerHTML = pageMessage(title, body)));
    if (!data) return;
    shops = data.shops;
    items = data.items; // giữ bản gốc trong file để so và khôi phục
    $("#notice").hidden = !data.fallback;
    $("#load").hidden = true;
    $("#views").innerHTML = VIEWS.map((v) =>
      `<a href="#${v.id}"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${v.icon}"/></svg>${v.label}${v.id === "don-thue" ? '<span class="bubble" hidden></span>' : ""}</a>`).join("");
    $("#order-tabs").innerHTML = TABS.map((t) => `<button type="button" class="chip" data-tab="${t.id}"></button>`).join("");

    addEventListener("hashchange", showView);
    // Trang cũ được giữ lại (nút Back) nhưng phiên đã đổi thì nạp lại.
    addEventListener("pageshow", (e) => {
      if (e.persisted && shop && docPhien("shop")?.maShop !== shop.id) location.reload();
    });

    restore();
  }

  start();
}
