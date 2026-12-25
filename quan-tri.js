// Trang quản trị. Dùng chung hàm với api.js, app.js (nạp trước); đơn thuê và món đồ lưu trên máy chủ.
// Bọc trong khối để tên biến không đụng với app.js.
{
  const DUPLICATE = "Ảnh này đã có trong món.";
  const MAX_PHOTOS = 6, MAX_BYTES = 15 * 1024 * 1024, MAX_SIDE = 900;
  const MAX_DATA = 140000; // máy chủ nhận data URL tối đa 140000 ký tự

  const list = $("#list"), find = $("#find"), fileInput = $("#file"), editor = $("#editor");
  const itemsView = $("#view-mon-do"), split = $("#items-split"), account = $("#account-more"), nav = $("#admin-nav");
  const narrow = matchMedia("(max-width: 899px)"); // điện thoại: danh sách và khung sửa là hai màn
  let selected = null, picked, shownView = ""; // món đang sửa, ảnh đang chọn
  const drafts = new Map(); // id món → bảng size đang gõ dở, chưa được lưu
  const errors = new Map(), marks = new Map(); // id món → lỗi từng phần / trạng thái lưu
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

  const VIEWS = [{ id: "tong-quan", label: "Tổng quan" }, { id: "don-thue", label: "Đơn thuê" }, { id: "mon-do", label: "Món đồ" }];
  // Có dòng size nào chưa ghi số đo nào, hoặc món chưa chia size.
  const noMeasure = (i) => !i.soDo || i.soDo.some((r) => !r.bust && !r.waist && !r.hip);
  // chip: false = chỉ hiện chip khi đang lọc theo nó (mở từ Tổng quan).
  const FILTERS = [
    { id: "all", label: "Tất cả", chip: true, test: () => true },
    { id: "in", label: "Còn hàng", test: (i) => i.stock === "in" },
    { id: "out", label: "Hết hàng", chip: true, test: (i) => i.stock === "out" },
    { id: "nosize", label: "Thiếu số đo", chip: true, test: noMeasure },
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
  const sizesOut = (id) => (orders || []).filter((d) => d.maDo === id && d.trangThai === "dang-thue").map((d) => d.size);
  const current = (id) => withEdit(byId.get(id), editNow(id), outOf(id), sizesOut(id));
  const photosNow = (id) => photosOf(byId.get(id), editNow(id)).map((p) => ({ ...p }));
  const qtyValue = (i) => String(i.qty ?? "");
  const priceValue = (i) => (i.price === null ? "" : i.price.toLocaleString("vi-VN"));
  const sizeValue = (i) => i.sizes.join(", ");
  const row = (id) => [...list.children].find((li) => li.dataset.id === id);
  const card = (id) => (editor.dataset.id === id ? editor : null); // khung sửa, nếu đang mở đúng món đó

  function say(text, loai, undoAction) {
    clearTimeout(statusTimer);
    notice(statusLine, text, loai);
    undo = undoAction;
    undoButton.hidden = !undoAction;
    if (text && !undoAction) statusTimer = setTimeout(() => notice(statusLine, ""), 4000);
  }

  function fail(id, part, text) {
    errors.set(id, { ...errors.get(id), [part]: text });
    const box = card(id)?.querySelector(`[data-error="${part}"]`);
    if (box) box.textContent = text;
  }

  function mark(id, text) {
    marks.set(id, text === "Đã lưu" ? `Đã lưu lúc ${new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}` : text);
    paintMark(id);
  }

  function paintMark(id) {
    const box = card(id)?.querySelector("[data-saving]");
    if (!box) return;
    const text = marks.get(id) || "";
    box.textContent = text;
    box.dataset.loai = text.startsWith("Đã lưu") ? "ok" : text === "Chưa lưu" ? "loi" : "";
  }

  /* --- Lưu --- */

  // Việc của một món chạy lần lượt. Trả true khi việc xong; lỗi thì báo cạnh ô và trả false.
  function enqueue(id, part, job) {
    const of = shop;
    const next = (queues.get(id) || Promise.resolve()).then(async () => {
      if (shop !== of) return false;
      mark(id, "Đang lưu…");
      // Ô nhập tự xóa lỗi của nó khi kiểm tra lại; xóa ở đây sẽ mất lỗi của ô vừa gõ sai trong lúc chờ lưu.
      if (part === "photo") fail(id, part, "");
      try {
        await job();
        const { size, price, qty, coc } = errors.get(id) || {};
        mark(id, size || price || qty || coc ? "Chưa lưu" : "Đã lưu");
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
    const typed = [...drafts.values()].some((d) => d.rows.some((r) => r.name || r.soBo || r.bust || r.waist || r.hip || r.cao || r.nang));
    if (typed || Object.values(pending).some((p) => Object.keys(p).length)) e.preventDefault();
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
    const failed = [];
    let count = 0;
    for (const file of files) {
      mark(id, "Đang tải ảnh lên…");
      say("Đang tải ảnh lên…");
      let data;
      try {
        data = await shrink(file);
      } catch (err) {
        failed.push(`${file.name}: ${err.message}`);
        continue;
      }
      const ok = await enqueue(id, "photo", () => upload(id, data, (photos, src) => (old ? replacePhoto(photos, old, src) : addPhoto(photos, src))));
      if (!ok) {
        failed.push(`${file.name}: ${errors.get(id)?.photo}`);
        break;
      }
      count++;
    }
    mark(id, failed.length && !count ? "Chưa lưu" : "Đã lưu");
    fail(id, "photo", failed.join(" "));
    say(count ? `Đã lưu ${count} ảnh` : failed.join(" "), count ? "ok" : "loi");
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

  // Thanh ảnh: bấm một ảnh thì các việc với ảnh đó hiện ngay bên dưới.
  function tile(item, p, n, isMain, isPicked) {
    const label = `ảnh ${n + 1} của ${item.name}`;
    const button = (act, text) =>
      `<button type="button" class="act" data-act="${act}" data-n="${n}" aria-label="${esc(`${text}: ${label}`)}">${text}</button>`;
    return `<li class="tile${p.hidden ? " off" : ""}${isPicked ? " picked" : ""}">
      <button type="button" class="shot" data-act="pick" data-n="${n}" aria-pressed="${isPicked}" aria-label="${esc(`Chọn ${label}`)}">
        <img ${srcAttr(p.src)} draggable="false" alt="" width="600" height="800" loading="lazy">
        <span class="tile-state">${p.hidden ? "Đang ẩn" : isMain ? "Ảnh chính" : "Sửa ảnh"}</span></button>
      <div class="acts">${isMain ? "" : button("main", "Đặt làm ảnh chính")}
      ${button("hide", p.hidden ? "Hiện" : "Ẩn")}
      ${button("replace", "Thay ảnh")}
      ${button("delete", "Xóa")}</div></li>`;
  }

  function paintPhotos(id) {
    const item = current(id), photos = photosNow(id), grid = editor.querySelector(".photos");
    const main = photos.findIndex((p) => !p.hidden);
    if (!photos.some((p) => p.src === picked)) picked = photos[Math.max(main, 0)]?.src;
    const signature = JSON.stringify([photos, picked]);
    if (grid.dataset.signature === signature) return;
    // Vẽ lại lưới ảnh thì trả tiêu điểm về đúng nút của đúng ảnh.
    const focused = grid.contains(document.activeElement) ? document.activeElement : null;
    const src = focused && shown.get(id)?.[focused.dataset.n]?.src;
    grid.innerHTML = photos.map((p, n) => tile(item, p, n, n === main, p.src === picked)).join("")
      + `<li class="tile"><button type="button" class="add" data-act="add" aria-label="${esc(`Thêm ảnh cho ${item.name}`)}">Thêm ảnh hoặc kéo vào đây</button></li>`;
    grid.dataset.signature = signature;
    shown.set(id, photos);
    if (focused) {
      const n = photos.findIndex((p) => p.src === src);
      (grid.querySelector(`[data-n="${n}"][data-act="${focused.dataset.act}"]`)
        || grid.querySelector(`[data-n="${n}"]`) || grid.querySelector('[data-act="add"]')).focus();
    }
  }

  // Dòng size đang hiện: phần đang gõ dở (chưa lưu được) đứng trước phần đã lưu.
  // Cao, nặng đều trống thì dòng chỉ có 5 ô, giống máy chủ.
  const gonDong = (r) => r[5] || r[6] ? r : r.slice(0, 5);
  const savedRows = (item) => item.soDo ? item.soDo.map((r) => gonDong([r.size, r.qty, r.bust, r.waist, r.hip, r.cao, r.nang])) : item.sizes.map((n) => [n, null, "", "", ""]);
  const rowsOf = (id) => drafts.get(id)?.rows
    || savedRows(current(id)).map(([name, qty, bust, waist, hip, cao = "", nang = ""]) => ({ old: true, name, soBo: String(qty ?? ""), bust, waist, hip, cao, nang }));
  const FIELDS = [["soBo", "Số bộ", "numeric"], ["bust", "Ngực", "text", "cm"], ["waist", "Eo", "text", "cm"], ["hip", "Mông", "text", "cm"], ["cao", "Cao", "text", "cm"], ["nang", "Nặng", "text", "kg"]];
  const sizeRow = (r) => `<tr${r.old ? ' data-old="1"' : ""}>
    <td class="c-name"><input name="size" maxlength="30" autocomplete="off" aria-label="Tên size" value="${esc(r.name)}"></td>
    ${FIELDS.map(([key, label, mode, unit]) => `<td class="c-${key}"><label><span>${label}</span><input name="${key}" inputmode="${mode}" autocomplete="off" aria-label="${unit ? `${label} (${unit})` : label}" value="${esc(r[key])}"></label></td>`).join("")}
    <td class="c-now"></td>
    <td class="c-del"><button type="button" class="link" data-act="drop">Xóa</button></td></tr>`;

  const readRows = () => [...editor.querySelector("tbody").rows].map((tr) => ({
    old: Boolean(tr.dataset.old),
    ...Object.fromEntries(["name", "soBo", "bust", "waist", "hip", "cao", "nang"].map((k) => [k, tr.querySelector(`[name="${k === "name" ? "size" : k}"]`).value])),
  }));

  // Mọi size đều ghi số bộ thì tổng tự cộng; không thì shop nhập "Tổng số bộ".
  function paintTotal(id) {
    const item = current(id), rows = readRows();
    const counts = rows.map((r) => (r.soBo.trim() ? parseQty(r.soBo.trim()) : null));
    const auto = rows.length > 0 && counts.every((n) => n !== null);
    const sum = auto ? counts.reduce((a, b) => a + b, 0) : 0;
    const label = editor.querySelector("[data-total-input]"), input = label.querySelector("input");
    // Vừa rời chế độ tự cộng: ô nhập giữ con số đang hiện.
    if (!auto && label.hidden && input.dataset.sum !== undefined) input.value = input.dataset.sum;
    label.hidden = auto;
    input.dataset.sum = auto ? sum : "";
    const out = item.out;
    editor.querySelector("[data-total]").textContent = auto
      ? `Tổng ${sum} bộ, trong kho ${Math.max(sum - out, 0)}`
      : out ? `Đang cho thuê ${out}` : "";
    const rented = sizesOut(id);
    for (const tr of editor.querySelector("tbody").rows) {
      const name = tr.querySelector('[name="size"]').value.trim();
      const qty = item.soDo?.find((r) => r.size === name)?.qty;
      const gone = rented.filter((s) => s === name).length;
      tr.querySelector(".c-now").textContent = qty == null ? (gone ? `Đang thuê ${gone}` : "")
        : !qty ? "Hết" : qty - gone <= 0 ? `Đang thuê ${gone}` : gone ? `Còn ${qty - gone}, thuê ${gone}` : `Còn ${qty}`;
    }
    editor.querySelector(".size-rows").hidden = !rows.length;
  }

  // Vẽ lại cả khung sửa của một món; chỉ gọi khi đổi món hoặc khôi phục.
  function renderEditor() {
    const id = selected;
    editor.dataset.id = id || "";
    editor.hidden = !id;
    if (!id) return void (editor.innerHTML = "");
    const item = current(id);
    editor.innerHTML = `<a class="ed-back" href="#mon-do">Quay lại danh sách</a>
      <div class="ed-head"><h2 tabindex="-1">${esc(item.name)}</h2><span class="saving" data-saving role="status"></span></div>
      <p class="ed-sub"><span>${esc(spoken(item.type))}</span><a href="${esc("index.html#/do/" + encodeURIComponent(id))}">Xem trên trang</a>
        <button type="button" class="link" data-act="revert" hidden>Hoàn tác món này</button></p>
      <section class="sec"><h3>Ảnh</h3><div>
        <ul class="photos" aria-label="${esc(`Ảnh của ${item.name}`)}"></ul>
        <form class="link-form" novalidate>
          <label>Dán link ảnh<input type="url" name="url" placeholder="https://..." autocomplete="off"></label>
          <button class="btn">Thêm từ link</button>
        </form>
        <p class="error" data-error="photo" role="alert"></p>
      </div></section>
      <section class="sec"><h3>Giá thuê</h3><div>
        <div class="gia"><input name="price" inputmode="numeric" placeholder="Chưa có giá" autocomplete="off" aria-label="Giá thuê"><span>đồng${item.unit ? "/" + esc(donViGon(item.unit)) : ""}</span></div>
        <p class="error" data-error="price" role="alert"></p>
      </div></section>
      <section class="sec"><h3>Tiền cọc</h3><div>
        <div class="gia"><input name="coc" inputmode="numeric" placeholder="Chưa ghi" autocomplete="off" aria-label="Tiền cọc"><span>đồng, trả lại khi khách trả đồ</span></div>
        <p class="error" data-error="coc" role="alert"></p>
      </div></section>
      <section class="sec"><h3>Size và số đo</h3><div>
        <table class="size-rows"><thead><tr><th>Size</th><th>Số bộ</th><th>Ngực (cm)</th><th>Eo (cm)</th><th>Mông (cm)</th><th>Cao (cm)</th><th>Nặng (kg)</th><th>Hiện tại</th><th><span class="sr">Xóa</span></th></tr></thead><tbody></tbody></table>
        <div class="tong"><button type="button" class="btn" data-act="row">Thêm size</button>
          <label data-total-input>Tổng số bộ<input name="qty" inputmode="numeric" placeholder="Chưa nhập" autocomplete="off"></label><span data-total></span></div>
        <p class="error" data-error="size" role="alert"></p>
        <p class="error" data-error="qty" role="alert"></p>
        <p class="muted">Số bộ tính cả bộ đang cho thuê. Ghi đủ số bộ cho mọi size thì mỗi size có kho riêng. Số đo (cm) và cân nặng (kg) ghi một số hoặc một khoảng, ví dụ 84-88.</p>
      </div></section>`;
    editor.querySelector("tbody").innerHTML = rowsOf(id).map(sizeRow).join("");
    for (const [part, text] of Object.entries(errors.get(id) || {})) fail(id, part, text);
    paintMark(id);
    updateCard(id, true);
  }

  // force: ghi đè cả ô đang gõ (khi vẽ mới, khôi phục).
  function updateCard(id, force) {
    updateRow(id);
    if (editor.dataset.id !== id) return;
    const item = current(id);
    paintPhotos(id);
    editor.querySelector('[data-act="revert"]').hidden = !item.edited;
    paintTotal(id);
    for (const [name, value] of [["price", priceValue(item)], ["coc", priceValue({ price: item.deposit })], ["qty", qtyValue(item)]]) {
      const field = editor.querySelector(`[name="${name}"]`);
      // Đang gõ hoặc còn chữ không hợp lệ thì không ghi đè.
      const busy = field.value !== field.defaultValue && (field === document.activeElement || field.hasAttribute("aria-invalid"));
      if (!force && busy) continue;
      field.value = field.defaultValue = value;
      field.removeAttribute("aria-invalid");
    }
  }

  // Lưu cả bảng size khi mọi dòng đã đặt tên đều hợp lệ. Dòng mới chưa có tên thì để lại, chưa lưu;
  // dòng đã lưu mà hỏng thì giữ cả bảng, vì máy chủ thay toàn bộ danh sách size.
  function commitSizes() {
    const id = selected;
    paintTotal(id);
    const rows = [], names = new Set();
    let problem = "", unnamed = "";
    for (const tr of editor.querySelector("tbody").rows) {
      const field = (name) => tr.querySelector(`[name="${name}"]`);
      for (const input of tr.querySelectorAll("input")) input.removeAttribute("aria-invalid");
      const wrong = (name, text) => {
        field(name).setAttribute("aria-invalid", "true");
        problem ||= text;
      };
      const name = field("size").value.normalize("NFC").trim();
      const text = field("soBo").value.trim(), qty = text ? parseQty(text) : null;
      const measures = ["bust", "waist", "hip", "cao", "nang"].map((k) => measure(field(k).value, k === "nang"));
      if (!name) {
        if (tr.dataset.old) wrong("size", "Size đã lưu không được để trống tên nên chưa lưu. Nhập lại tên, hoặc bấm Xóa.");
        else if (text || measures.some((m) => m !== "")) unnamed = "Dòng chưa có tên size nên chưa được lưu. Nhập tên size.";
        continue;
      }
      if (name.includes(",")) wrong("size", "Tên size không được có dấu phẩy.");
      if (names.has(name)) wrong("size", `Hai dòng trùng tên size ${name} nên chưa lưu.`);
      names.add(name);
      if (text && qty === null) wrong("soBo", "Số bộ là số nguyên từ 0 đến 9999.");
      ["bust", "waist", "hip", "cao"].forEach((k, n) => measures[n] === null && wrong(k, "Số đo tính bằng cm, từ 30 đến 200, ví dụ 84 hoặc 84-88."));
      if (measures[4] === null) wrong("nang", "Cân nặng tính bằng kg, từ 3 đến 200, ví dụ 45 hoặc 45-50.");
      rows.push(gonDong([name, qty, ...measures]));
    }
    if (rows.length > 20 || rows.reduce((t, r) => t + (r[1] || 0), 0) > 9999) problem ||= "Chưa lưu: tối đa 20 size, tổng không quá 9999 bộ.";
    const totalText = editor.querySelector('[name="qty"]').value.trim(), total = totalText ? parseQty(totalText) : null;
    const auto = rows.length > 0 && rows.every((r) => r[1] !== null);
    if (!auto && totalText && total === null) problem ||= "Tổng số bộ là số nguyên từ 0 đến 9999.";

    const draft = { rows: readRows() };
    drafts.set(id, draft);
    fail(id, "size", problem || unnamed);
    if (problem) {
      mark(id, "Chưa lưu");
      return say(problem, "loi");
    }
    for (const tr of editor.querySelector("tbody").rows) if (tr.querySelector('[name="size"]').value.trim()) tr.dataset.old = "1";
    draft.rows = readRows(); // giữ đúng cờ "đã lưu" nếu khung sửa được vẽ lại từ bản nháp
    const clean = () => !unnamed && drafts.get(id) === draft && drafts.delete(id);
    const item = current(id);
    const fields = { size: rows.length ? rows : null, ...(auto ? {} : { soLuong: total }) };
    if (JSON.stringify(rows) === JSON.stringify(savedRows(item)) && (auto || total === item.qty)) {
      if (marks.get(id) === "Chưa lưu") mark(id, "Đã lưu"); // sửa về đúng bản đã lưu
      return void clean();
    }
    change(id, "size", fields).then((ok) => ok && clean());
  }

  // Số liệu ở Tổng quan và trên các chip lọc.
  function updateSummary() {
    if (!shop) return;
    const all = [...byId.keys()].map(current);
    const count = (id) => all.filter(testOf(id)).length;
    $("#stats").innerHTML = [["all", "Món đồ"], ["in", "Còn hàng"], ["out", "Hết hàng"]].map(([id, label]) =>
      `<li><button type="button" data-filter="${id}"><b>${count(id)}</b>${label}</button></li>`).join("");
    $("#todo").innerHTML = [["noqty", "Món chưa nhập số lượng"], ["noprice", "Món chưa có giá"], ["nophoto", "Món chưa có ảnh"], ["nosize", "Món thiếu số đo"]].map(([id, label]) => {
      const n = count(id);
      return `<li><button type="button" data-filter="${id}" class="${n ? "" : "done"}"><b>${n}</b><span>${label}</span><i>${n ? "Xem" : "Đã đủ"}</i></button></li>`;
    }).join("");
    // Sửa chữ tại chỗ: vẽ lại đúng lúc đang mở danh sách chọn thì danh sách bị đóng.
    const box = $("#filters"), shown = FILTERS.filter((x) => x.chip || x.id === filter);
    if ([...box.options].map((o) => o.value).join() !== shown.map((x) => x.id).join()) box.replaceChildren(...shown.map((x) => new Option("", x.id)));
    shown.forEach((x, n) => (box.options[n].text = `${x.label} (${count(x.id)})`));
    box.value = filter;
  }

  const viewNow = () => VIEWS.find((v) => v.id === location.hash.slice(1).split("/")[0]) || VIEWS[0];
  // Món ghi trên địa chỉ (#mon-do/<id>).
  function idNow() {
    try {
      return decodeURIComponent(location.hash.split("/")[1] || "");
    } catch {
      return "";
    }
  }

  // Dòng trong danh sách món.
  function updateRow(id) {
    const li = row(id);
    if (!li) return;
    const item = current(id), total = item.qty ?? 1;
    datAnh(li.querySelector("img"), item.img);
    const state = item.stock === "out" ? stockText(item).toLocaleLowerCase("vi") : noMeasure(item) ? "thiếu số đo"
      : item.qty == null ? "chưa nhập số lượng" : `còn ${total - item.out} trên ${total} bộ`;
    const price = item.price === null ? "Chưa có giá" : money(item.price) + (item.unit ? `/${donViGon(item.unit)}` : "");
    const line = li.querySelector("small");
    line.textContent = `${price}, ${state}${item.edited ? ", đã sửa" : ""}`;
    line.classList.toggle("out", item.stock === "out");
  }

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

  function select(id) {
    if ((id || "") !== editor.dataset.id) {
      // Ô đang gõ dở được ghi nhận (sự kiện change) trước khi đổi món.
      if (editor.contains(document.activeElement)) document.activeElement.blur();
      selected = id;
      picked = undefined;
      renderEditor();
      editor.scrollTop = 0;
    }
    for (const li of list.children) {
      if (li.dataset.id === id) li.firstElementChild.setAttribute("aria-current", "true");
      else li.firstElementChild.removeAttribute("aria-current");
    }
  }

  // Máy tính luôn mở sẵn một món; điện thoại chỉ mở khi địa chỉ ghi món đó.
  function paintSelection() {
    const wanted = byId.has(idNow()) ? idNow() : "";
    itemsView.classList.toggle("editing", Boolean(wanted));
    if (!ready) return;
    const first = [...list.children].find((li) => !li.hidden)?.dataset.id;
    select(wanted || selected || (narrow.matches ? null : first) || null);
  }

  function closeMenu() {
    nav.classList.remove("open");
    $("#menu-toggle").setAttribute("aria-expanded", "false");
    account.open = false;
  }

  function showView() {
    if (!shop) return;
    const view = viewNow(), changed = view.id !== shownView, wasEditing = itemsView.classList.contains("editing");
    shownView = view.id;
    closeMenu();
    for (const v of VIEWS) $(`#view-${v.id}`).hidden = v !== view;
    if (view.id === "don-thue") $("#new-order").innerHTML = ""; // danh sách đơn đã hiện ngay đây
    for (const link of $("#views").children) {
      if (link.hash === `#${view.id}`) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    if (changed) filterCards();
    paintSelection();
    const editing = view.id === "mon-do" && itemsView.classList.contains("editing");
    if (editing && narrow.matches) {
      scrollTo(0, 0);
      editor.querySelector("h2")?.focus({ preventScroll: true });
    } else if (!changed && wasEditing && narrow.matches) row(selected)?.firstElementChild.focus();
    else if (changed) {
      scrollTo(0, 0);
      $(`#view-${view.id} h1`).focus();
    }
  }

  const listRow = (i) => `<li data-id="${esc(i.id)}"><button type="button" class="it">
    <img ${srcAttr(i.img)} alt="" width="48" height="62" loading="lazy"><span><b>${esc(i.name)}</b><small></small></span></button></li>`;

  // Tải phần shop đã sửa. Chưa tải được thì chưa cho sửa món.
  async function loadEdits() {
    const of = shop;
    ready = false;
    walkinReady();
    $("#overview").hidden = split.hidden = $("#reset").disabled = true;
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
    walkinReady();
    $("#items-load").innerHTML = "";
    list.innerHTML = [...byId.keys()].map((id) => listRow(current(id))).join("");
    for (const id of byId.keys()) updateRow(id);
    $("#overview").hidden = $("#reset").disabled = false;
    split.hidden = !byId.size;
    updateSummary();
    filterCards();
    paintSelection();
    $("#stats").classList.add("enter");
    $("#todo").classList.add("enter");
  }

  /* --- Đơn thuê --- */

  const TABS = [
    { id: "cho", label: "Chờ xác nhận", test: (d) => d.trangThai === "cho" && !lapsed(d), empty: "Không có đơn nào đang chờ." },
    { id: "xac-nhan", label: "Đã xác nhận", test: (d) => d.trangThai === "xac-nhan", empty: "Chưa có đơn nào chờ khách đến lấy đồ." },
    { id: "dang-thue", label: "Đang thuê", test: (d) => d.trangThai === "dang-thue", empty: "Không có món nào đang cho thuê." },
    { id: "xong", label: "Đã xong", test: (d) => ["da-tra", "tu-choi", "huy"].includes(d.trangThai) || lapsed(d), empty: "Chưa có đơn nào đã xong." },
  ];
  const lapsed = (d) => d.taiShop && d.trangThai === "cho" && !holding(d); // khách tại shop giữ quá 30 phút
  const SHOP_STATUS = { cho: "Chờ xác nhận", "xac-nhan": "Đã xác nhận", "dang-thue": "Đang thuê", "tu-choi": "Đã từ chối", huy: "Khách đã hủy", "da-tra": "Đã trả đồ" };
  const BUSY_TEXT = { "xac-nhan": "Đang xác nhận...", "tu-choi": "Đang từ chối...", "dang-thue": "Đang lưu...", "da-tra": "Đang lưu..." };
  let rentedKey = ""; // món đang cho thuê đã vẽ lên thẻ món
  let orders = null, orderTab = "cho", orderProblem = "", newTimer;
  const working = new Map(), orderErrors = new Map(); // mã đơn → việc đang gửi / lỗi

  const poll = goiLap(12000, () => goiPhien("shop", "donShop"), (next) => {
    const known = orders && new Set(orders.map((d) => d.maDon));
    const fresh = known ? next.filter((d) => d.trangThai === "cho" && !d.taiShop && !known.has(d.maDon)) : [];
    // Máy chủ đã nhận dù lời trả bị rớt: trạng thái đổi thì bỏ lỗi cũ của đơn đó.
    for (const d of orders || []) if (next.find((n) => n.maDon === d.maDon)?.trangThai !== d.trangThai) orderErrors.delete(d.maDon);
    orders = next;
    orderProblem = "";
    $("#orders-time").textContent = `Cập nhật lúc ${new Date().toLocaleTimeString("vi-VN")}`;
    paintOrders();
    if (!fresh.length) return;
    clearTimeout(newTimer);
    // Đang mở trang đơn thuê thì chỉ đọc lên cho trình đọc màn hình, không che danh sách.
    const onOrders = viewNow().id === "don-thue";
    $("#new-order").classList.toggle("sr", onOrders);
    $("#new-order").innerHTML = `<span>Có đơn mới: ${esc(fresh[0].tenKhach)}, ${esc(fresh[0].tenDo)}${fresh.length > 1 ? ` và ${fresh.length - 1} đơn khác` : ""}</span>` + (onOrders ? "" : ` <a href="#don-thue">Xem đơn</a>`);
    newTimer = setTimeout(() => ($("#new-order").innerHTML = ""), 10000);
  }, (err) => {
    if (err.code === "CHUA_DANG_NHAP") return;
    orderProblem = err.message;
    paintOrders();
  });

  const overdue = (d) => d.trangThai === "dang-thue" && d.ngayTra < todayVN();

  // Hai đơn của hai size có kho riêng thì không đụng nhau.
  const otherSize = (d, o) => {
    const names = byId.has(d.maDo) && current(d.maDo).kho?.map((k) => k.size);
    return Boolean(names) && names.includes(d.size) && names.includes(o.size) && d.size !== o.size;
  };

  // Đơn chiếm chỗ (đã xác nhận, đang thuê, đang giữ) làm món hết đồ vào một ngày trong khoảng, cùng luật freeOn; không có thì null.
  function blocker(maDo, size, from, to, except) {
    const item = byId.has(maDo) ? current(maDo) : { qty: null };
    const active = (orders || []).filter((o) => o.maDo === maDo && o.maDon !== except
      && (o.trangThai === "xac-nhan" || o.trangThai === "dang-thue" || holding(o)));
    const ranges = active.map((o) => [o.ngayNhan, overdue(o) ? todayVN() : o.ngayTra, o.size]);
    for (let day = from; day <= to; day = addDays(day, 1)) {
      if (freeOn(item, ranges, day, size) > 0) continue;
      const on = active.filter((o, i) => ranges[i][0] <= day && day <= ranges[i][1]);
      if (on.length) return on.find((o) => !otherSize({ maDo, size }, o)) || on[0];
    }
    return null;
  }
  const blockText = (o) => `đơn ${o.maDon} của ${o.tenKhach}, ${showDay(o.ngayNhan).slice(0, 5)} đến ${showDay(o.ngayTra).slice(0, 5)}, ${
    o.trangThai === "cho" ? `đang giữ tới ${showUntil(o.giuDen)}` : o.trangThai === "dang-thue" ? "đang thuê" : "đã xác nhận"}`;
  const clash = (d) => d.trangThai === "cho" && !lapsed(d) && blocker(d.maDo, d.size, d.ngayNhan, d.ngayTra, d.maDon);
  // Có cọc thì số thu lúc giao đồ gồm cả cọc; cọc trả lại khách nên không tính hoa hồng, không giảm giá.
  const collect = (tien, coc) => coc > 0 ? `Khi giao đồ thu khách ${money(tien + coc)}, gồm cọc ${money(coc)}.` : `Thu khách ${money(tien)}.`;
  const walkinMoney = (tien, coc) => `${collect(tien, coc)} Khách tại shop, không tính hoa hồng.`;
  const siteMoney = (tien, giam, hoaHong, d, coc) =>
    `${collect(tien - giam, coc)} Trả website ${money(hoaHong)} (hoa hồng ${d.tyLe.toLocaleString("vi-VN")}%${d.maGiam ? ", đã trừ mã giảm" : ""}).`;
  function depositState(d) {
    if (!(d.tienCoc > 0)) return "";
    if (d.trangThai === "dang-thue") return ` Đang giữ cọc ${money(d.tienCoc)}.`;
    if (d.trangThai !== "da-tra" || d.cocHoan == null) return "";
    return d.cocHoan >= d.tienCoc ? ` Đã hoàn cọc ${money(d.cocHoan)}.` : ` Hoàn cọc ${money(d.cocHoan)}, giữ lại ${money(d.tienCoc - d.cocHoan)}.`;
  }

  // Tính như máy chủ: website chịu phần giảm, không vượt hoa hồng của đơn.
  function moneyText(d, tien, coc) {
    if (d.taiShop) return walkinMoney(tien, coc);
    const gop = Math.round(tien * d.tyLe / 100);
    const giam = Math.min(Math.round(tien * d.phanTram / 100), gop);
    return siteMoney(tien, giam, gop - giam, d, coc);
  }

  function orderCard(d) {
    const paid = d.tienThue != null && ["xac-nhan", "dang-thue", "da-tra"].includes(d.trangThai)
      ? (d.taiShop ? walkinMoney(d.tienThue, d.trangThai === "xac-nhan" && d.tienCoc) : siteMoney(d.tienThue, d.tienGiam, d.hoaHong, d, d.trangThai === "xac-nhan" && d.tienCoc)) + depositState(d) : "";
    const item = byId.has(d.maDo) ? current(d.maDo) : null;
    const doing = working.get(d.maDon), other = clash(d);
    const tam = tienThueTam(d.gia, d.donVi, d.soNgay);
    const price = d.gia === null ? "Chưa có giá, shop báo khách"
      : `${money(d.gia)}${d.donVi ? "/" + donViGon(d.donVi) : ""}${tam === null ? "" : `, tạm tính ${money(tam)}`}`;
    const button = (act, text, primary) => `<button type="button" class="btn${primary ? " primary" : ""}" data-order="${act}"${doing ? " disabled" : ""}>${doing === act ? BUSY_TEXT[act] : text}</button>`;
    return `<li class="order" data-id="${esc(d.maDon)}"${doing ? ' aria-busy="true"' : ""}>
      <img ${srcAttr(item?.img)} alt="" width="90" height="120" loading="lazy">
      <div class="order-info">
        ${orderTab === "xong" ? `<p class="order-state">${esc(lapsed(d) ? "Hết giờ giữ" : SHOP_STATUS[d.trangThai] || d.trangThai)}</p>` : ""}
        <h2>${esc(d.tenDo)}</h2>
        ${d.size ? `<p class="order-size"><strong>Size ${esc(d.size)}</strong></p>` : ""}
        ${d.taiShop ? '<p class="muted">Khách tại shop</p>' : ""}
        ${d.taiShop && d.tenKhach === "Khách tại shop" && !d.dienThoai ? "" : `<p>${d.taiShop && d.tenKhach === "Khách tại shop" ? "" : `<strong>${esc(d.tenKhach)}</strong> `}${d.dienThoai ? `<a class="tel" href="tel:${esc(String(d.dienThoai).replace(/\D/g, ""))}">${esc(d.dienThoai)}</a>` : ""}</p>`}
        ${d.trangThai !== "cho" || lapsed(d) || !d.giuDen ? "" : `<p>${holding(d) ? `Giữ chỗ tới ${showUntil(d.giuDen)}.` : "Đã hết giờ giữ, khách khác có thể đặt trước."}</p>`}
        <p><strong>${showDay(d.ngayNhan)} đến ${showDay(d.ngayTra)}</strong> (${d.soNgay} ngày)</p>
        <p>${esc(price)}</p>
        ${d.maGiam ? `<p>Mã giảm giá ${esc(d.maGiam)} (giảm ${d.phanTram.toLocaleString("vi-VN")}%)</p>` : ""}
        ${paid ? `<p><strong>${esc(paid)}</strong></p>` : ""}
        ${d.ghiChu ? `<p class="reply"><strong>Khách nhắn:</strong> ${esc(d.ghiChu)}</p>` : ""}
        ${d.loiNhan ? `<p class="muted">Bạn đã nhắn: ${esc(d.loiNhan)}</p>` : ""}
        <p class="muted">Mã ${esc(d.maDon)}, nhận lúc ${esc(d.ngayTao.slice(11, 16))} ngày ${showDay(d.ngayTao.slice(0, 10))}</p>
        ${overdue(d) ? `<p class="clash">Quá hạn trả: hẹn trả ngày ${showDay(d.ngayTra)}.</p>` : ""}
        ${other ? `<p class="clash">Vướng ${esc(blockText(other))}.</p>` : ""}
        <p class="error" role="alert">${esc(orderErrors.get(d.maDon) || "")}</p>
      </div>
      <div class="actions">${lapsed(d) ? "" : d.trangThai === "cho" ? button("xac-nhan", d.taiShop ? "Cho thuê" : "Xác nhận", true) + button("tu-choi", d.taiShop ? "Bỏ giữ" : "Từ chối")
        : d.trangThai === "xac-nhan" ? button("dang-thue", "Đã cọc, giao đồ", true) + button("tu-choi", "Khách không đến")
        : d.trangThai === "dang-thue" ? button("da-tra", "Đã trả đồ", true) : ""}</div></li>`;
  }

  function paintOrders() {
    // Món đang cho thuê đổi thì vẽ lại thẻ món (ô đang gõ dở được giữ nguyên).
    const rentedNow = (orders || []).filter((d) => d.trangThai === "dang-thue").map((d) => `${d.maDo} ${d.size || ""}`).sort().join();
    if (ready && rentedNow !== rentedKey) {
      rentedKey = rentedNow;
      for (const id of byId.keys()) updateCard(id);
      updateSummary();
    }
    walkinReady();
    if (walkBox.open) paintWalk();
    const box = $("#orders-body"), waiting = (orders || []).filter(TABS[0].test).length;
    document.title = `${waiting ? `(${waiting}) ` : ""}${shopName} | Quản trị`;
    const badge = $('#views [href="#don-thue"] .count');
    badge.textContent = `(${waiting})`;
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

  async function setStatus(id, trangThai, loiNhan, tienThue, coc) {
    if (working.has(id)) return;
    working.set(id, trangThai);
    orderErrors.delete(id);
    poll.dirty();
    paintOrders();
    try {
      const don = await goiPhien("shop", "capNhatDon", { maDon: id, trangThai, ...(loiNhan ? { loiNhan } : {}), ...(tienThue ? { tienThue } : {}), ...coc });
      orders = orders.map((d) => (d.maDon === id ? don : d));
      const size = don.size ? ` size ${don.size}` : "";
      say(don.taiShop && trangThai === "tu-choi" ? `Đã bỏ giữ${size}.` : { "xac-nhan": `Đã xác nhận đơn${size}.`, "tu-choi": `Đã từ chối đơn${size}.`, "dang-thue": `Đã giao đồ${size}, tồn kho trừ 1.`, "da-tra": `Đã nhận lại đồ${size}, tồn kho cộng 1.` }[trangThai], "ok");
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
      const thu = d.tienThue != null && d.tienCoc != null ? ` Thu khách ${money(d.tienThue - d.tienGiam + d.tienCoc)}${d.tienCoc ? `, gồm cọc ${money(d.tienCoc)}` : ""}.` : "";
      if (await hoi("Giao đồ cho khách?", `${d.tenKhach} đã đặt cọc và nhận "${d.tenDo}"${d.size ? `, size ${d.size}` : ""}. Tồn kho trừ 1.${thu}`, "Đã cọc, giao đồ", "Chưa giao")) setStatus(id, "dang-thue");
      return;
    }
    if (button.dataset.order === "da-tra" && orders.find((o) => o.maDon === id).tienCoc > 0) return askReturn(id);
    if (button.dataset.order !== "tu-choi") return setStatus(id, button.dataset.order);
    const walkin = orders.find((o) => o.maDon === id);
    if (walkin.taiShop) { // khách tại shop không đọc được lời nhắn nên không hỏi lý do
      if (walkin.trangThai === "cho" || await hoi("Bỏ đơn này?", `${walkin.tenKhach} không đến lấy "${walkin.tenDo}".`, "Bỏ đơn", "Giữ đơn")) setStatus(id, "tu-choi");
      return;
    }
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
  const typedMoney = (field = moneyField, min = 1) => {
    const text = field.value.replace(/[\s.]|đ$/g, ""), n = Number(text);
    return /^\d+$/.test(text) && n >= min && n <= 1e9 ? n : null;
  };
  // Tiền cọc: để trống → null (chưa chốt), 0 = không cọc, gõ sai → undefined.
  const typedDeposit = (field) => field.value.trim() ? typedMoney(field, 0) ?? undefined : null;
  const depositField = acceptForm.elements.coc;
  function paintMoney() {
    const d = orders?.find((o) => o.maDon === acceptBox.dataset.id), tien = typedMoney();
    moneyField.removeAttribute("aria-invalid");
    depositField.removeAttribute("aria-invalid");
    const coc = typedDeposit(depositField);
    $("#accept-error").textContent = "";
    $("#accept-sum").textContent = !d || tien === null ? ""
      : d.tyLe === null ? `${collect(tien, coc)} Hoa hồng tính theo tỷ lệ hiện hành khi xác nhận.` // đơn cũ
      : moneyText(d, tien, coc);
  }
  function askMoney(id) {
    const d = orders.find((o) => o.maDon === id);
    const tam = tienThueTam(d.gia, d.donVi, d.soNgay);
    acceptBox.dataset.id = id;
    depositField.value = priceValue({ price: d.tienCoc ?? (byId.has(d.maDo) ? current(d.maDo).deposit : null) });
    moneyField.value = tam === null ? "" : tam.toLocaleString("vi-VN");
    paintMoney();
    acceptBox.showModal();
    moneyField.focus();
  }
  moneyField.addEventListener("input", paintMoney);
  depositField.addEventListener("input", paintMoney);
  $("[data-close]", acceptBox).addEventListener("click", () => acceptBox.close());
  acceptForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const tien = typedMoney();
    if (tien === null) {
      $("#accept-error").textContent = "Nhập tiền thuê từ 1 đến 1.000.000.000 đồng.";
      moneyField.setAttribute("aria-invalid", "true");
      return moneyField.focus();
    }
    const tienCoc = typedDeposit(depositField);
    if (tienCoc === undefined) {
      $("#accept-error").textContent = "Tiền cọc từ 0 đến 1.000.000.000 đồng, hoặc để trống.";
      depositField.setAttribute("aria-invalid", "true");
      return depositField.focus();
    }
    acceptBox.close();
    setStatus(acceptBox.dataset.id, "xac-nhan", "", tien, { tienCoc });
  });

  /* Nhận lại đồ có cọc: shop ghi số tiền hoàn khách. */
  const returnBox = $("#return"), returnForm = $("form", returnBox), refundField = returnForm.elements.hoan;
  function paintReturn() {
    const coc = orders?.find((o) => o.maDon === returnBox.dataset.id)?.tienCoc, hoan = typedMoney(refundField, 0);
    refundField.removeAttribute("aria-invalid");
    $("#return-error").textContent = "";
    $("#return-sum").textContent = hoan === null || hoan > coc ? "" : hoan === coc ? "Hoàn đủ cọc." : `Giữ lại ${money(coc - hoan)}.`;
  }
  function askReturn(id) {
    returnBox.dataset.id = id;
    refundField.value = priceValue({ price: orders.find((o) => o.maDon === id).tienCoc });
    paintReturn();
    returnBox.showModal();
    refundField.focus();
  }
  refundField.addEventListener("input", paintReturn);
  $("[data-close]", returnBox).addEventListener("click", () => returnBox.close());
  returnForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const coc = orders.find((o) => o.maDon === returnBox.dataset.id)?.tienCoc, cocHoan = typedMoney(refundField, 0);
    if (cocHoan === null || cocHoan > coc) {
      $("#return-error").textContent = cocHoan > coc ? "Tiền hoàn không được vượt tiền cọc." : "Nhập số tiền hoàn, từ 0 đến tiền cọc.";
      refundField.setAttribute("aria-invalid", "true");
      return refundField.focus();
    }
    returnBox.close();
    setStatus(returnBox.dataset.id, "da-tra", "", undefined, { cocHoan });
  });
  /* Khách đứng tại shop: giữ 30 phút hoặc cho thuê luôn, để lịch trên web chặn ngay. */
  const walkBox = $("#walkin"), walkForm = $("form", walkBox), walk = walkForm.elements;
  const walkError = $("#walkin-error"), walkRent = $("button:not([type])", walkForm);
  let walkAttempt, walkTyped = false, walkCocTyped = false, walkSending = false; // *Typed: shop đã tự gõ tiền
  const walkinReady = () => ($("#walkin-open").disabled = !(ready && orders && byId.size));
  const walkDays = () => docDonVi(current(walk.mon.value).unit)?.ngay || 1;
  function walkEnd() {
    const end = addDays(walk.tu.value || todayVN(), walkDays() - 1), max = addDays(todayVN(), 180);
    walk.den.value = end > max ? max : end;
  }
  function paintWalk() {
    const item = current(walk.mon.value), from = walk.tu.value, to = walk.den.value, size = walk.size.value;
    const check = checkDates(from, to, todayVN());
    if (!walkTyped) {
      const tam = check.days ? tienThueTam(item.price, item.unit, check.days) : null;
      walk.tien.value = tam === null ? "" : tam.toLocaleString("vi-VN");
    }
    walkRent.textContent = from === todayVN() ? "Giao đồ, cho thuê" : "Nhận đặt trước";
    const other = !check.error && blocker(item.id, size, from, to);
    const text = item.qty === 0 ? "Món này đang hết hàng nên không giữ hay cho thuê được. Sửa số lượng nếu còn đồ."
      : check.error || (item.sizes.length && !size ? "Chọn size."
        : other ? `Vướng ${blockText(other)}.${other.trangThai === "cho" ? " Xác nhận hoặc từ chối đơn đó trước." : ""}` : "Còn trống trong những ngày này.");
    if ($("#walkin-state").textContent !== text) $("#walkin-state").textContent = text;
  }
  // Đổi món: vẽ lại size và ngày trả theo gói của món.
  function walkItem() {
    const item = current(walk.mon.value);
    const open = item.sizes.filter((n) => item.kho?.find((k) => k.size === n)?.qty !== 0);
    walk.size.innerHTML = `<option value="">Chọn size</option>${item.sizes.map((n) => `<option value="${esc(n)}"${open.includes(n) ? "" : " disabled"}>${esc(n)}</option>`).join("")}`;
    walk.size.value = open.length === 1 ? open[0] : "";
    if (!walkCocTyped) walk.coc.value = priceValue({ price: item.deposit });
    walk.size.closest("label").hidden = !item.sizes.length;
    walkEnd();
    paintWalk();
  }
  $("#walkin-open").addEventListener("click", () => {
    walkForm.reset();
    walkTyped = walkCocTyped = false;
    walkError.textContent = "";
    walk.mon.innerHTML = [...byId.keys()].map((id) => `<option value="${esc(id)}">${esc(current(id).name)}</option>`).join("");
    walk.mon.value = byId.has(selected) ? selected : byId.keys().next().value;
    const today = todayVN();
    for (const field of [walk.tu, walk.den]) Object.assign(field, { min: today, max: addDays(today, 180) });
    walk.tu.value = today;
    walkItem();
    walkBox.showModal();
  });
  walkForm.addEventListener("input", (e) => {
    walkError.textContent = "";
    if (e.target === walk.tien) walkTyped = true;
    if (e.target === walk.coc) walkCocTyped = true;
    if (e.target === walk.mon) return walkItem();
    if (e.target === walk.tu && walk.den.value < walk.tu.value) walkEnd();
    paintWalk();
  });
  async function sendWalk(kieu) {
    if (walkSending) return;
    const item = current(walk.mon.value), size = walk.size.value, check = checkDates(walk.tu.value, walk.den.value, todayVN());
    const tienThue = kieu === "thue" ? typedMoney(walk.tien) : undefined;
    const tienCoc = kieu === "thue" ? typedDeposit(walk.coc) : null;
    // Vướng lịch thì để máy chủ quyết: gửi lại sau lỗi mạng có thể "vướng" chính đơn vừa tạo.
    walkError.textContent = item.qty === 0 ? "Món này đang hết hàng." : check.error || (item.sizes.length && !size ? "Chọn size."
      : tienThue === null ? "Nhập tiền thuê từ 1 đến 1.000.000.000 đồng."
      : tienCoc === undefined ? "Tiền cọc từ 0 đến 1.000.000.000 đồng, hoặc để trống." : "");
    if (walkError.textContent) return;
    const of = shop;
    const payload = { maDo: item.id, size, ngayNhan: walk.tu.value, ngayTra: walk.den.value, kieu, tienThue, ...(kieu === "thue" ? { tienCoc } : {}), tenKhach: walk.ten.value.trim(), dienThoai: walk.sdt.value.trim() };
    const key = JSON.stringify([of.id, payload]);
    if (walkAttempt?.key !== key) walkAttempt = { key, maYeuCau: crypto.randomUUID() };
    const buttons = walkForm.querySelectorAll("button");
    walkSending = true;
    for (const b of buttons) b.disabled = true;
    poll.dirty();
    let don;
    try {
      don = await goiPhien("shop", "taiShop", { ...payload, maYeuCau: walkAttempt.maYeuCau });
    } catch (err) {
      walkError.textContent = err.message;
    }
    walkSending = false;
    for (const b of buttons) b.disabled = false;
    poll.dirty();
    if (don && shop === of) {
      walkAttempt = null;
      orders = [don, ...(orders || []).filter((o) => o.maDon !== don.maDon)];
      orderTab = TABS.find((t) => t.test(don)).id;
      walkBox.close();
      say({ cho: "Đã giữ chỗ 30 phút.", "xac-nhan": "Đã nhận đặt trước.", "dang-thue": "Đã cho thuê, tồn kho trừ 1." }[don.trangThai] || "Đã lưu đơn.", "ok");
      paintOrders();
    }
    poll.now();
  }
  walkForm.addEventListener("submit", (e) => {
    e.preventDefault();
    sendWalk("thue");
  });
  $("[data-giu]", walkForm).addEventListener("click", () => sendWalk("giu"));
  $("[data-close]", walkForm).addEventListener("click", () => walkBox.close());
  walkBox.addEventListener("cancel", (e) => walkSending && e.preventDefault());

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
    drafts.clear();
    errors.clear();
    marks.clear();
    list.innerHTML = "";
    selected = null;
    shownView = "";
    renderEditor();
    orders = null;
    orderTab = "cho";
    orderProblem = "";
    orderErrors.clear();
    $("#orders-body").drawn = "";
    loginBox.hidden = true;
    loginBox.classList.remove("leaving");
    tool.hidden = false;
    document.body.classList.add("in-shell");
    $("#who").textContent = shopName;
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
    drafts.clear();
    selected = null;
    renderEditor();
    closeMenu();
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
    const photo = items.find((i) => i.id === "D053" && i.img) || items.find((i) => i.img);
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
    drafts.clear(); // đăng xuất là bỏ phần gõ dở, không hỏi lại khi tải lại trang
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

  // Kiểm tra rồi lưu giá hoặc tổng số bộ của một món.
  function commit(id, field, value, invalid) {
    const name = field.name;
    if (invalid) {
      field.setAttribute("aria-invalid", "true");
      const text = name === "price" ? "Giá không hợp lệ nên chưa lưu. Gõ số, ví dụ 250000 hoặc 250.000."
        : name === "coc" ? "Tiền cọc không hợp lệ nên chưa lưu. Gõ số, ví dụ 100000 hoặc 100.000."
        : "Số lượng không hợp lệ nên chưa lưu. Nhập số nguyên từ 0 đến 9999.";
      fail(id, name, text);
      return say(text, "loi");
    }
    field.removeAttribute("aria-invalid");
    fail(id, name, "");
    field.value = field.defaultValue = name === "qty" ? qtyValue({ qty: value }) : priceValue({ price: value });
    change(id, name, { [{ price: "gia", coc: "coc", qty: "soLuong" }[name]]: value });
  }

  list.addEventListener("click", (e) => {
    const li = e.target.closest("li[data-id]");
    if (!li) return;
    const hash = `#mon-do/${encodeURIComponent(li.dataset.id)}`;
    if (narrow.matches) location.hash = hash; // nút Back quay lại danh sách
    else {
      history.replaceState(null, "", hash);
      select(li.dataset.id);
    }
  });
  narrow.addEventListener("change", () => shop && paintSelection());

  editor.addEventListener("click", (e) => {
    const button = e.target.closest("button[data-act]");
    if (!button) return;
    const id = editor.dataset.id;
    const act = button.dataset.act;
    const n = Number(button.dataset.n);
    const body = editor.querySelector("tbody");
    if (act === "row") {
      body.insertAdjacentHTML("beforeend", sizeRow({ name: "", soBo: "", bust: "", waist: "", hip: "", cao: "", nang: "" }));
      paintTotal(id);
      return body.lastElementChild.querySelector("input").focus();
    }
    if (act === "drop") {
      const tr = button.closest("tr"), next = tr.nextElementSibling || tr.previousElementSibling;
      tr.remove();
      commitSizes();
      return (next?.querySelector("input") || editor.querySelector('[data-act="row"]')).focus();
    }
    if (act === "revert") {
      const original = byId.get(id);
      errors.delete(id);
      drafts.delete(id);
      return void change(id, "photo", { gia: original.price, coc: original.deposit, soLuong: original.qty, size: sizeValue(original) || null, anh: photosOf(original) }).then((ok) => {
        if (!ok) return;
        errors.delete(id);
        if (card(id)) renderEditor();
        say(`Đã khôi phục ${original.name}.`, "ok");
        card(id)?.querySelector('[data-act="add"]').focus();
      });
    }
    const src = shown.get(id)?.[n]?.src;
    const at = (photos) => photos.findIndex((p) => p.src === src);
    const gone = "Ảnh này không còn nữa.";

    if (act === "pick") {
      picked = src;
      paintPhotos(id);
    } else if (act === "add" || act === "replace") {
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
    }
  });

  undoButton.addEventListener("click", () => undo?.());

  // Gõ tới đâu giữ tới đó, để đổi món hay có đơn mới cũng không mất.
  editor.addEventListener("input", (e) => {
    if (e.target.closest("tbody")) drafts.set(editor.dataset.id, { rows: readRows() });
  });

  editor.addEventListener("change", (e) => {
    const field = e.target;
    if (field.closest("tbody")) return commitSizes();
    const name = field.name;
    if (name !== "price" && name !== "qty" && name !== "coc") return;
    const text = field.value.trim();
    const value = text ? (name === "qty" ? parseQty : parsePrice)(text) : null;
    commit(editor.dataset.id, field, value, text !== "" && value === null);
  });

  editor.addEventListener("submit", (e) => {
    e.preventDefault();
    addLink(editor.dataset.id, e.target.elements.url);
  });

  fileInput.addEventListener("change", () => {
    const files = [...fileInput.files];
    fileInput.value = "";
    if (files.length && picking) addFiles(picking.id, files, picking.old);
  });

  // Kéo thả ảnh vào khung ảnh. Thả trượt ra ngoài thì không để trình duyệt mở file, mất trang.
  const hasFiles = (e) => e.dataTransfer?.types.includes("Files");
  const clearOver = () => editor.querySelector(".over")?.classList.remove("over");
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
    if (e.target.closest?.(".photos")) addFiles(editor.dataset.id, [...e.dataTransfer.files]);
  });

  find.addEventListener("input", filterCards);

  $("#filters").addEventListener("change", (e) => {
    filter = e.target.value;
    updateSummary();
    filterCards();
  });
  // Ô số liệu ở Tổng quan mở danh sách đã lọc.
  tool.addEventListener("click", (e) => {
    const button = e.target.closest("button[data-filter]");
    if (!button) return;
    find.value = "";
    filter = button.dataset.filter;
    updateSummary();
    filterCards();
    if (selected && row(selected)?.hidden) select(null);
    location.hash = "mon-do";
  });

  $("#menu-toggle").addEventListener("click", (e) => {
    e.currentTarget.setAttribute("aria-expanded", nav.classList.toggle("open"));
  });
  // Bấm ra ngoài, bấm một việc trong menu, hoặc Escape thì đóng menu Tài khoản.
  document.addEventListener("click", (e) => {
    if (e.target.closest("#admin-nav a")) return closeMenu();
    if (!e.target.closest("#account-more") || e.target.closest("#account-more button")) account.open = false;
  });
  account.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    account.open = false;
    account.querySelector("summary").focus();
  });

  $("#reset").addEventListener("click", () => {
    confirmBox.returnValue = "";
    confirmBox.showModal();
  });
  confirmBox.addEventListener("close", async () => {
    if (confirmBox.returnValue !== "reset") return;
    const button = $("#reset");
    button.disabled = true;
    say("Đang khôi phục...");
    await flush();
    try {
      await goiPhien("shop", "khoiPhuc");
      saved = {};
      pending = {};
      drafts.clear();
      errors.clear();
      marks.clear();
      for (const id of byId.keys()) updateRow(id);
      renderEditor();
      updateSummary();
      filterCards();
      say("Đã khôi phục dữ liệu gốc.", "ok");
    } catch (err) {
      say(err.message, "loi");
    }
    button.disabled = false;
  });

  /* --- Khởi động --- */

  async function restore() {
    const s = docPhien("shop");
    if (!s) return showLogin();
    // Vào ngay bằng shop đã lưu trong phiên; mã phiên vẫn được máy chủ kiểm ở mọi lần gọi riêng.
    const luu = shops.find((x) => x.id === s.maShop);
    if (luu) return enter(luu, s.ten);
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
    $("#views").innerHTML = VIEWS.map((v) => `<a href="#${v.id}">${v.label}${v.id === "don-thue" ? ' <span class="count" hidden></span>' : ""}</a>`).join("");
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
