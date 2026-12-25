// Tuyết Giáng sinh cho các trang của khách (index.html): tuyết rơi, tuyết đọng, vo cầu tuyết lăn được và nút bật tắt.
// Đoạn script nhỏ trong index.html xét mùa (ngày mùa chỉnh ở đó) rồi mới tải file này; ngoài mùa không tải.
// Tuyết đọng trên thẻ món, thẻ shop, chân trang, mép trên banner là CSS trong style.css; ở đây chỉ vẽ những đụn gạt được.
{
  // --- Cấu hình ---
  const MAT_DO = 134e-6, BONG_TOI_DA = 220; // số bông trên mỗi px² tầm nhìn, chặn cho màn rất lớn
  const DAY_TOI_DA = { oTim: 16, datRong: 16, datHep: 13, anh: 14 }; // tuyết đọng cao nhất (px): ô tìm, đáy banner, ảnh món
  const KHOA = "tdc-tuyet";
  const ranh = (f) => (self.requestIdleCallback ? requestIdleCallback(f, { timeout: 500 }) : setTimeout(f, 100));
  // Chờ danh sách hiện rồi mới dựng tuyết, lúc trình duyệt rảnh (chờ tối đa khoảng 6 giây).
  const cho = (lan) => (lan > 40 || document.querySelector("#items .card, #shops .shop-card, #view > *")
    ? ranh(() => lamTuyet(document.documentElement.classList.contains("mua-tuyet"))) : setTimeout(cho, 150, lan + 1));
  cho(0);

  function lamTuyet(bat) {
    const COT = 4, DOC = .73; // bề rộng một cột tuyết đọng (px); độ dốc tối đa (tan 36°), dốc hơn thì tuyết trượt
    const R0 = 5.5, LUN = 3; // bán kính cầu lúc mới vo; cầu lún vào lớp tuyết
    const NANG = 1400, VO = 1300, VO_TUONG = 800, NEM_TOI_DA = 2000; // rơi (px/s²); tốc độ va thì vỡ; tốc độ ném tối đa
    const goc = document.documentElement, hero = document.querySelector(".hero"), view = document.querySelector("#view");
    const giam = matchMedia("(prefers-reduced-motion: reduce)"), manRong = matchMedia("(min-width: 600px)");
    const ngau = (a, b) => a + Math.random() * (b - a);
    const soBong = (W, H) => Math.min(BONG_TOI_DA, Math.round(MAT_DO * W * H)), rToiDa = () => (manRong.matches ? 13 : 11);

    document.querySelector(".site-header nav").insertAdjacentHTML("afterbegin", `<button type="button" class="tuyet-nut" aria-label="Tuyết rơi"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9.5 3.5 12 6l2.5-2.5M9.5 20.5 12 18l2.5 2.5M3 10.5l3.4-.9-.9-3.4M21 13.5l-3.4.9.9 3.4M5.5 17.8l.9-3.4L3 13.5M18.5 6.2l-.9 3.4 3.4.9"/><path class="gach" d="M4 3l16 18"/></svg></button>`);
    const nut = document.querySelector(".tuyet-nut");

    // Vài hạt trắng hơi góc cạnh, dài ngắn nghiêng khác nhau, vẽ sẵn. Bản cho nền sáng thêm bóng lạnh rất nhạt
    // ở mặt dưới (không đậm hơn #C9DCE2) để còn thấy trên nền ngà mà không thành chấm bụi. [0]: banner tối, [1]: nền sáng.
    const dang = Array.from({ length: 6 }, (_, k) => ({ xoay: k * 1.1, det: ngau(.65, 1), dinh: Array.from({ length: 6 }, (_, i) => [Math.cos(i * 1.05) * ngau(4, 6), Math.sin(i * 1.05) * ngau(4, 6)]) }));
    const hat = [false, true].map((bong) => dang.map((h) => {
      const c = document.createElement("canvas"), g = c.getContext("2d");
      c.width = c.height = 16;
      for (const [mau, lech] of bong ? [["#C9DCE2", 2], ["#FFFFFF", -.3]] : [["#FFFFFF", 0]]) {
        g.setTransform(1, 0, 0, 1, 8, 8 + lech);
        g.rotate(h.xoay);
        g.scale(1, h.det);
        g.beginPath();
        for (const [x, y] of h.dinh) g.lineTo(x, y);
        g.fillStyle = mau;
        g.fill();
      }
      return c;
    }));

    // --- Tuyết rơi: một lớp sau nội dung cho cả trang, một lớp trên ảnh banner ---
    // Một độ sâu z quyết định cả cỡ, tốc độ, độ rõ: xa thì nhỏ, chậm, mờ; phần lớn bông ở xa.
    let tg = 0; // giờ riêng của tuyết: tab ẩn thì đứng nên quay lại không nhảy
    const gioThoi = () => 14 * (.6 * Math.sin(tg * .37) + .4 * Math.sin(tg * .56 + 2)); // một làn gió chung, đổi chậm
    const dpr = () => Math.min(devicePixelRatio || 1, 2);
    const veLen = (cha, ten) => {
      const c = cha.appendChild(document.createElement("canvas"));
      c.className = ten;
      c.setAttribute("aria-hidden", "true");
      return c;
    };
    const lopTuyet = (cha, ten) => {
      const c = veLen(cha, ten);
      return { c, g: c.getContext("2d"), W: 0, H: 0, bong: [] };
    };
    const nen = lopTuyet(document.body, "tuyet-nen"), tren = lopTuyet(hero, "tuyet");
    const moi = (l, b, y) => Object.assign(b, { x: ngau(0, l.W), y, z: Math.random() ** 2, k: Math.floor(ngau(0, 6)), pha: ngau(0, 6.3), bien: ngau(3, 12), nhip: ngau(.5, 1.4) });
    function coLai(l, W, H) {
      if (!W || (W === l.W && H === l.H)) return;
      const doiRong = W !== l.W; // bông mềm: vẽ 1x cho nhẹ
      l.W = W;
      l.H = H;
      l.c.width = Math.round(W);
      l.c.height = Math.round(H);
      if (l === nen) Object.assign(l.c.style, { width: W + "px", height: H + "px" });
      // Chỉ đổi chiều cao (thanh địa chỉ điện thoại co giãn) thì giữ nguyên bông.
      // Lớp trên banner chỉ lấy phần bông theo tỉ lệ chiều cao banner; lớp cả trang bỏ qua bông nằm sau banner.
      const so = soBong(W, H);
      if (doiRong) l.bong = Array.from({ length: so }, (_, i) => moi(l, { dauDuoc: i % 3 === 0 }, ngau(0, H)));
    }
    function roi(l, dt, mau, cham) {
      l.g.clearRect(0, 0, l.W, l.H);
      const gio = gioThoi(), sang = mau === hat[1];
      for (const b of l.bong) {
        const co = sang ? 2.5 + 2.5 * b.z : 2 + 2 * b.z, cu = b.y; // trên nền sáng bông to và rõ hơn
        const o = co * (sang ? 1.6 : 4 / 3); // cỡ ô vẽ: hình 16px có lề trong suốt
        b.y += (22 + 28 * b.z) * dt;
        b.x = (b.x + gio * (.3 + b.z) * dt + l.W) % l.W;
        b.pha += dt * b.nhip;
        const x = b.x + Math.sin(b.pha) * b.bien;
        if (cham?.(b, x, cu) || b.y > l.H + 4) moi(l, b, -ngau(4, 30));
        // Không vẽ bông sau banner (lớp trang) và không vẽ đè lên chữ trên banner.
        if (l === nen ? b.y > khuat[0] - cuonY && b.y < khuat[1] - cuonY : chu.some((c) => x > c.left - co && x < c.right + co && b.y > c.top - co && b.y < c.bottom + co)) continue;
        l.g.globalAlpha = sang ? .85 + .15 * b.z : .5 + .35 * b.z;
        l.g.drawImage(mau[b.k], x - o / 2, b.y - o / 2, o, o);
      }
      l.g.globalAlpha = 1;
    }

    // --- Đụn tuyết gạt được: canvas nhỏ gắn vào chính phần tử, cuộn và đổi bố cục đều đi theo ---
    const dun = (cha, loai) => {
      const c = veLen(cha, "tuyet-dun " + loai);
      return { cha, c, g: c.getContext("2d"), loai, rong: 0, day: 0, dich: [], phan: [] };
    };
    // Mỗi cột giữ độ cao tuyết (px). dich: độ cao đầy, gợn dài và thoải, hai đầu mỏng dần.
    let khe = 99; // khoảng trống giữa dòng chữ banner và ô tìm
    function doDun(d) {
      const rong = d.cha.offsetWidth;
      let day = d.loai === "dat" ? (manRong.matches ? DAY_TOI_DA.datRong : DAY_TOI_DA.datHep) : DAY_TOI_DA[d.loai];
      if (d.loai === "oTim") day = Math.max(6, Math.min(day, Math.floor(khe) - 1));
      if (!rong || (rong === d.rong && day === d.day)) return;
      const n = Math.ceil(rong / COT) + 1, lech = d.loai.length, cu = d.h, k = dpr();
      d.rong = rong;
      d.day = day;
      d.buoc = rong / (n - 1);
      d.dich = Array.from({ length: n }, (_, i) => {
        const u = i * d.buoc;
        const e = Math.min(1, (Math.min(u, rong - u) + 2) / 24); // hai đầu bo tròn vai
        return Math.min(day * (.78 + .16 * Math.sin(u / 47 + lech) + .06 * Math.sin(u / 23 + 2 * lech)) * Math.sqrt(e * (2 - e)), (Math.min(i, n - 1 - i) + .5) * d.buoc * DOC);
      });
      d.h = d.dich.map((t, i) => (cu ? cu[Math.floor(i * cu.length / n)] : Math.min(t, giam.matches ? t * .85 : ngau(6, 7))));
      d.duoi = d.loai === "dat" ? 0 : 4; // mép dưới trùm xuống ô tìm, ảnh một chút
      d.c.width = Math.round(rong * k);
      d.c.height = Math.round((day + 4 + d.duoi) * k);
      d.c.style.height = day + 4 + d.duoi + "px";
      d.g.setTransform(k, 0, 0, k, 0, 0);
      veDun(d);
    }
    // Hạt mịn cố định, dùng chung cho đụn và cầu.
    const hatMin = document.createElement("canvas");
    hatMin.width = hatMin.height = 32;
    for (let i = 0, g = hatMin.getContext("2d"); i < 90; i++) {
      g.fillStyle = i % 2 ? "rgba(90,120,135,.1)" : "rgba(255,255,255,.55)";
      g.fillRect(Math.floor(ngau(0, 32)), Math.floor(ngau(0, 32)), 1, 1);
    }
    const toiNen = () => !hero.classList.contains("light");
    function veDun(d) {
      if (!d.rong) return;
      const g = d.g, goc0 = d.day + 4, cuoi = d.h.length - 1, toi = d !== anhDun && toiNen();
      const duoi = (x) => goc0 + (d.duoi && 1.6 + 1.2 * Math.sin(x / 31) + .4 * Math.sin(x / 9));
      d.ban = false;
      g.clearRect(0, 0, d.rong, goc0 + d.duoi);
      const mep = () => {
        let px = 0, py = goc0 - d.h[0];
        g.lineTo(px, py);
        for (let i = 1; i <= cuoi; i++) {
          const x = i * d.buoc, y = goc0 - d.h[i];
          g.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
          px = x;
          py = y;
        }
        g.lineTo(px, py);
      };
      const day = () => {
        for (let x = d.rong; x > 0; x -= 6) g.lineTo(x, duoi(x));
        g.lineTo(0, duoi(0));
      };
      g.beginPath();
      g.moveTo(0, duoi(0));
      mep();
      day();
      g.fillStyle = toi ? "#E8E8E7" : "#F9FBFB";
      g.fill();
      g.fillStyle = d.vai ||= g.createPattern(hatMin, "repeat");
      g.fill();
      g.lineWidth = 1;
      g.strokeStyle = "rgba(70,105,125,.22)"; // bóng mặt dưới
      g.beginPath();
      g.moveTo(d.rong, duoi(d.rong) - .5);
      day();
      g.stroke();
      if (toi) return;
      g.strokeStyle = "#C3D6DD"; // trên nền sáng cần một nét viền rất nhạt
      g.beginPath();
      mep();
      g.stroke();
    }
    const cao = (d, x) => {
      const u = x / d.buoc, i = Math.floor(u);
      return i < 0 || i >= d.h.length - 1 ? 0 : d.h[i] + (d.h[i + 1] - d.h[i]) * (u - i);
    };
    // Trượt: cột dốc quá thì chuyển tuyết sang cột thấp hơn (chỉ chuyển, không thêm bớt), lan ra tới khi yên.
    function truot(d, a, b) {
      const max = d.buoc * DOC, h = d.h;
      for (let lap = 0; lap < 60; lap++) {
        let lo = h.length, hi = -1;
        for (let i = Math.max(0, a - 1); i < Math.min(h.length - 1, b + 1); i++) {
          const du = Math.abs(h[i + 1] - h[i]) - max;
          if (du <= .01) continue;
          const v = Math.sign(h[i + 1] - h[i]) * du / 2;
          h[i] += v;
          h[i + 1] -= v;
          lo = Math.min(lo, i);
          hi = i + 1;
        }
        if (hi < 0) return;
        [a, b] = [lo, hi];
      }
    }
    // Rải thêm một diện tích tuyết quanh x: bông đậu, hoặc cầu tan, vỡ.
    function dap(d, x, dien) {
      const giua = Math.max(0, Math.min(d.h.length - 1, Math.round(x / d.buoc))), a = Math.max(0, giua - 6), b = Math.min(d.h.length - 1, giua + 6);
      const nang = (i) => 1 + Math.cos(Math.PI * (i - giua) / 7);
      let tong = 0;
      for (let i = a; i <= b; i++) tong += nang(i);
      for (let i = a; i <= b; i++) d.h[i] += dien * nang(i) / tong / d.buoc;
      d.ban = true;
      truot(d, a, b);
    }
    // Cạo tuyết từ x1 tới x2, còn lại một lớp mỏng lổn nhổn; trả về diện tích gom được.
    function gom(d, x1, x2) {
      const a = Math.max(0, Math.ceil(Math.min(x1, x2) / d.buoc)), b = Math.min(d.h.length - 1, Math.floor(Math.max(x1, x2) / d.buoc));
      let dien = 0;
      for (let i = a; i <= b; i++) {
        const h = d.h[i], con = h > 4.5 ? 2 + (Math.random() < .2 ? 1.5 : Math.random() * .6) : Math.max(1.2, h * .7);
        if (h <= con) continue;
        dien += (h - con) * d.buoc;
        d.h[i] = con;
      }
      if (dien) {
        d.ban = true;
        truot(d, a, b);
      }
      return dien;
    }
    // Tuyết dày lên theo thời gian (không theo số bông, nên điện thoại không chậm hơn): gần đầy sau 2-3 phút.
    function boiDap(s) {
      for (const d of cacDun) {
        if (!d.rong) continue;
        const gio = gioThoi() / 14;
        for (let i = 0; i < d.h.length; i++) {
          const thieu = d.dich[i] - d.h[i];
          if (thieu < .05 || (s < 2 && Math.random() > .3)) continue;
          const them = thieu * (s < 2 ? Math.min(1, s / 18) : 1 - Math.exp(-s / 60)) * (1 + .2 * gio * (2 * i / d.h.length - 1));
          d.h[i] += them;
          if (them > .02) d.ban = true;
        }
        if (d.ban) truot(d, 0, d.h.length - 1);
      }
    }

    const hopDun = dun(hero.querySelector(".search-box"), "oTim"), dat = dun(hero, "dat");
    let anhDun = null, cacDun = [hopDun, dat];

    let hop = { x: 0, y: 0 }, khuat = [0, 0], chu = [], cuonY = scrollY; // khuat: banner che lớp rơi phía sau (toạ độ trang); chu: ô chữ trên banner

    // Chỉ đo khi khung đổi cỡ hoặc có nội dung mới, không đo trong mỗi khung hình.
    function doLai() {
      if (!bat) return;
      coLai(nen, goc.clientWidth, innerHeight);
      const r = hero.getBoundingClientRect(), o = hopDun.cha.getBoundingClientRect(), dongChu = hero.querySelector("#hero-line").getBoundingClientRect();
      khe = dongChu.height ? o.top - dongChu.bottom : 99;
      cu = true;
      khuat = r.width ? [r.top + scrollY, r.bottom + scrollY] : [0, 0];
      if (r.width && !hero.classList.contains("plain")) {
        chu = [...hero.querySelectorAll("h1, #hero-line, .hero-caps, .hero-nav")].map((el) => {
          const q = document.createRange();
          q.selectNodeContents(el);
          const b = q.getBoundingClientRect();
          return { left: b.left - r.left, right: b.right - r.left, top: b.top - r.top, bottom: b.bottom - r.top };
        });
        coLai(tren, r.width, r.height);
        hop = { x: o.left - r.left, y: o.top - r.top };
        doDun(hopDun);
        doDun(dat);
      }
      // Ảnh lớn của trang món được vẽ lại theo từng món.
      const anh = view.querySelector(".detail-photo .tilt");
      if (anh !== (anhDun?.cha ?? null)) {
        anhDun = anh && dun(anh, "anh");
        cacDun = [hopDun, dat, ...(anh ? [anhDun] : [])];
      }
      if (anhDun) doDun(anhDun);
      // Toạ độ trang của mặt đụn, để rê chuột không phải đọc bố cục.
      for (const d of cacDun) {
        const b = d.cha.getBoundingClientRect();
        d.x = b.left + scrollX;
        d.y = (d === dat ? b.bottom : b.top) + scrollY;
        if (!b.width) d.x = -1e6;
      }
    }

    // --- Cầu tuyết: mỗi quả là một canvas nhỏ đặt theo toạ độ trang ---
    let cau = [], cam = null, cho = null, khung = 0, truoc = 0, heroThay = false, matDo = [], san = 0, cuoiTrang = 0;
    const TINH = ".card:not(.detail-photo) .tilt, .shop-card, .shop-hero, footer"; // đụn vẽ bằng CSS
    // Cầu giữ đúng diện tích tuyết đã gom (dien); bán kính tính theo khối tròn nên lớn chậm.
    const tran = (d) => Math.min(rToiDa(), d === hopDun ? Math.max(R0, (khe + LUN) / 2) : d === dat ? 11 : 99); // ô tìm, đáy banner: không che chữ, nút phía trên
    const tinhR = (q, d) => (q.r = Math.max(q.r, Math.min(tran(d), Math.sqrt(R0 * R0 + q.dien / (6 * Math.PI)))));
    const lon = (q, dien, d) => {
      q.dien += dien;
      tinhR(q, d);
    };

    function veCau(q) {
      if (Math.abs(q.r - q.daVe) < .5) return;
      q.daVe = q.r;
      const c = q.el.firstChild, g = c.getContext("2d"), s = Math.ceil(q.r * 1.1) + 1, k = dpr(), n = q.meo.length;
      const diem = (i) => [Math.cos(i / n * 6.283) * q.r * q.meo[i % n], Math.sin(i / n * 6.283) * q.r * q.meo[i % n]];
      c.width = c.height = s * 2 * k;
      c.style.width = c.style.height = q.el.style.width = q.el.style.height = s * 2 + "px";
      q.s = s;
      g.setTransform(k, 0, 0, k, s * k, s * k);
      g.beginPath();
      for (let i = 0; i <= n; i++) {
        const [x, y] = diem(i), [x2, y2] = diem(i + 1);
        g.quadraticCurveTo(x, y, (x + x2) / 2, (y + y2) / 2);
      }
      g.fillStyle = "#F6F8F8";
      g.fill();
      g.fillStyle = g.createPattern(hatMin, "repeat"); // hạt dính theo quả nên lăn là thấy
      g.fill();
      g.lineWidth = .75;
      g.strokeStyle = "rgba(100,135,155,.4)";
      g.stroke();
    }
    const taoCau = (x, y) => {
      if (cau.length >= 4) bo(cau[0]);
      const el = document.body.appendChild(document.createElement("div"));
      el.className = "tuyet-cau";
      el.setAttribute("aria-hidden", "true");
      el.appendChild(document.createElement("canvas"));
      if (!cau.length) for (const loai of ["touchstart", "touchmove"]) document.addEventListener(loai, chan, { passive: false });
      const q = { el, x, y, s: 7, r: R0, dien: 0, co: 1, goc: 0, vx: 0, vy: 0, nghi: 0, daVe: 0, meo: Array.from({ length: 11 }, () => ngau(.9, 1.08)) };
      cau.push(q);
      return q;
    };
    const datCho = (q) => {
      veCau(q);
      q.el.style.transform = `translate(${q.x - q.s}px, ${q.y - q.s}px)`;
      q.el.firstChild.style.transform = `rotate(${q.goc}rad)`;
    };
    const bo = (q) => {
      q.el.remove();
      cau = cau.filter((c) => c !== q);
      if (ro?.q === q) ro = null;
      if (!cau.length) for (const loai of ["touchstart", "touchmove"]) document.removeEventListener(loai, chan);
    };
    const boHet = () => {
      tha();
      cau.forEach(bo);
    };
    function chan(e) {
      if (cam) e.preventDefault();
    }

    // Các mặt đỡ gần màn hình, toạ độ trang. Đo khi thả, cuộn, đổi cỡ.
    function doMat() {
      if (!cau.length) return;
      const them = (el, d, day) => {
        const r = el.getBoundingClientRect();
        if (r.width && r.bottom > -100 && r.top < innerHeight + 100) matDo.push({ l: r.left + scrollX, r: r.right + scrollX, y: (day ? r.bottom : r.top) + scrollY, d });
      };
      matDo = [];
      for (const d of cacDun) them(d.cha, d, d === dat);
      for (const el of document.querySelectorAll(TINH)) them(el);
      // Sàn: đáy màn hình (hoặc mép trên thanh Đặt thuê), không quá cuối trang.
      const mua = document.querySelector(".buy-bar");
      const thanh = mua?.offsetHeight && getComputedStyle(mua).position === "fixed";
      cuoiTrang = document.body.getBoundingClientRect().bottom + scrollY;
      san = Math.min(cuoiTrang - 4, scrollY + (thanh ? mua.getBoundingClientRect().top : innerHeight));
    }
    const tra = (m, x, dien) => m?.d && dap(m.d, x - m.l, dien);
    const matDuoi = (q) => matDo.find((k) => k.d && q.x >= k.l && q.x <= k.r && k.y >= q.y);

    // Vỡ thành vài hạt văng ra, tuyết trả về đụn bên dưới.
    function vo(q, m) {
      tra(m ?? matDuoi(q), q.x, q.dien);
      for (let i = 0; i < 10; i++) {
        const v = document.body.appendChild(document.createElement("i"));
        const x = Math.max(8, Math.min(goc.clientWidth - 8, q.x + ngau(-60, 60)));
        v.className = "tuyet-vun";
        v.animate([{ transform: `translate(${q.x}px, ${q.y}px)` }, { transform: `translate(${x}px, ${Math.min(cuoiTrang - 4, q.y + ngau(-10, q.r))}px)`, opacity: 0 }], { duration: 600, easing: "ease-out", fill: "forwards" }).onfinish = () => v.remove();
      }
      bo(q);
    }

    function lan(q, dt, day) {
      if (q === cam?.q || q === ro?.q) return;
      const cu = q.y + q.r, W = goc.clientWidth, xCu = q.x;
      q.vy += NANG * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      if (q.x < q.s || q.x > W - q.s) {
        if (Math.abs(q.vx) > VO_TUONG) return vo(q);
        q.x = Math.max(q.s, Math.min(W - q.s, q.x));
        q.vx *= -.35;
      }
      q.goc += q.vx * dt / q.r;
      // Cuộn qua khỏi quả cầu thì bỏ.
      if (q.y + q.r < scrollY - 60 || q.y - q.r > day + 80) {
        tra(matDuoi(q), q.x, q.dien);
        return bo(q);
      }
      let m = null, mat = day;
      for (const k of matDo) {
        const y = k.y - (k.d ? Math.max(0, cao(k.d, q.x - k.l) - LUN) : 0);
        if (q.x >= k.l && q.x <= k.r && cu <= k.y + 8 && y < mat) [m, mat] = [k, y]; // so với mép khung: gặp tuyết cao phía trước thì leo lên, không chui xuyên
      }
      if (q.y + q.r >= mat && q.vy >= 0) {
        if (q.vy > VO) return vo(q, m);
        q.y = mat - q.r;
        q.vy = q.vy > 90 ? -q.vy * .25 : 0;
        q.vx *= Math.exp(-(m?.d ? 2 : .7) * dt);
        if (Math.abs(q.vx) > 8) {
          q.nghi = 0;
          if (m?.d) lon(q, gom(m.d, xCu - m.l, q.x - m.l), m.d);
        } else {
          q.vx = 0;
          q.nghi += dt;
        }
        // Nằm yên thì tan dần, tuyết trả về chỗ đang đứng; trên ô tìm tan sớm cho khỏi che dòng chữ phía trên.
        if (q.nghi > (m?.d === hopDun ? 1.5 : 12)) {
          const nha = q.dien * Math.min(1, 3 * dt);
          q.dien -= nha;
          q.co -= 1.2 * dt;
          q.r = q.co * Math.min(tran(m?.d), Math.sqrt(R0 * R0 + q.dien / (6 * Math.PI)));
          if (q.co < .4) {
            tra(m, q.x, nha + q.dien);
            return bo(q);
          }
          tra(m, q.x, nha);
        }
      }
      datCho(q);
    }

    // --- Con trỏ ---
    // Đang trúng gì: quả cầu, đụn gạt được, hay đụn CSS (chỉ bằng chuột).
    function trung(e) {
      const chuot = e.pointerType === "mouse", du = chuot ? 8 : 14, x = e.clientX, y = e.clientY;
      // Dò đúng điểm chạm: e.target của cảm ứng có thể bị trình duyệt kéo sang ô nhập, nút gần đó.
      if (!bat || giam.matches || document.elementFromPoint(x, y)?.closest("a, button, input, select, textarea, label, form, table, dialog, [role=option], [popover]")) return null;
      const q = cau.findLast((c) => Math.hypot(x + scrollX - c.x, y + scrollY - c.y) <= c.r + du);
      if (q) return { q };
      for (const d of cacDun) {
        const r = d.c.getBoundingClientRect(), u = x - r.left;
        if (r.width && u >= -du && u <= r.width + du && y <= r.bottom + 2 && [-du, 0, du].some((k) => cao(d, u + k) > 1 && y >= r.bottom - d.duoi - cao(d, u + k) - du)) return {};
      }
      return chuot && dunTinh(x, y) ? {} : null;
    }
    // Đụn CSS nằm sát mép trên của phần tử.
    function dunTinh(x, y) {
      const el = document.elementFromPoint(x, y + 12)?.closest(TINH), dinh = el?.getBoundingClientRect().top;
      return el && y >= dinh - 16 && y <= dinh + 3 ? el : null;
    }
    // Gạt đụn CSS tại u (px từ mép trái): che một đoạn bằng mask, 20 giây sau đầy lại. Trả về diện tích mới gom được.
    function gatTinh(el, u) {
      const a = Math.max(0, u - 12), b = Math.min(el.offsetWidth, u + 12);
      const [tu, den] = el.gat ?? [a, a];
      el.gat = [Math.min(tu, a), Math.max(den, b)];
      el.dataset.gat = "";
      el.style.setProperty("--tu", el.gat[0] + "px");
      el.style.setProperty("--den", el.gat[1] + "px");
      clearTimeout(el.hen);
      el.hen = setTimeout(() => {
        el.gat = null;
        delete el.dataset.gat;
        el.style.removeProperty("--tu");
        el.style.removeProperty("--den");
      }, 20000);
      return (el.gat[1] - el.gat[0] - (den - tu)) * 6;
    }

    // Kéo quả theo con trỏ, gạt tuyết dọc đường đi.
    function keo(e) {
      const q = cam.q, p = { x: e.clientX, y: e.clientY, t: e.timeStamp }, tu = cam.vet.at(-1), nua = Math.max(8, q.r);
      const buoc = Math.max(1, Math.ceil(Math.hypot(p.x - tu.x, p.y - tu.y) / 6)), khungDun = cacDun.map((d) => [d, d.c.getBoundingClientRect()]);
      for (let i = 1; i <= buoc; i++) {
        const x = tu.x + (p.x - tu.x) * i / buoc, y = tu.y + (p.y - tu.y) * i / buoc;
        for (const [d, r] of khungDun) if (r.width && y > r.top - 20 && y < r.bottom + 16) lon(q, gom(d, x - r.left - nua, x - r.left + nua), d);
        const el = e.pointerType === "mouse" && dunTinh(x, y);
        if (el) lon(q, gatTinh(el, x - el.getBoundingClientRect().left));
      }
      for (const d of cacDun) if (d.ban) veDun(d);
      let y = p.y + scrollY;
      for (const [d, r] of khungDun) { // không chui xuống sau ô tìm, ảnh
        if (d !== dat && p.x > r.left && p.x < r.right && p.y > r.bottom - d.duoi - q.r && p.y < r.bottom + 24) y = r.bottom - d.duoi + scrollY - q.r;
      }
      const x = Math.max(q.s, Math.min(goc.clientWidth - q.s, p.x + scrollX));
      y = Math.min(y, cuoiTrang - q.s);
      q.goc += (x - q.x) / q.r;
      q.x = x;
      q.y = y;
      datCho(q);
      cam.vet.push(p);
      while (cam.vet.length > 2 && p.t - cam.vet[0].t > 90) cam.vet.shift();
    }

    function batDau(e) {
      const q = cho.q ?? taoCau(cho.x + scrollX, cho.y + scrollY);
      q.co = 1;
      cam = { q, id: cho.id, vet: [{ x: cho.x, y: cho.y, t: cho.t }] };
      doMat();
      goc.style.cursor = "grabbing";
      keo(e);
    }

    // Đang rê trên nút, ô nhập, danh sách gợi ý, thanh đầu trang (nằm đè lên đụn) thì coi như không có tuyết.
    const CHE = "a, button, input, select, textarea, label, table, dialog, [role=option], [popover], .pick-list, .site-header";
    // --- Rê chuột trên tuyết (không bấm): quả cầu nhỏ lăn theo, không chặn sự kiện nào ---
    let ro = null, re = null, cu = true, tinh = []; // re: vị trí rê chờ khung sau; cu: danh sách đụn CSS cần đo lại
    function thaRo() {
      if (!ro) return;
      Object.assign(ro.q, { vx: Math.max(-160, Math.min(160, ro.v * .6)), vy: 0, nghi: 0 });
      ro = null;
      doMat();
    }
    function diChuot(dt) {
      if (cam) return;
      if (re) {
        const { x, y } = re, d = cacDun.find((d) => d.rong && x >= d.x && x <= d.x + d.rong && y <= d.y + 3 && y >= d.y - cao(d, x - d.x) - 10);
        re = null;
        if (d && ro?.d !== d) {
          thaRo();
          // Quả nằm gần đó thì dùng lại.
          const q = cau.find((c) => Math.abs(c.x - x) < c.r + 16 && Math.abs(c.y + c.r - d.y + cao(d, c.x - d.x)) < 12) ?? taoCau(x, d.y - cao(d, x - d.x) - R0 + LUN);
          Object.assign(q, { co: 1, nghi: 0, vx: 0, vy: 0 });
          ro = { q, d, v: 0 };
          doMat();
        }
        if (d) ro.tx = x;
        else {
          thaRo();
          gatRe(x, y);
        }
      }
      if (!ro) return;
      const { q, d } = ro, truoc = q.x;
      const dich = Math.max(d.x + q.r, Math.min(d.x + d.rong - q.r, ro.tx));
      q.x += (dich - q.x) * Math.min(1, dt * 110 / q.r); // quả càng to càng ì
      const di = q.x - truoc;
      if (Math.abs(di) > .05) lon(q, gom(d, truoc - d.x, q.x - d.x + Math.sign(di) * q.r), d);
      ro.v = dt ? di / dt : 0;
      q.goc += di / q.r;
      q.y = d.y - cao(d, q.x - d.x) - q.r + LUN;
      if (d.ban) veDun(d);
      datCho(q);
    }
    // Đụn CSS trên thẻ, chân trang: rê qua chỉ gạt nhẹ, không vo cầu.
    function gatRe(x, y) {
      if (cu) {
        cu = false;
        tinh = [...document.querySelectorAll(TINH)].map((el) => {
          const r = el.getBoundingClientRect();
          return { el, l: r.left + scrollX, r: r.right + scrollX, t: r.top + scrollY };
        });
      }
      const k = tinh.find((k) => x >= k.l && x <= k.r && y >= k.t - 14 && y <= k.t + 2);
      if (k) gatTinh(k.el, x - k.l);
    }

    function tha(e) {
      cho = null;
      goc.classList.remove("dang-keo");
      if (!cam) return;
      const { q, vet } = cam, dau = vet[0], cuoi = vet.at(-1);
      // Dừng tay rồi mới thả thì không ném.
      const s = e?.type === "pointerup" && e.timeStamp - cuoi.t < 80 ? Math.max(16, cuoi.t - dau.t) / 1000 : Infinity;
      const kep = (v) => Math.max(-NEM_TOI_DA, Math.min(NEM_TOI_DA, v));
      Object.assign(q, { vx: kep((cuoi.x - dau.x) / s), vy: kep((cuoi.y - dau.y) / s), nghi: 0 });
      cam = null;
      goc.style.cursor = "";
      doMat();
    }

    document.addEventListener("pointerdown", (e) => {
      re = null; // rê đang chờ khung sau: đã bấm thì bỏ, kẻo sinh thêm một quả
      if (!e.isPrimary || e.button !== 0 || cam) return;
      const dich = trung(e);
      if (!dich) return;
      if (ro && ro.q === dich.q) ro = null;
      cho = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, q: dich.q };
      goc.classList.add("dang-keo");
      if (e.pointerType === "mouse") e.preventDefault(); // không bôi đen chữ
      if (dich.q) batDau(e);
    });
    document.addEventListener("pointermove", (e) => {
      if (cam) return e.pointerId === cam.id && keo(e);
      if (cho && e.pointerId === cho.id) {
        const dx = Math.abs(e.clientX - cho.x), dy = Math.abs(e.clientY - cho.y);
        if (dx + dy < 4) return;
        // Cảm ứng: vuốt dọc là cuộn trang, chỉ vuốt ngang trên tuyết mới vo cầu.
        if (e.pointerType !== "mouse" && dy > dx) return tha();
        return batDau(e);
      }
      // Chỉ ghi vị trí; xử lý một lần ở khung vẽ. Cảm ứng không có rê.
      if (khung && e.pointerType === "mouse" && !e.buttons) re = e.target.closest(CHE) ? { x: -1e9, y: 0 } : { x: e.pageX, y: e.pageY };
    });
    // Pha capture: đang vo cầu thì không thành vuốt đổi slide.
    document.addEventListener("pointerup", (e) => {
      if (cam && e.pointerId === cam.id) e.stopPropagation();
      if (e.pointerId === (cam || cho)?.id) tha(e);
    }, true);
    document.addEventListener("pointercancel", (e) => e.pointerId === (cam || cho)?.id && tha(e));
    goc.addEventListener("pointerleave", thaRo);
    document.addEventListener("scroll", () => {
      cu = true;
      re = null;
      thaRo();
    }, { capture: true, passive: true });
    addEventListener("scroll", () => {
      cuonY = scrollY;
      if (!manRong.matches) nghiDen = performance.now() + 150; // điện thoại: đang cuộn thì bông đứng yên
      if (cau.length) henMat ||= requestAnimationFrame(() => {
        henMat = 0;
        doMat();
      });
    }, { passive: true });
    for (const loai of ["pointerdown", "keydown"]) addEventListener(loai, () => (nghiDen = performance.now() + 150), { capture: true, passive: true });
    addEventListener("hashchange", boHet);

    // --- Vòng vẽ: chỉ chạy khi đang bật, tab đang mở, không có hộp thoại, được phép chuyển động ---
    // Bông vẽ khoảng 30 khung/giây, đụn 4 lần/giây; chỉ vẽ đủ khung khi đang cầm hoặc có cầu lăn.
    let dunLuc = performance.now(), bongLuc = 0, nghiDen = 0;
    function chay(t) {
      khung = requestAnimationFrame(chay);
      if (!cam && !ro && !re && !cau.some((q) => q.vx || q.vy) && (t - truoc < 30 || t < nghiDen)) return;
      const dt = Math.min(.05, (t - truoc) / 1000 || 0);
      truoc = t;
      diChuot(dt);
      if (t - bongLuc >= 30 && (cam || t >= nghiDen)) veBong(t);
      if (t - dunLuc >= 250) {
        boiDap(Math.min(1, (t - dunLuc) / 1000)); // chặn: tab ẩn, hộp thoại lâu rồi quay lại thì đụn không nhảy
        dunLuc = t;
        for (const d of cacDun) if (d.ban && (heroThay || d === anhDun)) veDun(d);
      }
      for (const q of [...cau]) lan(q, dt, san);
    }

    function veBong(t) {
      const dtb = Math.min(.05, (t - bongLuc) / 1000);
      bongLuc = t;
      tg += dtb;
      // Banner che kín màn hình thì khỏi vẽ lớp sau.
      const che = khuat[0] - cuonY <= 70 && khuat[1] - cuonY >= nen.H;
      if (!che) roi(nen, dtb, hat[1]);
      else if (!nen.che) nen.g.clearRect(0, 0, nen.W, nen.H);
      nen.che = che;
      if (heroThay && tren.W) {
        roi(tren, dtb, hat[toiNen() ? 0 : 1], (b, x, truocY) => {
          const u = x - hop.x, dinh = hop.y - cao(hopDun, u);
          if (b.dauDuoc && u >= 0 && u <= hopDun.rong && truocY < dinh && b.y >= dinh) {
            if (cao(hopDun, u) < hopDun.day) dap(hopDun, u, 2);
            return true;
          }
          if (b.y < tren.H - cao(dat, x)) return false;
          if (cao(dat, x) < dat.day) dap(dat, x, 2);
          return true;
        });
      }
    }

    // Đo gộp lại lúc trình duyệt rảnh, không đọc bố cục ngay trong lúc khách bấm.
    let henDo = 0, henMat = 0;
    const doSau = () => (henDo ||= ranh(() => {
      henDo = 0;
      doLai();
      doMat();
    }));

    function dong() {
      goc.classList.toggle("mua-tuyet", bat);
      nut.setAttribute("aria-pressed", bat);
      if (!bat || giam.matches) boHet();
      const duoc = bat && !document.hidden && !giam.matches && !document.querySelector("dialog[open]");
      if (duoc && !khung) {
        truoc = performance.now();
        khung = requestAnimationFrame(chay);
      } else if (!duoc) {
        tha();
        thaRo();
        re = null;
        cancelAnimationFrame(khung);
        khung = 0;
        // Đứng yên: chỉ còn đụn tuyết.
        for (const l of [nen, tren]) l.g.clearRect(0, 0, l.W, l.H);
      }
      doSau();
    }

    nut.addEventListener("click", () => {
      bat = !bat;
      try { localStorage.setItem(KHOA, bat ? "1" : "0"); } catch {}
      dong();
    });
    const doi = new ResizeObserver(doSau);
    for (const el of [hero, hero.querySelector(".hero-text"), view, document.body]) doi.observe(el);
    new IntersectionObserver(([e]) => (heroThay = e.isIntersecting)).observe(hero);
    // Lớp của banner đổi theo từng slide: chỉ đo lại khi chuyển sang (hoặc khỏi) banner trơn.
    let tron = hero.classList.contains("plain"), toi = toiNen();
    new MutationObserver(() => {
      if (tron !== (tron = hero.classList.contains("plain"))) doSau();
      if (toi !== (toi = toiNen())) for (const d of cacDun) veDun(d);
    }).observe(hero, { attributeFilter: ["class"] });
    new MutationObserver(() => ((cu = true), doSau())).observe(view, { childList: true });
    const hopThoai = new MutationObserver(dong);
    for (const el of document.querySelectorAll("dialog")) hopThoai.observe(el, { attributeFilter: ["open"] });
    document.addEventListener("visibilitychange", dong);
    giam.addEventListener("change", dong);
    addEventListener("resize", dong);
    document.fonts.ready.then(doSau); // chữ đổi font thì đo lại ô chữ
    // Móc cho bộ kiểm, khách không đặt cờ __kiemTuyet nên không có.
    if (window.__kiemTuyet) nen.c.tuyet = { nen, tren, dun: () => cacDun, cau: () => cau, ro: () => ro?.q, gio: gioThoi, boiDap, buoc: (dt) => ((tg += dt), roi(nen, dt, hat[1])) };
    dong();
  }
}
