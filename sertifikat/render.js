/* D04 Admin — gambar sertifikat (canvas, A4 tegak 794 × 1123, dikali scale), sesuai Desain/sertifikat-v2-draf.html.
   Dipakai panel (menu Sertifikat) dan halaman cek keaslian sertifikat/.
   Tema: "gold" (Membership, client toolkit, umum) dan "tim" (Tester Team: navy #12182B + peach #F5D8C2).
   window.D04Cert:
     draw(canvas, d, { scale }) → Promise. d: { code, full_name, theme, lang, title, subtitle, intro, chip, body, issued_on, vars }
     pdf(d) → Promise<Blob>   png(d) → Promise<Blob>   fill(text, vars)   link(code)   tgl(date, lang)   qr(text) → matriks */
(function () {
  const W = 794, H = 1123;
  const SANS = '"Inter Tight", "Segoe UI", system-ui, -apple-system, Roboto, Arial, sans-serif';
  const HAND = '"Great Vibes", "Segoe Script", "Brush Script MT", cursive';
  const MONO = 'ui-monospace, "Cascadia Mono", Consolas, "Courier New", monospace';
  const VERIFY = "https://priskojrmod.github.io/d04-admin/sertifikat/";
  const LOGO = ["M0 0H727.5A537.5 537.5 0 0 1 727.5 1075H241A80 80 0 0 1 161 995V178C161 55.24 50 0 0 0ZM457 296V779H727.5A241.5 241.5 0 0 0 727.5 296Z",
    "M1088.5 40.22A537.5 537.5 0 1 1 1088.5 1034.78A614.5 614.5 0 0 0 1292.56 779A241.5 241.5 0 0 0 1534 537.5A241.5 241.5 0 0 0 1292.56 296A614.5 614.5 0 0 0 1088.5 40.22Z",
    "M2031 148A148 148 0 0 1 2327 148V927A148 148 0 0 1 2031 927Z",
    "M1906.09 571H2327A148 148 0 0 1 2327 867H1811.19A614.5 614.5 0 0 0 1906.09 571Z"];

  // Warna. Sel bingkai: k gelap, o aksen tua, l aksen terang, d gelap kedua, s lembut, m aksen tengah. Larik = gradasi logam.
  const THEMES = {
    gold: {
      paper: "#fbf7ec", ink: "#1b1710", name2: "#a0741a", label: "#8c6618", mute: "rgba(27,23,16,.68)", mute2: "rgba(27,23,16,.5)",
      chipBg: "#1b1710", chipFg: "#fbf3df", chipDot: "#e8c25e", rule: "rgba(27,23,16,.85)", frame: "#c9a24a",
      qrBg: "#ffffff", qrInk: "#1b1710", qrLine: "rgba(27,23,16,.14)",
      cell: { k: "#1b1710", o: ["#c08f2e", "#8e6416", "#b5852a"], l: ["#fbe9a6", "#dcad45", "#f3d27a"], d: "#4a3712", s: "#efe4c4", m: ["#dcb75e", "#b38732"] },
    },
    tim: {
      paper: "#12182B", ink: "#F5D8C2", name1: "#fff4ec", name2: "#eab08b", label: "#eab08b", mute: "rgba(245,216,194,.74)", mute2: "rgba(245,216,194,.55)",
      chipBg: "#F5D8C2", chipFg: "#12182B", chipDot: "#c9724c", rule: "rgba(245,216,194,.7)", frame: "rgba(245,216,194,.38)",
      qrBg: "#fdf5ef", qrInk: "#12182B", qrLine: "rgba(245,216,194,0)",
      cell: { k: "#0a0f1e", o: "#F5D8C2", l: ["#f9e4d4", "#e8b493"], d: "#27324f", s: "#1d2742", m: "#c98a68" },
    },
  };

  // Bingkai seni: kumpulan sel 70 px di pojok kiri atas dan kanan bawah. [tipe, latar, bentuk, arah]
  const S = 70;
  const TL = [
    [["f", "k"], ["q", "l", "k", "bl"], ["f", "s"], ["h", "o", "l", "b"], ["r", "s", "o"], ["q", "k", "l", "tr"], ["f", "o"]],
    [["q", "s", "o", "br"], ["f", "l"], ["r", "k", "l"], ["f", "s"], ["q", "l", "k", "tl"], ["f", "d"], ["h", "s", "k", "t"]],
    [["h", "o", "s", "l"], ["q", "d", "l", "tr"], ["f", "o"], ["q", "s", "k", "bl"], ["d", "l", "k"], ["h", "o", "l", "b"], ["f", "m"]],
  ];
  const BR = [
    [["f", "m"], ["h", "l", "o", "t"], ["d", "s", "k"], ["q", "k", "l", "br"], ["f", "s"], ["r", "o", "l"]],
    [["q", "s", "k", "tr"], ["f", "o"], ["q", "l", "k", "bl"], ["f", "s"], ["h", "k", "l", "r"], ["f", "l"]],
    [["f", "d"], ["r", "s", "o"], ["f", "k"], ["q", "o", "l", "tl"], ["f", "l"], ["q", "s", "o", "tr"]],
  ];

  const BULAN = {
    id: ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"],
    en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  };
  const tgl = (d, lang = "id") => {
    if (!d) return "—";
    const p = String(d).slice(0, 10).split("-");
    return `${Number(p[2])} ${(BULAN[lang] || BULAN.id)[Number(p[1]) - 1]} ${p[0]}`;
  };
  const LABEL = {
    id: { sign: "DZEROFOUR COMPANY", date: "TANGGAL", hint: "Pindai untuk cek keaslian" },
    en: { sign: "DZEROFOUR COMPANY", date: "DATE", hint: "Scan to verify" },
  };
  const link = (code) => `${VERIFY}?k=${encodeURIComponent(code || "")}`;

  // Isi {variabel}; isian kosong tidak meninggalkan "@", "#", "()" atau "·" yang menggantung.
  function fill(text, vars = {}) {
    let s = String(text ?? "").replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? "") === null ? "" : String(vars[k] ?? ""));
    s = s.replace(/(^|\s)[@#](?=\s|·|$)/g, "$1").replace(/\(\s*\)/g, "");
    if (s.includes("·")) s = s.split("·").map((x) => x.trim()).filter(Boolean).join(" · ");
    return s.replace(/\s+/g, " ").replace(/\s+([.,;:!?])/g, "$1").trim();
  }

  // ── QR (mode byte, koreksi M, versi 1–10) ──────────────────────────────────
  const qr = (function () {
    const EXP = new Array(512), LOG = new Array(256);
    for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
    const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
    const ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26], BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
    const rawModules = (v) => { let r = (16 * v + 128) * v + 64; if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; } return r; };
    const dataCodewords = (v) => Math.floor(rawModules(v) / 8) - ECC[v] * BLOCKS[v];
    const alignPos = (v) => {
      if (v === 1) return [];
      const n = Math.floor(v / 7) + 2, size = v * 4 + 17, step = Math.floor((v * 8 + n * 3 + 5) / (n * 4 - 4)) * 2, r = [6];
      for (let p = size - 7; r.length < n; p -= step) r.splice(1, 0, p);
      return r;
    };
    const divisor = (deg) => {
      const r = new Array(deg).fill(0); r[deg - 1] = 1; let root = 1;
      for (let i = 0; i < deg; i++) { for (let j = 0; j < deg; j++) { r[j] = mul(r[j], root); if (j + 1 < deg) r[j] ^= r[j + 1]; } root = mul(root, 2); }
      return r;
    };
    const remainder = (data, div) => {
      const r = new Array(div.length).fill(0);
      for (const b of data) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => { r[i] ^= mul(c, f); }); }
      return r;
    };
    const bit = (x, i) => ((x >>> i) & 1) !== 0;
    const MASKS = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
      (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0];

    return function encode(text) {
      const bytes = Array.from(new TextEncoder().encode(String(text)));
      let v = 1;
      for (; v <= 10; v++) if (4 + (v < 10 ? 8 : 16) + bytes.length * 8 <= dataCodewords(v) * 8) break;
      if (v > 10) throw new Error("Teks QR terlalu panjang");
      const cap = dataCodewords(v) * 8, bits = [];
      const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
      put(4, 4); put(bytes.length, v < 10 ? 8 : 16); bytes.forEach((b) => put(b, 8));
      put(0, Math.min(4, cap - bits.length)); put(0, (8 - (bits.length % 8)) % 8);
      for (let pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) put(pad, 8);
      const data = [];
      for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));

      // Blok + koreksi galat, lalu diselang-seling.
      const nb = BLOCKS[v], el = ECC[v], raw = Math.floor(rawModules(v) / 8), nShort = nb - (raw % nb), shortLen = Math.floor(raw / nb);
      const div = divisor(el), blocks = [];
      for (let i = 0, k = 0; i < nb; i++) {
        const dat = data.slice(k, k + shortLen - el + (i < nShort ? 0 : 1)); k += dat.length;
        const ecc = remainder(dat, div); if (i < nShort) dat.push(0); blocks.push(dat.concat(ecc));
      }
      const words = [];
      for (let i = 0; i < blocks[0].length; i++) blocks.forEach((b, j) => { if (i !== shortLen - el || j >= nShort) words.push(b[i]); });

      const size = v * 4 + 17;
      const mod = Array.from({ length: size }, () => new Array(size).fill(false));
      const fn = Array.from({ length: size }, () => new Array(size).fill(false));
      const set = (x, y, d) => { mod[y][x] = d; fn[y][x] = true; };
      for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
      const finder = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx, y = cy + dy, dist = Math.max(Math.abs(dx), Math.abs(dy));
        if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, dist !== 2 && dist !== 4); } };
      finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
      const ap = alignPos(v), last = ap.length - 1;
      ap.forEach((ay, i) => ap.forEach((ax, j) => {
        if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }));
      const format = (mask) => {
        const dat = (0 << 3) | mask; let r = dat;
        for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
        const b = ((dat << 10) | r) ^ 0x5412;
        for (let i = 0; i <= 5; i++) set(8, i, bit(b, i));
        set(8, 7, bit(b, 6)); set(8, 8, bit(b, 7)); set(7, 8, bit(b, 8));
        for (let i = 9; i < 15; i++) set(14 - i, 8, bit(b, i));
        for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(b, i));
        for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(b, i));
        set(8, size - 8, true);
      };
      format(0);
      if (v >= 7) {
        let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
        const b = (v << 12) | r;
        for (let i = 0; i < 18; i++) { const a = size - 11 + (i % 3), c = Math.floor(i / 3); set(a, c, bit(b, i)); set(c, a, bit(b, i)); }
      }
      let i = 0;
      for (let right = size - 1; right >= 1; right -= 2) {
        if (right === 6) right = 5;
        for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
          const x = right - j, y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
          if (!fn[y][x] && i < words.length * 8) { mod[y][x] = bit(words[i >>> 3], 7 - (i & 7)); i++; }
        }
      }
      const applyMask = (m) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fn[y][x] && MASKS[m](x, y)) mod[y][x] = !mod[y][x]; };
      const penalty = () => {
        let p = 0, dark = 0;
        const lines = [];
        for (let y = 0; y < size; y++) { lines.push(mod[y].map((b) => (b ? 1 : 0)).join("")); lines.push(mod.map((r) => (r[y] ? 1 : 0)).join("")); }
        lines.forEach((l) => {
          (l.match(/0{5,}|1{5,}/g) || []).forEach((run) => { p += 3 + run.length - 5; });
          const pad = "0000" + l + "0000";
          for (let k = 0; k + 11 <= pad.length; k++) { const s = pad.substr(k, 11); if (s === "10111010000" || s === "00001011101") p += 40; }
        });
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
          if (mod[y][x]) dark++;
          if (x < size - 1 && y < size - 1 && mod[y][x] === mod[y][x + 1] && mod[y][x] === mod[y + 1][x] && mod[y][x] === mod[y + 1][x + 1]) p += 3;
        }
        const total = size * size;
        return p + (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
      };
      let best = 0, bestP = Infinity;
      for (let m = 0; m < 8; m++) { applyMask(m); format(m); const p = penalty(); if (p < bestP) { bestP = p; best = m; } applyMask(m); }
      applyMask(best); format(best);
      return mod;
    };
  })();

  // ── Huruf ──────────────────────────────────────────────────────────────────
  let fontReady = null;
  function loadFont() {
    if (fontReady) return fontReady;
    // Tunggu CSS Google Fonts terbaca dulu; baru setelah itu fonts.load tahu @font-face-nya.
    const css = new Promise((res) => {
      const l = document.createElement("link");
      l.rel = "stylesheet"; l.dataset.d04CertFont = "1";
      l.href = "https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;500;600;700&family=Great+Vibes&display=swap";
      l.onload = l.onerror = res;
      document.head.appendChild(l);
    });
    const want = () => Promise.all(["400 20px", "500 20px", "600 20px", "700 20px"].map((w) => document.fonts.load(`${w} "Inter Tight"`))
      .concat(document.fonts.load('400 30px "Great Vibes"')));
    fontReady = Promise.race([css.then(want), new Promise((r) => setTimeout(r, 5000))]).catch(() => {});
    return fontReady;
  }

  // ── Alat gambar ────────────────────────────────────────────────────────────
  const HAS_LS = typeof CanvasRenderingContext2D !== "undefined" && "letterSpacing" in CanvasRenderingContext2D.prototype;
  function setFont(ctx, size, weight = 400, family = SANS) { ctx.font = `${weight} ${size}px ${family}`; }
  function textWidth(ctx, s, sp = 0) {
    if (!sp) return ctx.measureText(s).width;
    if (HAS_LS) { ctx.letterSpacing = `${sp}px`; const w = ctx.measureText(s).width - sp; ctx.letterSpacing = "0px"; return w; }
    let w = 0; for (const ch of s) w += ctx.measureText(ch).width + sp; return w - sp;
  }
  function drawText(ctx, s, x, y, sp = 0) {
    if (!sp) { ctx.fillText(s, x, y); return x + ctx.measureText(s).width; }
    if (HAS_LS) { ctx.letterSpacing = `${sp}px`; ctx.fillText(s, x, y); const w = ctx.measureText(s).width; ctx.letterSpacing = "0px"; return x + w; }
    for (const ch of s) { ctx.fillText(ch, x, y); x += ctx.measureText(ch).width + sp; } return x;
  }
  function centered(ctx, s, cx, y, sp = 0) { drawText(ctx, s, cx - textWidth(ctx, s, sp) / 2, y, sp); }
  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function wrap(ctx, s, maxW) {
    const lines = []; let line = "";
    String(s).split(" ").forEach((w) => {
      const t = line ? line + " " + w : w;
      if (line && ctx.measureText(t).width > maxW) { lines.push(line); line = w; } else line = t;
    });
    if (line) lines.push(line);
    return lines;
  }

  function cluster(ctx, t, grid, ox, oy, corner) {
    const rows = grid.length, cols = grid[0].length, w = cols * S, h = rows * S, R = S * 1.15;
    const paint = (key) => {
      const v = t.cell[key] || t.paper;
      if (!Array.isArray(v)) return v;
      const g = ctx.createLinearGradient(ox, oy, ox + w, oy + h);
      v.forEach((c, i) => g.addColorStop(i / (v.length - 1), c));
      return g;
    };
    ctx.save();
    ctx.beginPath();
    if (corner === "br") { ctx.moveTo(ox, oy); ctx.lineTo(ox + w, oy); ctx.lineTo(ox + w, oy + h - R); ctx.arc(ox + w - R, oy + h - R, R, 0, Math.PI / 2); ctx.lineTo(ox, oy + h); }
    else { ctx.moveTo(ox + R, oy); ctx.lineTo(ox + w, oy); ctx.lineTo(ox + w, oy + h); ctx.lineTo(ox, oy + h); ctx.lineTo(ox, oy + R); ctx.arc(ox + R, oy + R, R, Math.PI, Math.PI * 1.5); }
    ctx.closePath(); ctx.clip();
    grid.forEach((row, gy) => row.forEach(([type, bg, fg, dir], gx) => {
      const X = ox + gx * S, Y = oy + gy * S;
      ctx.fillStyle = paint(bg); ctx.fillRect(X - 0.25, Y - 0.25, S + 0.5, S + 0.5);
      ctx.fillStyle = paint(fg); ctx.beginPath();
      if (type === "q") {
        const cx = X + (dir.includes("r") ? S : 0), cy = Y + (dir.includes("b") ? S : 0);
        const a = { tl: 0, tr: Math.PI / 2, br: Math.PI, bl: Math.PI * 1.5 }[dir];
        ctx.moveTo(cx, cy); ctx.arc(cx, cy, S, a, a + Math.PI / 2); ctx.closePath(); ctx.fill();
      } else if (type === "h") {
        const m = { t: [X + S / 2, Y, 0], b: [X + S / 2, Y + S, Math.PI], l: [X, Y + S / 2, -Math.PI / 2], r: [X + S, Y + S / 2, Math.PI / 2] }[dir];
        ctx.arc(m[0], m[1], S / 2, m[2], m[2] + Math.PI); ctx.closePath(); ctx.fill();
      } else if (type === "r") {
        ctx.arc(X + S / 2, Y + S / 2, S * 0.36, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.fillStyle = paint(bg || "s"); ctx.arc(X + S / 2, Y + S / 2, S * 0.16, 0, Math.PI * 2); ctx.fill();
      } else if (type === "d") {
        ctx.arc(X + S / 2, Y + S / 2, S * 0.2, 0, Math.PI * 2); ctx.fill();
      }
    }));
    ctx.restore();
  }

  async function draw(canvas, d, opt = {}) {
    await loadFont();
    const theme = d.theme === "tim" ? "tim" : "gold", t = THEMES[theme], lang = d.lang === "en" ? "en" : "id", L = LABEL[lang];
    const vars = Object.assign({}, d.vars || {}, { nama: d.full_name, tanggal: tgl(d.issued_on, lang) });
    const scale = opt.scale || 2;
    canvas.width = Math.round(W * scale); canvas.height = Math.round(H * scale);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.textBaseline = "alphabetic";
    const cx = W / 2;

    ctx.fillStyle = t.paper; ctx.fillRect(0, 0, W, H);
    // Garis bingkai tipis yang menyambung kedua kumpulan sel.
    ctx.strokeStyle = t.frame; ctx.lineWidth = 1;
    rr(ctx, 26.5, 26.5, W - 53, H - 53, 18); ctx.stroke();
    ctx.globalAlpha = 0.55; rr(ctx, 32.5, 32.5, W - 65, H - 65, 14); ctx.stroke(); ctx.globalAlpha = 1;
    cluster(ctx, t, TL, 0, 0, "br");
    cluster(ctx, t, BR, W - BR[0].length * S, H - BR.length * S, "tl");

    // Logo.
    const lw = 92, lh = lw * 1075 / 2475;
    ctx.save(); ctx.translate(W - 64 - lw, 58); ctx.scale(lw / 2475, lw / 2475); ctx.fillStyle = t.ink;
    LOGO.forEach((p) => ctx.fill(new Path2D(p), "evenodd")); ctx.restore();
    void lh;

    // Judul + subjudul.
    const title = fill(d.title, vars).toUpperCase() || "SERTIFIKAT";
    let size = 76;
    setFont(ctx, size, 700);
    while (textWidth(ctx, title, -size * 0.035) > W - 150 && size > 40) { size -= 2; setFont(ctx, size, 700); }
    ctx.fillStyle = t.ink; centered(ctx, title, cx, 365, -size * 0.035);
    const sub = fill(d.subtitle, vars).toUpperCase();
    if (sub) {
      let ss = 22; setFont(ctx, ss, 500);
      while (textWidth(ctx, sub, ss * 0.22) > W - 160 && ss > 13) { ss -= 1; setFont(ctx, ss, 500); }
      ctx.fillStyle = t.ink; centered(ctx, sub, cx, 403, ss * 0.22);
    }
    // Pengantar.
    const intro = fill(d.intro, vars).toUpperCase();
    if (intro) {
      let is = 13; setFont(ctx, is, 500);
      while (textWidth(ctx, intro, is * 0.2) > W - 160 && is > 9) { is -= 0.5; setFont(ctx, is, 500); }
      ctx.fillStyle = t.mute; centered(ctx, intro, cx, 479, is * 0.2);
    }
    // Nama: kata pertama warna tinta, sisanya warna aksen.
    const name = fill(d.full_name, {}) || "Nama Penerima";
    const [first, ...restArr] = name.split(" "), rest = restArr.join(" ");
    let ns = 56;
    const nameW = () => { setFont(ctx, ns, 700); return textWidth(ctx, first, -ns * 0.03) + (rest ? ctx.measureText(" ").width + textWidth(ctx, rest, -ns * 0.03) : 0); };
    while (nameW() > W - 160 && ns > 30) ns -= 2;
    let x = cx - nameW() / 2;
    ctx.fillStyle = t.name1 || t.ink; x = drawText(ctx, first, x, 552, -ns * 0.03);
    if (rest) { x += ctx.measureText(" ").width - ns * 0.03; ctx.fillStyle = t.name2; drawText(ctx, rest, x, 552, -ns * 0.03); }

    // Chip.
    let y = 580;
    const chip = fill(d.chip, vars);
    if (chip) {
      setFont(ctx, 13, 500);
      const tw = Math.min(ctx.measureText(chip).width, W - 220), cw = tw + 16 + 7 + 8 + 16, ch = 30;
      rr(ctx, cx - cw / 2, y, cw, ch, ch / 2); ctx.fillStyle = t.chipBg; ctx.fill();
      ctx.beginPath(); ctx.arc(cx - cw / 2 + 16 + 3.5, y + ch / 2, 3.5, 0, Math.PI * 2); ctx.fillStyle = t.chipDot; ctx.fill();
      ctx.fillStyle = t.chipFg; ctx.fillText(chip, cx - cw / 2 + 16 + 7 + 8, y + 19.5, W - 220);
      y += ch;
    }
    // Paragraf.
    const body = fill(d.body, vars);
    if (body) {
      let bs = 14.5, lines;
      for (;;) { setFont(ctx, bs, 400); lines = wrap(ctx, body, 540); if (lines.length <= 5 || bs <= 11.5) break; bs -= 0.5; }
      const lh2 = bs * 1.6;
      ctx.fillStyle = t.mute;
      let by = y + (chip ? 26 : 30) + bs * 1.05;
      lines.forEach((ln) => { centered(ctx, ln, cx, by); by += lh2; });
    }

    // Kaki: tanda tangan, QR, tanggal.
    const colL = 90 + 225 / 2, colR = 704 - 225 / 2;
    ctx.fillStyle = t.ink;
    let hs = 34; setFont(ctx, hs, 400, HAND);
    while (ctx.measureText("Dzerofour Company").width > 225 && hs > 24) { hs -= 1; setFont(ctx, hs, 400, HAND); }
    centered(ctx, "Dzerofour Company", colL, 834);
    setFont(ctx, 18, 500); centered(ctx, tgl(d.issued_on, lang), colR, 834);
    ctx.fillStyle = t.rule; ctx.fillRect(90, 850.25, 225, 1.5); ctx.fillRect(704 - 225, 850.25, 225, 1.5);
    setFont(ctx, 11, 600); ctx.fillStyle = t.label;
    centered(ctx, L.sign, colL, 872, 11 * 0.16); centered(ctx, L.date, colR, 872, 11 * 0.16);

    const box = 104, bx = cx - box / 2, byq = 735;
    rr(ctx, bx, byq, box, box, 12); ctx.fillStyle = t.qrBg; ctx.fill();
    if (t.qrLine) { ctx.strokeStyle = t.qrLine; ctx.lineWidth = 1; rr(ctx, bx + 0.5, byq + 0.5, box - 1, box - 1, 11.5); ctx.stroke(); }
    const m = qr(link(d.code)), n = m.length, area = box - 20, u = area / n, path = new Path2D();
    m.forEach((row, ry) => row.forEach((on, rx) => { if (on) path.rect(bx + 10 + rx * u, byq + 10 + ry * u, u + 0.01, u + 0.01); }));
    ctx.fillStyle = t.qrInk; ctx.fill(path);
    setFont(ctx, 12, 600, MONO); ctx.fillStyle = t.ink; centered(ctx, d.code || "D04-XX-0000-000", cx, 857, 0.5);
    setFont(ctx, 10, 400); ctx.fillStyle = t.mute2; centered(ctx, L.hint, cx, 871);
    return canvas;
  }

  // ── Berkas ─────────────────────────────────────────────────────────────────
  const blobOf = (canvas, type, q) => new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Gambar gagal dibuat"))), type, q));
  async function png(d, scale = 2) { const c = document.createElement("canvas"); await draw(c, d, { scale }); return blobOf(c, "image/png"); }

  // PDF satu halaman A4: gambar JPEG penuh halaman + tautan cek keaslian di atas QR.
  async function pdf(d, scale = 2.5) {
    const c = document.createElement("canvas"); await draw(c, d, { scale });
    const jpg = new Uint8Array(await (await blobOf(c, "image/jpeg", 0.92)).arrayBuffer());
    const PW = 595.28, PH = 841.89, k = PW / W, enc = new TextEncoder();
    const box = 104, qx = (W / 2 - box / 2) * k, qy = PH - (735 + box) * k;
    const url = link(d.code).replace(/[()\\]/g, "\\$&");
    const title = `Sertifikat ${d.code || ""}`.replace(/[^\x20-\x7e]/g, "").replace(/[()\\]/g, "\\$&");
    const content = `q ${PW} 0 0 ${PH} 0 0 cm /Im0 Do Q`;
    const objs = [
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R /Annots [6 0 R] >>`,
      null,
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
      `<< /Type /Annot /Subtype /Link /Rect [${qx.toFixed(2)} ${qy.toFixed(2)} ${(qx + box * k).toFixed(2)} ${(qy + box * k).toFixed(2)}] /Border [0 0 0] /A << /S /URI /URI (${url}) >> >>`,
      `<< /Title (${title}) /Producer (Dzerofour) >>`,
    ];
    const parts = [], offsets = []; let len = 0;
    const add = (x) => { const b = typeof x === "string" ? enc.encode(x) : x; parts.push(b); len += b.length; };
    add("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");
    objs.forEach((o, i) => {
      offsets.push(len);
      add(`${i + 1} 0 obj\n`);
      if (o === null) {
        add(`<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`);
        add(jpg); add("\nendstream");
      } else add(o);
      add("\nendobj\n");
    });
    const xref = len;
    add(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`);
    offsets.forEach((o) => add(`${String(o).padStart(10, "0")} 00000 n \n`));
    add(`trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info ${objs.length} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(parts, { type: "application/pdf" });
  }

  window.D04Cert = { draw, png, pdf, fill, link, tgl, qr, loadFont, THEMES, W, H };
})();
