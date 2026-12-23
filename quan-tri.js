// Trang quản trị bản mẫu. Dùng chung hàm với app.js (nạp trước); thay đổi chỉ lưu trong localStorage.
// Bọc trong khối để tên biến không đụng với app.js.
{
  const DUPLICATE = "Ảnh này đã có trong món.";
  const MAX_PHOTOS = 6, MAX_BYTES = 15 * 1024 * 1024, MAX_SIDE = 900;

  const list = $("#list"), select = $("#shop"), find = $("#find"), fileInput = $("#file");
  const statusLine = $("#status"), undoButton = $("#undo"), confirmBox = $("#confirm");
  let shops = [], items = [], shop, statusTimer, undo, picking;
  const byId = new Map();
  const shown = new Map(); // id món → ảnh đang vẽ (gồm cả ảnh ẩn)

  const qtyValue = (i) => String(i.qty ?? "");
  const priceValue = (i) => (i.price === null ? "" : i.price.toLocaleString("vi-VN"));
  const current = (id, edits = readEdits()) => applyEdits([byId.get(id)], edits)[0];
  const card = (id) => [...list.children].find((li) => li.dataset.id === id);

  function say(text, undoAction) {
    clearTimeout(statusTimer);
    statusLine.textContent = text;
    undo = undoAction;
    undoButton.hidden = !undoAction;
    if (text && !undoAction) statusTimer = setTimeout(() => (statusLine.textContent = ""), 4000);
  }

  function fail(id, part, text) {
    const box = card(id)?.querySelector(`[data-error="${part}"]`);
    if (box) box.textContent = text;
  }

  /* --- Lưu --- */

  // Đọc lại bản đã lưu (tab khác có thể vừa sửa), chỉ đổi đúng món này rồi ghi.
  // change(draft) trả chuỗi lỗi nếu không làm được. Trả "" khi đã ghi xong.
  function save(id, change) {
    try {
      const data = parseEdits(localStorage.getItem(STORE_KEY));
      const original = byId.get(id), now = current(id, data);
      // status: kiểu sửa cũ, giữ nguyên khi lưu thay đổi khác.
      const draft = { photos: photosOf(original, data.items[id]), price: now.price, qty: now.qty, status: editOf(data, id).status };
      const problem = change(draft);
      if (problem) return problem;
      // Chỉ giữ phần khác dữ liệu gốc.
      const edit = {};
      if (JSON.stringify(draft.photos) !== JSON.stringify(photosOf(original))) edit.photos = draft.photos;
      if (draft.price !== original.price) edit.price = draft.price;
      if (draft.qty !== original.qty) edit.qty = draft.qty;
      if (draft.status !== undefined) edit.status = draft.status;
      if (Object.keys(edit).length) data.items[id] = edit;
      else delete data.items[id];
      localStorage.setItem(STORE_KEY, JSON.stringify(data));
    } catch (err) {
      console.warn("Không lưu được:", err);
      return /quota/i.test(err.name)
        ? "Bộ nhớ trình duyệt đã đầy. Xóa bớt ảnh đã tải lên rồi thử lại."
        : "Trình duyệt không cho lưu dữ liệu nên thay đổi chưa được lưu.";
    }
    updateCard(id);
    updateSummary();
    return "";
  }

  // Lưu một thay đổi về ảnh và báo kết quả.
  function savePhotos(id, change, done = "Đã lưu trên máy này", undoAction) {
    fail(id, "photo", "");
    const problem = save(id, (draft) => change(draft.photos));
    if (problem) {
      fail(id, "photo", problem);
      say(problem);
    } else say(done, undoAction);
    return !problem;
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

  // Thu nhỏ còn cạnh dài tối đa 900px, nền trắng, JPEG.
  async function shrink(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Chỉ nhận ảnh JPG, PNG hoặc WebP.");
    if (file.size > MAX_BYTES) throw new Error("Ảnh lớn hơn 15 MB. Chọn ảnh nhỏ hơn.");
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      throw new Error("Không đọc được ảnh này. Thử ảnh khác.");
    }
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const pen = canvas.getContext("2d");
    pen.fillStyle = "#fff";
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return canvas.toDataURL("image/jpeg", 0.8);
  }

  // old: ảnh cần thay; không có thì thêm mới.
  async function addFiles(id, files, old) {
    const errors = [];
    let saved = 0;
    fail(id, "photo", "");
    for (const file of files) {
      say("Đang xử lý ảnh…");
      let src;
      try {
        src = await shrink(file);
      } catch (err) {
        errors.push(`${file.name}: ${err.message}`);
        continue;
      }
      const problem = save(id, (draft) => (old ? replacePhoto(draft.photos, old, src) : addPhoto(draft.photos, src)));
      if (problem) {
        errors.push(`${file.name}: ${problem}`);
        if (problem === DUPLICATE) continue; // các ảnh sau vẫn thêm được
        break;
      }
      saved++;
    }
    fail(id, "photo", errors.join(" "));
    say(saved ? `Đã lưu ${saved} ảnh trên máy này` : errors.join(" "));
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
    if (!/^https:\/\//i.test(url)) return fail(id, "photo", "Chỉ nhận đường dẫn bắt đầu bằng https://");
    fail(id, "photo", "");
    say("Đang tải ảnh từ link…");
    if (!await loads(url)) {
      say("");
      return fail(id, "photo", "Không tải được ảnh từ link này. Kiểm tra lại đường dẫn ảnh.");
    }
    if (savePhotos(id, (photos) => addPhoto(photos, url))) input.value = "";
  }

  /* --- Vẽ --- */

  function tile(item, p, n, isMain) {
    const button = (act, text) =>
      `<button type="button" class="btn" data-act="${act}" data-n="${n}" aria-label="${esc(`${text}: ảnh ${n + 1} của ${item.name}`)}">${text}</button>`;
    return `<li class="tile${p.hidden ? " off" : ""}">
      <img src="${esc(p.src)}" draggable="false" alt="${esc(`Ảnh ${n + 1} của ${item.name}`)}" width="600" height="800" loading="lazy">
      <span class="tile-state">${p.hidden ? "Đang ẩn" : isMain ? "Ảnh chính" : ""}</span>
      ${isMain ? "" : button("main", "Đặt làm ảnh chính")}
      ${button("hide", p.hidden ? "Hiện" : "Ẩn")}
      ${button("replace", "Thay ảnh")}
      ${button("delete", "Xóa")}</li>`;
  }

  // force: ghi đè cả ô đang gõ (khi bấm hoàn tác).
  function updateCard(id, force) {
    const li = card(id);
    if (!li) return;
    const edits = readEdits(), original = byId.get(id), item = current(id, edits);
    const photos = photosOf(original, editOf(edits, id));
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
      if (focused) {
        const n = photos.findIndex((p) => p.src === src);
        (grid.querySelector(`[data-n="${n}"][data-act="${focused.dataset.act}"]`)
          || grid.querySelector(`[data-n="${n}"]`) || li.querySelector('[data-act="add"]')).focus();
      }
    }

    li.querySelector(".badge").hidden = li.querySelector('[data-act="revert"]').hidden = !item.edited;

    li.querySelector("[data-public]").textContent = `Trên trang: ${stockText(item) || "không hiện tình trạng"}`;

    for (const [name, value] of [["price", priceValue(item)], ["qty", qtyValue(item)]]) {
      const field = li.querySelector(`[name="${name}"]`);
      // Đang gõ hoặc còn chữ chưa lưu thì không ghi đè.
      const busy = field === document.activeElement || field.value !== field.defaultValue;
      if (!force && busy) continue;
      field.value = field.defaultValue = value;
      field.removeAttribute("aria-invalid");
      fail(id, name, "");
    }
  }

  function updateSummary() {
    const edits = readEdits();
    const own = items.filter((i) => i.shop === shop);
    const all = own.map((i) => photosOf(i, editOf(edits, i.id)));
    const count = (test) => all.flat().filter(test).length;
    $("#summary").textContent = own.length
      ? `${own.length} món, ${count(() => true)} ảnh, ${count((p) => p.hidden)} ảnh đang ẩn, ${all.filter((photos) => photos.every((p) => p.hidden)).length} món không có ảnh hiển thị.`
      : "";
  }

  function filterCards() {
    const q = norm(find.value);
    for (const li of list.children) li.hidden = !norm(byId.get(li.dataset.id).name).includes(q);
    const own = list.children.length;
    const none = own && [...list.children].every((li) => li.hidden);
    $("#empty").hidden = own > 0 && !none;
    $("#empty").textContent = none ? "Không có món nào khớp tên này."
      : "Shop này chưa có món nào trên trang. Bản mẫu chưa hỗ trợ thêm món mới.";
  }

  const skeleton = (i, n) => `<li class="admin-item" data-id="${esc(i.id)}">
    <div class="admin-head">
      <h2>${esc(i.name)}</h2>
      <span class="muted">${esc(i.type)}</span>
      <a href="${esc("index.html#/do/" + encodeURIComponent(i.id))}" aria-label="${esc(`Xem trên trang: ${i.name}`)}">Xem trên trang</a>
      <span class="badge" hidden>Đã sửa</span>
      <button type="button" class="btn" data-act="revert" aria-label="${esc(`Hoàn tác món này: ${i.name}`)}" hidden>Hoàn tác món này</button>
    </div>
    <ul class="photos" aria-label="${esc(`Ảnh của ${i.name}`)}"></ul>
    <div class="actions"><button type="button" class="btn primary" data-act="add" aria-label="${esc(`Thêm ảnh cho ${i.name}`)}">Thêm ảnh</button></div>
    <form class="link-form" novalidate>
      <label>Dán link ảnh<input type="url" name="url" placeholder="https://..." autocomplete="off"></label>
      <button class="btn" aria-label="${esc(`Thêm ảnh từ link cho ${i.name}`)}">Thêm từ link</button>
    </form>
    <p class="error" data-error="photo" role="alert"></p>
    <div class="admin-fields">
      <label>Giá thuê (đ${i.unit ? "/" + esc(i.unit) : ""})<input name="price" inputmode="numeric" placeholder="Hỏi shop giá thuê" autocomplete="off"></label>
      <div>
        <label>Số lượng còn<input name="qty" type="text" inputmode="numeric" placeholder="Chưa nhập" autocomplete="off" aria-describedby="qty-hint-${n}"></label>
        <span class="muted" id="qty-hint-${n}">Nhập 0 thì món hiện là Hết hàng.</span>
        <span class="muted" data-public></span>
      </div>
    </div>
    <p class="error" data-error="price" role="alert"></p>
    <p class="error" data-error="qty" role="alert"></p>
  </li>`;

  function renderShop() {
    let id = "";
    try {
      id = decodeURIComponent(location.hash.slice(1));
    } catch { /* hash hỏng */ }
    shop = shops.find((s) => s.id === id) || shops[0];
    if (!shop) return;
    select.value = shop.id;
    const own = items.filter((i) => i.shop === shop);
    list.innerHTML = own.map(skeleton).join("");
    for (const item of own) updateCard(item.id, true);
    find.value = "";
    filterCards();
    updateSummary();
    say("");
  }

  function refreshAll(force) {
    for (const li of list.children) updateCard(li.dataset.id, force);
    updateSummary();
  }

  /* --- Sự kiện --- */

  list.addEventListener("click", (e) => {
    const button = e.target.closest("button[data-act]");
    if (!button) return;
    const id = button.closest(".admin-item").dataset.id;
    const act = button.dataset.act;
    const n = Number(button.dataset.n);
    const src = shown.get(id)[n]?.src;
    const name = byId.get(id).name;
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
      let removed, position;
      const restore = () => {
        const done = savePhotos(id, (photos) => {
          const problem = addPhoto(photos, removed.src);
          if (problem) return problem;
          photos.pop();
          photos.splice(position, 0, removed);
        }, `Đã đưa lại ảnh của ${name}.`);
        if (done) card(id)?.querySelector('[data-act="add"]').focus();
      };
      const done = savePhotos(id, (photos) => {
        position = at(photos);
        if (position < 0) return gone;
        [removed] = photos.splice(position, 1);
      }, `Đã xóa ảnh ${n + 1} của ${name}.`, restore);
      if (done) undoButton.focus();
    } else if (act === "revert") {
      const original = byId.get(id);
      const problem = save(id, (draft) => {
        Object.assign(draft, { photos: photosOf(original), price: original.price, qty: original.qty, status: undefined });
      });
      if (!problem) {
        updateCard(id, true);
        card(id).querySelector('[data-act="add"]').focus();
      }
      say(problem || `Đã khôi phục ${name}.`);
    }
  });

  undoButton.addEventListener("click", () => undo?.());

  list.addEventListener("change", (e) => {
    const field = e.target;
    const id = field.closest(".admin-item").dataset.id;
    const name = field.name;
    if (name !== "price" && name !== "qty") return;
    const text = field.value.trim();
    const value = text ? (name === "price" ? parsePrice : parseQty)(text) : null;
    const invalid = text !== "" && value === null;
    const problem = invalid
      ? (name === "price" ? "Giá không hợp lệ nên chưa lưu. Gõ số, ví dụ 250000 hoặc 250.000."
        : "Số lượng không hợp lệ nên chưa lưu. Nhập số nguyên từ 0 đến 9999.")
      : save(id, (draft) => {
        draft[name] = value;
        // Đã có số lượng thì bỏ phần sửa tình trạng kiểu cũ.
        if (name === "qty" && value !== null) draft.status = undefined;
      });
    if (invalid) field.setAttribute("aria-invalid", "true");
    else field.removeAttribute("aria-invalid");
    fail(id, name, problem);
    if (problem) return say(problem);
    field.value = field.defaultValue = name === "price" ? priceValue({ price: value }) : qtyValue({ qty: value });
    say("Đã lưu trên máy này");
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

  select.addEventListener("change", () => (location.hash = encodeURIComponent(select.value)));
  find.addEventListener("input", filterCards);

  $("#reset").addEventListener("click", () => {
    confirmBox.returnValue = "";
    confirmBox.showModal();
  });
  confirmBox.addEventListener("close", () => {
    if (confirmBox.returnValue !== "reset") return;
    try {
      localStorage.removeItem(STORE_KEY);
    } catch {
      return say("Trình duyệt không cho xóa dữ liệu đã lưu.");
    }
    refreshAll(true);
    say("Đã khôi phục dữ liệu gốc.");
  });

  async function start() {
    const data = await loadPage((title, body) => ($("#load").innerHTML = message(title, body)));
    if (!data) return;
    ({ shops, items } = data);
    for (const item of items) byId.set(item.id, item);
    $("#notice").hidden = !data.fallback;

    const count = new Map(shops.map((s) => [s, items.filter((i) => i.shop === s).length]));
    shops = [...shops].sort((a, b) => !count.get(a) - !count.get(b)); // shop có món lên trước
    select.innerHTML = shops.map((s) =>
      `<option value="${esc(s.id)}">${esc(s.name)}${count.get(s) ? ` (${count.get(s)} món)` : ""}</option>`).join("");

    $("#load").hidden = true;
    $("#tool").hidden = false;
    addEventListener("hashchange", renderShop);
    // Tab khác vừa lưu, hoặc quay lại bằng nút Back.
    addEventListener("storage", (e) => {
      if (e.key === STORE_KEY || e.key === null) refreshAll();
    });
    addEventListener("pageshow", (e) => {
      if (e.persisted) refreshAll();
    });
    renderShop();
  }

  start();
}
