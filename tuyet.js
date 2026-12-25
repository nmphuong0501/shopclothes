// Tuyết Giáng sinh cho các trang của khách (index.html): tuyết rơi, tuyết đọng, vo cầu tuyết lăn được và nút bật tắt.
// Đoạn script nhỏ trong index.html xét mùa (ngày mùa chỉnh ở đó) rồi mới tải file này; ngoài mùa không tải.
// Tuyết đọng trên thẻ món, thẻ shop, chân trang, mép trên banner là CSS trong style.css; ở đây chỉ vẽ những đụn gạt được.
{
  // --- Cấu hình ---
  const DAY_TOI_DA = { oTim: 16, datRong: 16, datHep: 13, anh: 14 }; // tuyết đọng cao nhất (px): ô tìm, đáy banner, ảnh món
  const KHOA = "tdc-tuyet";
  const ranh = (f) => (self.requestIdleCallback ? requestIdleCallback(f, { timeout: 500 }) : setTimeout(f, 100));
  // Chờ danh sách hiện rồi mới dựng tuyết, lúc trình duyệt rảnh (chờ tối đa khoảng 6 giây).
  const cho = (lan) => (lan > 40 || document.querySelector("#items .card, #shops .shop-card, #view > *")
    ? ranh(() => lamTuyet(document.documentElement.classList.contains("mua-tuyet"))) : setTimeout(cho, 150, lan + 1));
  cho(0);

  // Tuyết rơi 3D bằng WebGL: mỗi bông là một chấm (point sprite), mọi chuyển động tính trong vertex shader
  // từ số ngẫu nhiên của bông + giờ, JS mỗi khung chỉ đặt vài uniform rồi một lệnh vẽ.
  // Trả về null khi máy không có WebGL (trang chỉ không có bông rơi).
  function taoTuyetRoi(canvas) {
    // Máy không có GPU (WebGL chạy bằng CPU thì nặng hơn cả bản 2D) coi như không có. Bộ kiểm chạy không GPU đặt __kiemTuyet.
    const gl = canvas.getContext("webgl", { antialias: false, depth: false, failIfMajorPerformanceCaveat: !window.__kiemTuyet });
    if (!gl) return null;
    const T = 1024, TOI_DA = 1600; // giờ quay vòng (s): mọi chu kỳ trong shader chia hết T nên không giật; số bông trong bộ đệm
    const VS = `
      attribute vec4 a, b; // a: x, pha rơi, độ sâu, hạt giống; b: cỡ, tốc độ, pha lắc, linh tinh (đều 0..1)
      uniform vec4 khung; // rộng, cao, chu kỳ dọc (px CSS), dpr
      uniform vec4 luc;   // giờ trong vòng T, quãng gió đã thổi (px), vị trí cuộn, nền sáng
      varying vec4 v;     // bán kính (px máy), cạnh ô (px máy), mép trong, độ rõ
      varying vec4 h;     // cos, sin góc xoay, hai pha méo
      varying float xa;
      const float T = ${T}.0, TAU = 6.2831853, LE = 24.0;
      float nhip(float n) { return TAU * floor(n) * luc.x / T; } // n vòng trọn trong T giây
      void main() {
        float z = a.z < 0.045 ? 1.0 + a.z * 7.0 : pow(mix(1.0, 49.0, (a.z - 0.045) / 0.955), 0.5); // 4,5% sát ống kính, còn lại xa nhiều hơn gần; z = 1..7
        float gan = 1.0 - smoothstep(1.4, 3.0, z), xaRa = smoothstep(2.8, 6.0, z);
        // Nền sáng to hơn. Bông gần nhất tới ~19px trên máy tính, 12px trên điện thoại.
        float d = min(khung.x < 600.0 ? 12.0 : 19.0, (1.0 + 0.7 * gan) * 11.0 * mix(0.8, 1.3, b.x) / z * (1.0 + 0.45 * luc.w));
        float toc = 140.0 / z * mix(0.85, 1.15, b.y);
        float k = max(1.0, floor(toc * T / khung.z + 0.5)); // số lần rơi trọn trong T
        float p = a.y + luc.x * k / T - luc.z * 0.15 / (z * khung.z); // cuộn: gần dời nhiều hơn xa
        float f = fract(p), lan = floor(mod(floor(p) + 0.5, k)); // +0.5: GPU chia lẻ, mod(k, k) có thể ra k
        float rong = khung.x + 2.0 * LE;
        float x = fract(a.x + lan * 0.618034) * rong           // mỗi lượt rơi một chỗ khác
          + (a.w - 0.5) * 0.3 * f * khung.z / z                 // mỗi bông xiên một kiểu
          + luc.y * 3.0 / z
          + (6.0 + 22.0 * b.w) / z * sin(nhip(T / mix(3.0, 8.0, b.z)) + a.w * TAU)
          + 5.0 / z * sin(nhip(T / mix(1.6, 3.0, b.w)) + b.z * TAU);
        x = mod(x, rong) - LE;
        float y = f * khung.z - LE;
        gl_Position = vec4(x / khung.x * 2.0 - 1.0, 1.0 - y / khung.y * 2.0, 0.0, 1.0);
        float px = d * khung.w, o = px * 1.15 + 2.0; // chừa lề cho mép mềm và chỗ méo
        gl_PointSize = o;
        float ro = mix(mix(1.0, 0.7, xaRa), 0.55, gan);
        ro = mix(ro, mix(1.0, 0.85, gan), luc.w);
        ro *= 0.9 + 0.1 * sin(nhip(T / mix(2.5, 6.0, a.w)) + b.w * TAU);
        // Trình duyệt bỏ cả chấm khi tâm ra ngoài khung: mờ dần sát mép để không tắt phụt.
        ro *= smoothstep(0.0, d * 0.7 + 1.0, min(min(x, khung.x - x), min(y, khung.y - y)));
        v = vec4(px * 0.5, o, mix(mix(0.25, 0.75, luc.w), 0.12, gan), ro); // gần: nhoè ngoài nét, không có viền cứng
        float g = a.w * TAU + (b.y < 0.5 ? -1.0 : 1.0) * nhip(T / mix(4.0, 11.0, b.x));
        h = vec4(cos(g), sin(g), b.z * TAU, a.w * 40.0);
        xa = smoothstep(2.0, 5.0, z);
      }`;
    const FS = `
      precision mediump float;
      varying vec4 v, h;
      varying float xa;
      uniform float nenSang;
      void main() {
        vec2 m = (gl_PointCoord - 0.5) * v.y / v.x; // toạ độ theo bán kính bông
        vec2 q = vec2(h.x * m.x - h.y * m.y, h.y * m.x + h.x * m.y);
        float goc = atan(q.y, q.x + 0.0001);
        float r = length(q * vec2(1.0, 1.18)) * (0.96 + 0.09 * sin(2.0 * goc + h.z) + 0.05 * sin(3.0 * goc + h.w));
        float e = 1.0 / v.x; // một px máy
        float al = (1.0 - smoothstep(min(v.z, 1.0 - e * 1.4), 1.0 + e * 0.6, r)) * v.w;
        // Nền sáng: thân trắng, viền dưới bóng lạnh rất nhạt (đậm nhất #C9DCE2) để còn thấy mà không thành bụi.
        float bong = nenSang * max(0.95 * smoothstep(-0.05, 0.8, m.y), xa * 0.5);
        vec3 mau = mix(vec3(1.0), vec3(0.788, 0.863, 0.886), bong);
        gl_FragColor = vec4(mau * al, al);
      }`;

    const so = new Float32Array(TOI_DA * 8).map(Math.random);
    let U, mat = false, W = 0, H = 0, P = 0, n = 0, thay = 0, truoc = null, gioX = 0;
    function dung() {
      const pr = gl.createProgram();
      for (const [loai, ma] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
        const s = gl.createShader(loai);
        gl.shaderSource(s, ma);
        gl.compileShader(s);
        gl.attachShader(pr, s);
      }
      gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return false;
      gl.useProgram(pr);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, so, gl.STATIC_DRAW);
      ["a", "b"].forEach((ten, i) => {
        const at = gl.getAttribLocation(pr, ten);
        gl.enableVertexAttribArray(at);
        gl.vertexAttribPointer(at, 4, gl.FLOAT, false, 32, i * 16);
      });
      U = Object.fromEntries(["khung", "luc", "nenSang"].map((t) => [t, gl.getUniformLocation(pr, t)]));
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // màu đã nhân alpha
      return true;
    }
    if (!dung()) return null;

    // tg: giờ riêng của tuyết (giây). gio: vận tốc gió (cỡ ±14), cộng dồn thành quãng đường nên gió đổi không giật.
    // phan: phần số bông được vẽ (máy chậm thì 0.5).
    function ve(tg, { cuonY, gio, sang, phan = 1 }) {
      if (mat || !W) return;
      const dt = truoc === null ? 0 : Math.max(0, Math.min(.05, tg - truoc));
      truoc = tg;
      gioX += gio * dt;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform4f(U.khung, W, H, P, canvas.width / W);
      gl.uniform4f(U.luc, tg % T, gioX, cuonY, sang ? 1 : 0);
      gl.uniform1f(U.nenSang, sang ? 1 : 0);
      gl.drawArrays(gl.POINTS, 0, Math.round(n * phan));
    }
    function co(w, h) {
      if (!w || !h) return;
      const k = Math.min(devicePixelRatio || 1, 2), cw = Math.round(w * k), ch = Math.round(h * k);
      if (w === W && h === H && cw === canvas.width && ch === canvas.height) return;
      const doiRong = w !== W;
      W = w;
      H = h;
      canvas.width = cw;
      canvas.height = ch;
      // Lớp banner co theo CSS (100%): đặt px cứng thì thu cửa sổ, xoay máy sẽ tràn ngang tới lúc đo lại.
      if (canvas.className === "tuyet-nen") Object.assign(canvas.style, { width: w + "px", height: h + "px" });
      // Chu kỳ dọc lấy theo chiều cao màn hình: thanh địa chỉ co giãn, kéo cửa sổ thì bông không nhảy chỗ.
      P = Math.max(P, Math.max(screen.height, h) + 48);
      // 220 bông cho 1280x900, điện thoại 390x844 khoảng 65, tối đa 420 trong tầm nhìn.
      // Chỉ đổi chiều cao thì giữ nguyên số bông, không để bông hiện/mất giữa màn hình.
      if (doiRong) {
        thay = Math.min(420, Math.round(220 * (w * h / 1152000) ** .64 * (w < 600 ? .66 : 1)));
        n = Math.min(TOI_DA, Math.round(thay * P / h * (w + 48) / w));
      }
    }
    canvas.addEventListener("webglcontextlost", (e) => (e.preventDefault(), (mat = true)));
    canvas.addEventListener("webglcontextrestored", () => (mat = !dung()));
    const xoa = () => mat || gl.clear(gl.COLOR_BUFFER_BIT);
    return { co, ve, xoa, dem: () => thay };
  }

  function lamTuyet(bat) {
    const COT = 4, DOC = .73; // bề rộng một cột tuyết đọng (px); độ dốc tối đa (tan 36°), dốc hơn thì tuyết trượt
    const R0 = 5.5, LUN = 3; // bán kính cầu lúc mới vo; cầu lún vào lớp tuyết
    const NANG = 1400, VO = 1300, VO_TUONG = 800, NEM_TOI_DA = 2000; // rơi (px/s²); tốc độ va thì vỡ; tốc độ ném tối đa
    const goc = document.documentElement, hero = document.querySelector(".hero"), view = document.querySelector("#view");
    const giam = matchMedia("(prefers-reduced-motion: reduce)"), manRong = matchMedia("(min-width: 600px)");
    const ngau = (a, b) => a + Math.random() * (b - a);
    const rToiDa = () => (manRong.matches ? 13 : 11);

    document.querySelector(".site-header nav").insertAdjacentHTML("afterbegin", `<button type="button" class="tuyet-nut" aria-label="Tuyết rơi"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9.5 3.5 12 6l2.5-2.5M9.5 20.5 12 18l2.5 2.5M3 10.5l3.4-.9-.9-3.4M21 13.5l-3.4.9.9 3.4M5.5 17.8l.9-3.4L3 13.5M18.5 6.2l-.9 3.4 3.4.9"/><path class="gach" d="M4 3l16 18"/></svg></button>`);
    const nut = document.querySelector(".tuyet-nut");

    // --- Tuyết rơi: một lớp sau nội dung cho cả trang, một lớp trên ảnh banner, dưới chữ và ô tìm ---
    let tg = 0; // giờ riêng của tuyết: tab ẩn thì đứng nên quay lại không nhảy
    const gioThoi = () => 14 * (.6 * Math.sin(tg * .37) + .4 * Math.sin(tg * .56 + 2)); // một làn gió chung, đổi chậm
    const dpr = () => Math.min(devicePixelRatio || 1, 2);
    const veLen = (cha, ten) => {
      const c = cha.appendChild(document.createElement("canvas"));
      c.className = ten;
      c.setAttribute("aria-hidden", "true");
      return c;
    };
    const cNen = veLen(document.body, "tuyet-nen"), cTren = veLen(hero, "tuyet");
    hero.querySelector(".hero-stage").after(cTren); // trên ảnh; chữ, ô tìm, chú thích, nút chuyển ảnh nằm trên bông
    let nen, tren; // lớp WebGL: undefined = chưa dựng, null = máy không có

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
      d.toiDa = d.dich.map((t) => t + Math.min(1.5, (day - t) / 2)); // trần từng cột, kể cả tuyết trả về; vẫn gợn sóng, không bằng đầu
      d.h = d.dich.map((t, i) => Math.min(d.toiDa[i], cu ? cu[Math.floor(i * cu.length / n)] : Math.min(t, giam.matches ? t * .85 : ngau(6, 7))));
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
      if (d.the) return x >= 0 && x <= d.rong ? 5 : 0; // đụn CSS: coi như một lớp phẳng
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
    // Rải thêm một diện tích tuyết quanh x (bông đậu, cầu tan, vỡ): cột nào còn chỗ thì nhận, đầy thì lan dần ra hai bên, hết chỗ thì bỏ.
    function dap(d, x, dien, nua = 6) {
      const cuoi = d.h.length - 1, giua = Math.max(0, Math.min(cuoi, Math.round(x / d.buoc)));
      let a, b;
      for (; ; nua *= 2) {
        a = Math.max(0, giua - nua);
        b = Math.min(cuoi, giua + nua);
        const phan = [];
        let tong = 0;
        for (let i = a; i <= b; i++) tong += phan[i] = (1 + Math.cos(Math.PI * (i - giua) / (nua + 1))) / 2 * Math.max(0, d.toiDa[i] - d.h[i]);
        const f = tong && Math.min(1, dien / d.buoc / tong);
        for (let i = a; i <= b; i++) d.h[i] += f * phan[i];
        dien -= f * tong * d.buoc;
        if (dien < .01 || (!a && b === cuoi)) break;
      }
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
          const du = d.h[i] - d.toiDa[i]; // lỡ cao quá trần thì xẹp dần trong vài giây
          if (du > .01) {
            d.h[i] -= du * Math.min(1, s / 2);
            d.ban = true;
          }
          const thieu = d.dich[i] - d.h[i];
          if (thieu < .05 || (s < 2 && Math.random() > .3)) continue;
          const them = thieu * (s < 2 ? Math.min(1, s / 18) : 1 - Math.exp(-s / 60)) * (1 + .2 * gio * (2 * i / d.h.length - 1));
          d.h[i] = Math.min(d.toiDa[i], d.h[i] + them);
          if (them > .02) d.ban = true;
        }
        if (d.ban) truot(d, 0, d.h.length - 1);
      }
    }

    const hopDun = dun(hero.querySelector(".search-box"), "oTim"), dat = dun(hero, "dat");
    let anhDun = null, cacDun = [hopDun, dat];

    let khuat = [0, 0], cuonY = scrollY, rongTrang = goc.clientWidth, caoMan = innerHeight; // khuat: banner che lớp rơi phía sau (toạ độ trang)

    // Chỉ đo khi khung đổi cỡ hoặc có nội dung mới, không đo trong mỗi khung hình.
    function doLai() {
      if (!bat) return;
      rongTrang = goc.clientWidth;
      caoMan = innerHeight;
      if (nen === undefined && !giam.matches) [nen, tren] = [taoTuyetRoi(cNen), taoTuyetRoi(cTren)]; // chỉ dựng một lần, lúc rảnh
      nen?.co(rongTrang, caoMan);
      const r = hero.getBoundingClientRect(), o = hopDun.cha.getBoundingClientRect(), dongChu = hero.querySelector("#hero-line").getBoundingClientRect();
      khe = dongChu.height ? o.top - dongChu.bottom : 99;
      cu = true;
      khuat = r.width ? [r.top + scrollY, r.bottom + scrollY] : [0, 0];
      if (r.width && !hero.classList.contains("plain")) {
        tren?.co(r.width, r.height);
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
    let cau = [], cam = null, cho = null, khung = 0, heroThay = false, matDo = [], san = 0, cuoiTrang = 0;
    const TINH = ".card:not(.detail-photo) .tilt, .shop-card, .shop-hero, .order, footer"; // đụn vẽ bằng CSS
    // Mép có tuyết của một đụn CSS; đơn thuê chỉ phủ tuyết trên ảnh nhỏ góc trái (style.css).
    const mepTinh = (el) => {
      const r = el.getBoundingClientRect(), don = el.matches(".order");
      return { left: r.left, right: don ? r.left + 72 : r.right, top: don ? r.top + 14 : r.top, bottom: r.bottom, width: don && r.width ? 72 : r.width };
    };
    let tuong = { t: 0, b: -1 }; // tường cho quả bị ném: dưới thanh đầu trang, đáy banner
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
        const r = d ? el.getBoundingClientRect() : mepTinh(el);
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
      const b = hero.getBoundingClientRect();
      tuong = { t: scrollY + Math.max(0, document.querySelector(".site-header").getBoundingClientRect().bottom), b: b.height ? b.bottom + scrollY : -1 };
    }
    const tra = (m, x, dien) => m?.d && dap(m.d, x - m.l, dien, 10); // trải rộng cỡ ba quả cầu
    const matDuoi = (q) => matDo.find((k) => k.d && q.x >= k.l && q.x <= k.r && k.y >= q.y);

    // Vỡ thành vài hạt văng ra, tuyết trả về đụn bên dưới. n: hướng ra khỏi mép vừa đập phải (quả bị ném).
    function vo(q, m, n) {
      tra(m ?? matDuoi(q), q.x, q.dien);
      if (n) manhVang(q, n);
      else for (let i = 0; i < 10; i++) {
        const v = document.body.appendChild(document.createElement("i"));
        const x = Math.max(8, Math.min(goc.clientWidth - 8, q.x + ngau(-60, 60)));
        v.className = "tuyet-vun";
        v.animate([{ transform: `translate(${q.x}px, ${q.y}px)` }, { transform: `translate(${x}px, ${Math.min(cuoiTrang - 4, q.y + ngau(-10, q.r))}px)`, opacity: 0 }], { duration: 600, easing: "ease-out", fill: "forwards" }).onfinish = () => v.remove();
      }
      bo(q);
    }
    // Đập mép: mảnh đủ cỡ toé hình quạt quanh hướng phản xạ, bay cong theo trọng lực.
    function manhVang(q, [nx, ny]) {
      const W = goc.clientWidth, co = q.r / 11, cx = nx ? (nx > 0 ? 0 : W) : q.x, cy = q.cham ?? q.y;
      const doc = q.vx * nx + q.vy * ny, px = q.vx - 2 * doc * nx, py = q.vy - 2 * doc * ny, dai = Math.hypot(px, py) || 1;
      const huong = Math.atan2(py / dai + ny, px / dai + nx); // nửa đường giữa hướng phản xạ và pháp tuyến
      // Giữ mảnh trong trang: không tạo thanh cuộn.
      const tai = (x, y, w, h) => `translate(${Math.max(2, Math.min(W - w - 1, x - w / 2)) + 3}px, ${Math.min(cuoiTrang - h - 2, y - h / 2) + 3}px)`;
      const nem = (w, h, khung, lau, bo) => {
        const v = document.body.appendChild(document.createElement("i"));
        v.className = "tuyet-vun";
        v.setAttribute("aria-hidden", "true");
        Object.assign(v.style, { width: w + "px", height: h + "px", borderRadius: bo });
        v.animate(khung, { duration: lau, fill: "forwards" }).onfinish = () => v.remove();
        return v;
      };
      for (let i = 0, so = Math.floor(ngau(14, 19)); i < so; i++) {
        const s = Math.max(2, Math.min(7, ngau(2, 7) * co)), a = huong + ngau(-.9, .9), v = ngau(120, 320), lau = ngau(600, 900), quay = ngau(-4, 4);
        let vx = Math.cos(a) * v, vy = Math.sin(a) * v;
        const vao = vx * nx + vy * ny;
        if (vao < 40) [vx, vy] = [vx + nx * (40 - vao), vy + ny * (40 - vao)]; // không bay ngược vào tường
        nem(s, s, [0, 1, 2, 3].map((k) => {
          const t = lau / 1000 * k / 3;
          return { transform: `${tai(cx + vx * t, cy + vy * t + 250 * t * t, s, s)} rotate(${quay * t}rad)`, opacity: k < 2 ? 1 : k < 3 ? .8 : 0 };
        }), lau, `${ngau(25, 60)}% ${ngau(25, 60)}% ${ngau(25, 60)}% ${ngau(25, 60)}%`);
      }
    }
    // Quả bị ném đập mép đủ mạnh thì vỡ, nhẹ thì nảy. Mép: hai bên màn hình, dưới thanh đầu trang; đáy banner (ném trong banner) hoặc sàn.
    function dapTuong(q, day) {
      const W = goc.clientWidth, banner = q.trong && tuong.b > 0 && tuong.b - cao(dat, q.x - dat.x) < day;
      const duoi = banner ? tuong.b - cao(dat, q.x - dat.x) : day;
      const n = q.x <= q.s && -q.vx > 300 ? [1, 0] : q.x >= W - q.s && q.vx > 300 ? [-1, 0]
        : q.y - q.r <= tuong.t && -q.vy > 300 ? [0, 1] : q.y + q.r >= duoi && q.vy > 600 ? [0, -1] : null;
      if (!n) {
        if (q.y - q.r < tuong.t && q.vy < 0) [q.y, q.vy] = [tuong.t + q.r, -q.vy * .35];
        return false;
      }
      q.x = Math.max(q.r, Math.min(W - q.r, q.x));
      q.cham = n[1] ? (n[1] > 0 ? tuong.t : duoi) : Math.max(tuong.t + 4, Math.min(duoi - 4, q.y));
      if (n[1]) q.y = q.cham + n[1] * q.r;
      vo(q, null, n);
      return true;
    }

    function lan(q, dt, day) {
      if (q === cam?.q || q === ro?.q) return;
      const cu = q.y + q.r, W = goc.clientWidth, xCu = q.x;
      q.vy += NANG * dt;
      if (q.nhe) q.vy = Math.min(q.vy, VO * .9);
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      if (q.nem && dapTuong(q, day)) return;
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
          if (!q.vy) q.nem = false; // đã nằm yên
          q.nghi += dt;
        }
        // Nằm yên thì tan dần, tuyết trả về chỗ đang đứng; trên ô tìm tan sớm cho khỏi che dòng chữ phía trên.
        if (q.nghi > (m?.d === hopDun ? 1.5 : 12)) {
          const nha = q.dien * Math.min(1, 3 * dt);
          q.dien -= nha;
          q.co -= 1.2 * dt;
          q.r = q.co * (q.to ?? Math.min(tran(m?.d), Math.sqrt(R0 * R0 + q.dien / (6 * Math.PI)))); // quả đã nhập (to) co từ cỡ của nó
          if (q.co < .4) {
            tra(m, q.x, nha + q.dien);
            return bo(q);
          }
          tra(m, q.x, nha);
        }
      }
      datCho(q);
    }

    // Hai quả chạm nhau thì nhập làm một: tuyết gom được cộng lại, cỡ theo khối tròn, quả đang cầm hay rê thì ở lại.
    // Mỗi khung nhập một cặp, ba quả liền nhau thì khung sau nhập tiếp.
    function gop() {
      const giu = cam?.q ?? ro?.q, toiDa = manRong.matches ? 34 : 24;
      const van = (q) => (q === cam?.q ? [0, 0] : q === ro?.q ? [ro.v, 0] : [q.vx, q.vy]);
      const kep = (q, x) => Math.max(q.s, Math.min(rongTrang - q.s, x));
      for (let i = 0; i < cau.length; i++) for (let j = i + 1; j < cau.length; j++) {
        let a = cau[i], b = cau[j];
        if (Math.hypot(a.x - b.x, a.y - b.y) > a.r + b.r) continue;
        if (b === giu || (a !== giu && b.r > a.r)) [a, b] = [b, a]; // a ở lại
        const huong = Math.sign(b.x - a.x) || 1, [ax, ay] = van(a), [bx, by] = van(b);
        // Quả bị ném đập mạnh vào quả khác thì vỡ như đập tường.
        if ((a.nem || b.nem) && Math.hypot(ax - bx, ay - by) > 300) {
          const q = a.nem ? a : b;
          q.cham = q.y;
          return vo(q, null, [0, -1]);
        }
        if (a.r > toiDa - 1 && b.r > toiDa - 1) { // cả hai đã to hết cỡ: đẩy nhau ra, không chồng
          const cach = a.r + b.r + 1;
          b.x = kep(b, a.x + huong * cach);
          if (a !== giu && Math.abs(b.x - a.x) < cach - 1) datCho(Object.assign(a, { x: kep(a, b.x - huong * cach) }));
          datCho(b);
          continue;
        }
        const ma = a.r * a.r, mb = b.r * b.r, tb = (u, v) => (ma * u + mb * v) / (ma + mb);
        const R = Math.min(toiDa, Math.sqrt(ma + mb)), du = (a.dien + b.dien) * Math.max(0, 1 - R * R / (ma + mb));
        const x0 = a.x, y0 = a.y, r0 = a.r;
        a.dien += b.dien - du;
        Object.assign(a, { r: R, to: R, s: Math.ceil(R * 1.1) + 1, daVe: 0, co: 1, nghi: 0, nem: a.nem || b.nem, nhe: a.nhe || b.nhe });
        if (a === giu) a.y += r0 - R;
        else {
          const day = !ay ? y0 + r0 : !by ? b.y + b.r : tb(y0 + r0, b.y + b.r); // quả nào đang đỡ thì giữ đáy quả đó
          Object.assign(a, { x: kep(a, tb(x0, b.x)), y: day - R, vx: tb(ax, bx), vy: ay && by ? tb(ay, by) : 0 });
        }
        if (du) tra(matDuoi(a), a.x, du); // quá cỡ: phần dư trả về đụn bên dưới
        cau = cau.filter((c) => c !== b);
        datCho(a);
        // Quả nhỏ bị hút vào, quả to phình ra và hơi bẹp một nhịp.
        a.el.animate([{ translate: `${x0 - a.x}px ${y0 - a.y}px` }, { translate: "0px 0px" }], 180);
        a.el.firstChild.animate([{ scale: r0 / R }, { scale: "1.05 .95", offset: .7 }, { scale: 1 }], 180);
        b.el.firstChild.animate([{ scale: 1 }, { scale: .3 }], { duration: 180, fill: "forwards" });
        b.el.animate([{ transform: b.el.style.transform }, { transform: `translate(${a.x - b.s}px, ${a.y - b.s}px)` }], { duration: 180, easing: "ease-in", fill: "forwards" }).onfinish = () => b.el.remove();
        return;
      }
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
      const el = document.elementFromPoint(x, y + 12)?.closest(TINH), dinh = el && mepTinh(el).top;
      return el && y >= dinh - 16 && y <= dinh + 3 ? el : null;
    }
    // Gạt đụn CSS tại u (px từ mép trái): che một đoạn bằng mask, 20 giây sau đầy lại. Trả về diện tích mới gom được.
    function gatTinh(el, u, rong = el.offsetWidth) {
      const a = Math.max(0, Math.min(rong, u - 12)), b = Math.max(0, Math.min(rong, u + 12));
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
      q.nem = q.nhe = false;
      cam = { q, id: cho.id, vet: [{ x: cho.x, y: cho.y, t: cho.t }] };
      doMat();
      goc.style.cursor = "grabbing";
      keo(e);
    }

    // Nút, ô nhập (CHE) không cản quả đang lăn ở mép; danh sách, hộp thoại, thanh đầu trang (KIN) thì coi như không có tuyết.
    const CHE = "a, button, input, select, textarea, label, table", KIN = "dialog, [role=option], [popover], .pick-list, .site-header";
    // --- Rê chuột trên tuyết (không bấm): quả cầu nhỏ lăn theo, không chặn sự kiện nào ---
    // re: các điểm rê chờ khung sau; tu: điểm đã xét gần nhất; cu: danh sách đụn CSS cần đo lại.
    // khoa: mép vừa đẩy quả lăn khỏi, con trỏ còn quanh đó thì không vo quả mới. ngang: đoạn đã rê ngang dọc mép đụn CSS.
    let ro = null, re = [], tu = null, cu = true, tinh = [], khoa = null, ngang = null;
    const boRe = () => {
      re = [];
      tu = ngang = null;
    };
    function doTinh() {
      if (!cu) return;
      cu = false;
      tinh = [...document.querySelectorAll(TINH)].map((el) => {
        const r = mepTinh(el);
        return { the: el, x: r.left + scrollX, y: r.top + scrollY, rong: r.width };
      });
    }
    const cung = (a, b) => (a.the ?? a) === (b.the ?? b);
    // Đẩy quả qua đầu đụn được không: đáy banner chạy suốt màn hình, mép sát màn hình thì quả không lọt.
    const lotDuoc = (d, q, phia) => d !== dat && (phia > 0 ? d.x + d.rong + 2 * q.s < rongTrang : d.x > 2 * q.s);
    function thaRo() {
      if (!ro) return;
      const { q, d, v } = ro, phia = q.x > d.x + d.rong - q.r - 6 ? 1 : q.x < d.x + q.r + 6 ? -1 : 0;
      const lan = phia && lotDuoc(d, q, phia); // thả sát đầu đụn: lăn luôn ra ngoài
      if (lan) khoa = { d, phia };
      Object.assign(q, { vx: lan ? phia * (d.the ? 60 : Math.max(60, Math.min(160, Math.abs(v)))) : Math.max(-160, Math.min(160, v * .6)), vy: 0, nghi: 0, nem: false, nhe: true }); // chỉ lăn khỏi mép: rơi cao mấy cũng không vỡ
      ro = null;
      doMat();
    }
    function batRo(d, x) {
      // Quả nằm gần đó thì dùng lại.
      const mat = d.y - cao(d, x - d.x), q = cau.find((c) => Math.abs(c.x - x) < c.r + 16 && Math.abs(c.y + c.r - mat) < 12) ?? taoCau(x, mat - R0 + LUN);
      Object.assign(q, { co: 1, nghi: 0, vx: 0, vy: 0, nem: false, nhe: false });
      ro = { q, d, v: 0, tx: x, huong: 0 };
      doMat();
    }
    // Một điểm trên đường rê. che: 2 = bị che kín, 1 = đang trên nút, ô nhập.
    function xet(x, y, che, dx, dy) {
      if (khoa) {
        const { d, phia } = khoa, sau = phia > 0 ? d.x + d.rong - x : x - d.x; // quay vào sâu quá 30px, hoặc rời hẳn
        if (sau > 30 || sau < -40 || Math.abs(y - d.y) > 45) khoa = null;
      }
      if (ro) {
        const { d } = ro, mat = d.y - cao(d, Math.max(0, Math.min(d.rong, x - d.x))), xa = d.the ? 24 : 45;
        if (che < 2 && Math.abs(y - mat) <= xa) {
          ro.tx = x;
          if (Math.abs(dx) > .5) ro.huong = Math.sign(dx);
          return;
        }
        thaRo();
      }
      if (che > 1) return (ngang = null);
      const duoc = (d) => d.rong && x >= d.x && x <= d.x + d.rong && !(khoa && cung(khoa.d, d));
      const d = cacDun.find((d) => duoc(d) && !(d === dat && che) && y >= d.y - cao(d, x - d.x) - 22 && y <= d.y + (d === dat ? 3 : 12));
      if (d) return batRo(d, x);
      // Đụn CSS trên thẻ, chân trang: phải rê dọc mép ít nhất 12px mới vo, đi ngang qua để bấm thẻ thì không.
      doTinh();
      const k = tinh.find((k) => duoc(k) && y >= k.y - 14 && y <= k.y + 4);
      if (!k || Math.abs(dx) <= Math.abs(dy)) return (ngang = null);
      if (ngang?.the !== k.the) ngang = { the: k.the, di: 0 };
      ngang.di += Math.abs(dx);
      if (ngang.di >= 12) batRo(k, x);
    }
    function diChuot(dt) {
      if (cam) return;
      if (re.length) {
        for (const p of re) { // xét cả đoạn đường giữa hai lần nhận, rê nhanh không lọt
          const a = tu ?? p, dx = p.x - a.x, dy = p.y - a.y, n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 8));
          for (let i = 1; i <= n; i++) xet(a.x + dx * i / n, a.y + dy * i / n, p.che, dx / n, dy / n);
          tu = p;
        }
        re = [];
        if (!ro && !tu.che) gatRe(tu.x, tu.y);
      }
      if (!ro) return;
      const { q, d } = ro, truoc = q.x, trai = d.x, phai = d.x + d.rong;
      const phia = ro.huong > 0 && ro.tx > phai - q.r && lotDuoc(d, q, 1) ? 1 : ro.huong < 0 && ro.tx < trai + q.r && lotDuoc(d, q, -1) ? -1 : 0;
      const dich = phia ? (phia > 0 ? phai + q.r : trai - q.r) : Math.max(trai + q.s, Math.min(phai - q.s, ro.tx));
      q.x += (dich - q.x) * (1 - Math.exp(-32 * dt));
      const di = q.x - truoc;
      if (Math.abs(di) > .05) {
        const toi = q.x - trai + Math.sign(di) * q.r * 1.3; // gạt trước đường lăn
        lon(q, d.the ? gatTinh(d.the, q.x - trai, d.rong) + gatTinh(d.the, toi, d.rong) : gom(d, truoc - trai, toi), d);
      }
      ro.v = dt ? di / dt : 0;
      q.goc += di / q.r;
      q.y += (d.y - cao(d, q.x - trai) - q.r + LUN - q.y) * (1 - Math.exp(-16 * dt));
      if (d.ban) veDun(d);
      datCho(q);
      // Tâm quả tới đầu đụn: giao cho trọng lực, lăn qua mép rồi rơi.
      if (phia && (phia > 0 ? q.x >= phai - 2 : q.x <= trai + 2)) thaRo();
    }
    // Đụn CSS trên thẻ, chân trang: rê qua chỉ gạt nhẹ, không vo cầu.
    function gatRe(x, y) {
      doTinh();
      const k = tinh.find((k) => x >= k.x && x <= k.x + k.rong && y >= k.y - 14 && y <= k.y + 2);
      if (k) gatTinh(k.the, x - k.x, k.rong);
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
      q.nem = Math.hypot(q.vx, q.vy) > 100;
      q.trong = q.y < hero.getBoundingClientRect().bottom + scrollY;
      cam = null;
      goc.style.cursor = "";
      doMat();
    }

    document.addEventListener("pointerdown", (e) => {
      boRe(); // rê đang chờ khung sau: đã bấm thì bỏ, kẻo sinh thêm một quả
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
      if (khung && e.pointerType === "mouse" && !e.buttons) re.push({ x: e.pageX, y: e.pageY, che: e.target.closest(KIN) ? 2 : e.target.closest(CHE) ? 1 : 0 });
    });
    // Pha capture: đang vo cầu thì không thành vuốt đổi slide.
    document.addEventListener("pointerup", (e) => {
      if (cam && e.pointerId === cam.id) e.stopPropagation();
      if (e.pointerId === (cam || cho)?.id) tha(e);
    }, true);
    document.addEventListener("pointercancel", (e) => e.pointerId === (cam || cho)?.id && tha(e));
    goc.addEventListener("pointerleave", () => {
      thaRo();
      boRe();
      khoa = null;
    });
    document.addEventListener("scroll", () => {
      cu = true;
      boRe();
      thaRo();
    }, { capture: true, passive: true });
    addEventListener("scroll", () => {
      cuonY = scrollY;
      if (cau.length) henMat ||= requestAnimationFrame(() => {
        henMat = 0;
        doMat();
      });
    }, { passive: true });
    addEventListener("hashchange", boHet);

    // --- Vòng vẽ: chỉ chạy khi đang bật, tab đang mở, không có hộp thoại, được phép chuyển động ---
    // Bông vẽ đủ khung hình; đụn 4 lần/giây; cầu nằm yên khoảng 30 khung/giây, đủ khung khi đang cầm hoặc đang lăn.
    let dunLuc = performance.now(), bongLuc = 0, truocCau = 0;
    function chay(t) {
      khung = requestAnimationFrame(chay);
      veBong(t);
      if (!cam && !ro && !re.length && !cau.some((q) => q.vx || q.vy) && t - truocCau < 30) return;
      const dt = Math.max(0, Math.min(.05, (t - truocCau) / 1000));
      truocCau = t;
      diChuot(dt);
      if (t - dunLuc >= 250) {
        boiDap(Math.min(1, (t - dunLuc) / 1000)); // chặn: tab ẩn, hộp thoại lâu rồi quay lại thì đụn không nhảy
        dunLuc = t;
        for (const d of cacDun) if (d.ban && (heroThay || d === anhDun)) veDun(d);
      }
      for (const q of [...cau]) lan(q, dt, san);
      gop();
    }

    // Máy chậm: khoảng giữa hai khung quá 28ms trong phần lớn 2 giây thì bớt nửa số bông.
    // Không tăng lại để khỏi nhấp nhổm.
    let nac = 0, qua = 0, tong = 0, cham = 0, banChe = false;
    function doNhip(cach) {
      if (nac || cach > 250) return; // khựng một lần (tải, đổi tab) không tính
      qua += cach;
      tong++;
      if (cach > 28) cham++;
      if (qua < 2000) return;
      if (cham * 2 > tong) nac++;
      qua = tong = cham = 0;
    }
    // Điện thoại: đứng yên 0,15 giây quanh cú chạm để trình duyệt lo phần bấm trước.
    let nhuong = 0;
    for (const ten of ["pointerdown", "pointerup"]) addEventListener(ten, (e) => e.pointerType === "touch" && (nhuong = performance.now() + 150), { capture: true, passive: true });
    function veBong(t) {
      const cach = Math.max(0, t - bongLuc);
      bongLuc = t;
      if (t < nhuong) return;
      tg += Math.min(.05, cach / 1000);
      if (!nen) return;
      doNhip(cach);
      const tuy = { cuonY, gio: gioThoi(), phan: nac ? .5 : 1 };
      // Banner che kín màn hình thì khỏi vẽ lớp sau.
      const che = khuat[0] - cuonY <= 70 && khuat[1] - cuonY >= caoMan;
      if (!che) nen.ve(tg, { ...tuy, sang: true });
      else if (!banChe) nen.xoa();
      banChe = che;
      if (heroThay && !tron) tren?.ve(tg, { ...tuy, sang: !toiNen() });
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
        bongLuc = truocCau = performance.now();
        qua = tong = cham = 0;
        khung = requestAnimationFrame(chay);
      } else if (!duoc) {
        tha();
        thaRo();
        boRe();
        cancelAnimationFrame(khung);
        khung = 0;
        // Đứng yên: chỉ còn đụn tuyết.
        nen?.xoa();
        tren?.xoa();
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
    document.fonts.ready.then(doSau); // chữ đổi font thì đo lại chỗ cho đụn trên ô tìm
    // Móc cho bộ kiểm, khách không đặt cờ __kiemTuyet nên không có.
    if (window.__kiemTuyet) cNen.tuyet = { lop: () => [nen, tren], nac: () => nac, dap, dun: () => cacDun, cau: () => cau, ro: () => ro?.q, gio: gioThoi, boiDap, gioTuyet: () => tg, buoc: (dt) => (tg += dt) };
    dong();
  }
}
