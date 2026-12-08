/* D04 Admin — gambar Sertifikat Tester Team (canvas), sesuai Desain/sertifikat-tim-draf.html.
   Dipakai panel (Tester Team → Sertifikat) dan halaman cek keaslian sertifikat/.
   A4 mendatar 1123 × 794 (dikali scale untuk PNG tajam). Tema: "gelap" (dikirim digital) atau "krem" (dicetak).
   window.D04Cert.draw(canvas, data, { theme, scale }) → Promise. data: { full_name, username, role, code, joined_on, issued_on }. */
(function () {
  const W = 1123, H = 794;
  const FONT = '"Inter Tight", "Segoe UI", system-ui, -apple-system, Roboto, Arial, sans-serif';
  const LOGO = ["M0 0H727.5A537.5 537.5 0 0 1 727.5 1075H241A80 80 0 0 1 161 995V178C161 55.24 50 0 0 0ZM457 296V779H727.5A241.5 241.5 0 0 0 727.5 296Z",
    "M1088.5 40.22A537.5 537.5 0 1 1 1088.5 1034.78A614.5 614.5 0 0 0 1292.56 779A241.5 241.5 0 0 0 1534 537.5A241.5 241.5 0 0 0 1292.56 296A614.5 614.5 0 0 0 1088.5 40.22Z",
    "M2031 148A148 148 0 0 1 2327 148V927A148 148 0 0 1 2031 927Z",
    "M1906.09 571H2327A148 148 0 0 1 2327 867H1811.19A614.5 614.5 0 0 0 1906.09 571Z"];
  const THEMES = {
    gelap: { fg: "#fbf7ea", mute: "rgba(251,247,234,.62)", mute2: "rgba(251,247,234,.38)", frame: "rgba(255,255,255,.12)",
      card: ["rgba(255,255,255,.13)", "rgba(255,255,255,.04)"], line: "rgba(255,255,255,.18)", accent: "#d9f03b", ring: "#d9f03b",
      bg: [["#4c4f2b", 0], ["#24251a", 0.45], ["#11110d", 0.8], ["#11110d", 1]], bgR: [0.7, 0.6], glow: "rgba(217,240,59,.10)",
      code: { bg: null, title: null, value: "#d9f03b" } },
    krem: { fg: "#14140f", mute: "rgba(20,20,15,.6)", mute2: "rgba(20,20,15,.38)", frame: "rgba(20,20,15,.12)",
      card: ["#fffdf6", "#f7f3e6"], line: "rgba(20,20,15,.1)", accent: "#56610f", ring: "#e5f07e",
      bg: [["#eef3c4", 0], ["#f4f1e7", 0.55], ["#efebdd", 1]], bgR: [0.7, 0.55], glow: "rgba(86,97,15,.08)",
      code: { bg: "#14140f", title: "rgba(251,247,234,.62)", value: "#d9f03b" } },
  };
  const LIME = "#d9f03b", INK = "#14140f";
  const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  const tgl = (d) => { if (!d) return "—"; const p = String(d).slice(0, 10).split("-"); return `${Number(p[2])} ${BULAN[Number(p[1]) - 1]} ${p[0]}`; };

  // Huruf Inter Tight dari Google Fonts (sekali). Bila gagal/offline, gambar memakai huruf sistem.
  let fontReady = null;
  function loadFont() {
    if (fontReady) return fontReady;
    if (!document.querySelector("link[data-inter-tight]")) {
      const l = document.createElement("link");
      l.rel = "stylesheet"; l.dataset.interTight = "1";
      l.href = "https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;500;600&display=swap";
      document.head.appendChild(l);
    }
    const want = ["400 20px", "500 20px", "600 20px"].map((w) => document.fonts.load(`${w} "Inter Tight"`));
    fontReady = Promise.race([Promise.all(want), new Promise((r) => setTimeout(r, 4000))]).catch(() => {});
    return fontReady;
  }

  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  const font = (ctx, size, weight = 500) => { ctx.font = `${weight} ${size}px ${FONT}`; };
  // Jarak antarhuruf manual (canvas letterSpacing belum ada di semua browser).
  function spacedWidth(ctx, text, sp) { let w = 0; for (const ch of text) w += ctx.measureText(ch).width + sp; return w - sp; }
  function spaced(ctx, text, x, y, sp) { for (const ch of text) { ctx.fillText(ch, x, y); x += ctx.measureText(ch).width + sp; } return x; }
  function glass(ctx, t, x, y, w, h, r, bg) {
    rr(ctx, x, y, w, h, r);
    if (bg) ctx.fillStyle = bg;
    else { const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, t.card[0]); g.addColorStop(1, t.card[1]); ctx.fillStyle = g; }
    ctx.fill();
    ctx.strokeStyle = bg && t === THEMES.krem ? bg : t.line; ctx.lineWidth = 1; ctx.stroke();
  }
  const dot = (ctx, x, y, r, c) => { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = c; ctx.fill(); };

  // Teks campuran biasa/tebal, dibungkus per kata, rata tengah.
  function rich(ctx, parts, cx, y, maxW, size, lh, color, boldColor) {
    const words = [];
    parts.forEach(([text, bold]) => text.split(/(\s+)/).filter(Boolean).forEach((w) => words.push([w, bold])));
    const lines = [[]];
    let lineW = 0;
    const measure = ([w, b]) => { font(ctx, size, b ? 500 : 400); return ctx.measureText(w).width; };
    words.forEach((wd) => {
      const ww = measure(wd);
      if (/^\s+$/.test(wd[0]) && !lines[lines.length - 1].length) return;
      if (lineW + ww > maxW && !/^\s+$/.test(wd[0]) && lines[lines.length - 1].length) { lines.push([]); lineW = 0; }
      if (/^\s+$/.test(wd[0]) && !lines[lines.length - 1].length) return;
      lines[lines.length - 1].push(wd); lineW += ww;
    });
    lines.forEach((ln) => {
      while (ln.length && /^\s+$/.test(ln[ln.length - 1][0])) ln.pop();
      const w = ln.reduce((a, wd) => a + measure(wd), 0);
      let x = cx - w / 2;
      ln.forEach((wd) => { font(ctx, size, wd[1] ? 500 : 400); ctx.fillStyle = wd[1] ? boldColor : color; ctx.fillText(wd[0], x, y); x += ctx.measureText(wd[0]).width; });
      y += lh;
    });
    return y;
  }

  async function draw(canvas, d, opt = {}) {
    await loadFont();
    const t = THEMES[opt.theme === "krem" ? "krem" : "gelap"], scale = opt.scale || 2;
    canvas.width = W * scale; canvas.height = H * scale;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.textBaseline = "alphabetic";
    const cx = W / 2;

    // Latar: elips terang di tengah atas.
    ctx.save();
    const rx = W * t.bgR[0], ry = H * t.bgR[1];
    ctx.fillStyle = t.bg[t.bg.length - 1][0]; ctx.fillRect(0, 0, W, H);
    ctx.translate(cx, 0); ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    t.bg.forEach(([c, s]) => g.addColorStop(s, c));
    ctx.fillStyle = g; ctx.fillRect(-W, 0, W * 2, (H * rx) / ry);
    ctx.restore();
    // Cahaya bawah.
    ctx.save(); ctx.translate(cx, H + 260 - 210); ctx.scale(1, 420 / 900);
    const gl = ctx.createRadialGradient(0, 0, 0, 0, 0, 450); gl.addColorStop(0, t.glow); gl.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = gl; ctx.fillRect(-450, -450, 900, 900); ctx.restore();
    // Bingkai.
    rr(ctx, 22.5, 22.5, W - 45, H - 45, 30); ctx.strokeStyle = t.frame; ctx.lineWidth = 1; ctx.stroke();

    // Logo + Dzerofour.
    font(ctx, 22, 500);
    const brandW = ctx.measureText("Dzerofour").width, lw = 50, lh = 50 * 1075 / 2475;
    let x = cx - (lw + 12 + brandW) / 2, top = 64;
    ctx.save(); ctx.translate(x, top + (26 - lh) / 2); ctx.scale(lw / 2475, lw / 2475); ctx.fillStyle = t.fg;
    LOGO.forEach((p) => ctx.fill(new Path2D(p), "evenodd")); ctx.restore();
    ctx.fillStyle = t.fg; ctx.fillText("Dzerofour", x + lw + 12, top + 20);

    // Pill Official · Tester Team Certificate.
    let y = top + 26 + 26;
    font(ctx, 12.5, 600); const tagW = ctx.measureText("Official").width + 22;
    font(ctx, 14.5, 500); const bW = ctx.measureText("Tester Team Certificate").width;
    const pillW = 5 + tagW + 10 + bW + 16, pillH = 32;
    glass(ctx, t, cx - pillW / 2, y, pillW, pillH, pillH / 2);
    rr(ctx, cx - pillW / 2 + 5, y + 5, tagW, pillH - 10, (pillH - 10) / 2); ctx.fillStyle = LIME; ctx.fill();
    font(ctx, 12.5, 600); ctx.fillStyle = INK; ctx.fillText("Official", cx - pillW / 2 + 5 + 11, y + 20.5);
    font(ctx, 14.5, 500); ctx.fillStyle = t.fg; ctx.fillText("Tester Team Certificate", cx - pillW / 2 + 5 + tagW + 10, y + 21);

    // Eyebrow.
    y += pillH + 50;
    font(ctx, 12.5, 500);
    const eb = "SERTIFIKAT ANGGOTA · PRESENTED TO", sp = 1.5, ebW = spacedWidth(ctx, eb, sp);
    x = cx - (7 + 9 + ebW) / 2;
    ctx.fillStyle = opt.theme === "krem" ? t.accent : LIME; ctx.fillRect(x, y - 8, 7, 7);
    ctx.fillStyle = t.mute; spaced(ctx, eb, x + 16, y, sp);

    // Nama (mengecil bila panjang) + titik lime.
    let size = 74;
    const name = String(d.full_name || "").trim() || "Nama Anggota";
    const nameW = () => { font(ctx, size, 500); return spacedWidth(ctx, name, -size * 0.035) + ctx.measureText(".").width; };
    while (nameW() > W - 200 && size > 40) size -= 2;
    y += 10 + size * 0.9;
    const nw = nameW();
    ctx.fillStyle = t.fg;
    x = spaced(ctx, name, cx - nw / 2, y, -size * 0.035);
    ctx.fillStyle = opt.theme === "krem" ? t.accent : LIME; ctx.fillText(".", x + size * 0.035, y);

    // Chip: @username (modder), Role, Tester Team.
    y += size * 0.2 + 18;
    const chips = [];
    if (d.username) chips.push({ kind: "dot", text: "@" + String(d.username).replace(/^@/, "") });
    chips.push({ kind: "role", label: "Role", text: d.role || "Tester" });
    chips.push({ kind: "dot", text: "Tester Team" });
    font(ctx, 15, 500);
    chips.forEach((c) => {
      if (c.kind === "role") { font(ctx, 15, 400); c.lw = ctx.measureText(c.label).width; font(ctx, 15, 500); c.w = 32 + c.lw + 8 + ctx.measureText(c.text).width; }
      else c.w = 32 + 8 + 8 + ctx.measureText(c.text).width;
    });
    const chipH = 34, totalW = chips.reduce((a, c) => a + c.w, 0) + 10 * (chips.length - 1);
    x = cx - totalW / 2;
    chips.forEach((c) => {
      if (c.kind === "role") {
        rr(ctx, x, y, c.w, chipH, chipH / 2); ctx.fillStyle = LIME; ctx.fill();
        font(ctx, 15, 400); ctx.fillStyle = "rgba(20,20,15,.6)"; ctx.fillText(c.label, x + 16, y + 22);
        font(ctx, 15, 500); ctx.fillStyle = INK; ctx.fillText(c.text, x + 16 + c.lw + 8, y + 22);
      } else {
        glass(ctx, t, x, y, c.w, chipH, chipH / 2);
        dot(ctx, x + 20, y + chipH / 2, 4, opt.theme === "krem" ? t.accent : LIME);
        font(ctx, 15, 500); ctx.fillStyle = t.fg; ctx.fillText(c.text, x + 32, y + 22);
      }
      x += c.w + 10;
    });

    // Kalimat dua bahasa.
    y += chipH + 22 + 17;
    y = rich(ctx, [["Atas kontribusinya menguji, memberi masukan, dan menyempurnakan ", false], ["Dzerofour Patch", true], [" sebagai anggota resmi Tester Team.", false]],
      cx, y, 640, 17, 26.4, t.mute, t.fg);
    font(ctx, 14.5, 400); ctx.fillStyle = t.mute2;
    rich(ctx, [["For testing and helping shape Dzerofour Patch as an official member of the Tester Team.", false]], cx, y + 2, 640, 14.5, 22, t.mute2, t.mute2);

    // Kartu bawah + garis titik.
    const foot = H - 56 - 4, cardsBottom = foot - 12 - 16, cardH = 74, cardTop = cardsBottom - cardH;
    const gw = 820, gx = cx - gw / 2, gap = 14, unit = (gw - 2 * gap) / 3.25, cols = [unit, unit * 1.25, unit];
    const trackY = cardTop - 16 - 9;
    ctx.fillStyle = t.line; ctx.fillRect(gx, trackY - 0.5, gw, 1);
    let cxp = gx;
    const items = [["Bergabung · Joined", tgl(d.joined_on)], ["Kode sertifikat · Certificate ID", d.code || "D04-TT-0000-000", true], ["Diterbitkan · Issued", tgl(d.issued_on)]];
    cols.forEach((w, i) => {
      dot(ctx, cxp + w / 2, trackY, 6.3 + 2.8, t.ring); dot(ctx, cxp + w / 2, trackY, 6.3, INK);
      const [title, value, isCode] = items[i];
      const bg = isCode ? t.code.bg : null;
      glass(ctx, t, cxp, cardTop, w, cardH, 18, bg);
      font(ctx, 13, 500); const tw = ctx.measureText(title).width;
      dot(ctx, cxp + w / 2 - (tw + 15) / 2 + 3.5, cardTop + 23, 3.5, opt.theme === "krem" && !isCode ? t.accent : LIME);
      ctx.fillStyle = isCode && t.code.title ? t.code.title : t.mute; ctx.fillText(title, cxp + w / 2 - (tw + 15) / 2 + 15, cardTop + 28);
      if (isCode) { font(ctx, 25, 600); ctx.fillStyle = t.code.value; const vw = spacedWidth(ctx, value, 0.5); spaced(ctx, value, cxp + w / 2 - vw / 2, cardTop + 60, 0.5); }
      else { font(ctx, 20, 500); ctx.fillStyle = t.fg; const vw = ctx.measureText(value).width; ctx.fillText(value, cxp + w / 2 - vw / 2, cardTop + 58); }
      cxp += w + gap;
    });

    // Catatan bawah.
    const parts = [["Cek keaslian di ", false], ["priskojrmod.github.io/d04-admin/sertifikat", true], [" dengan kode di atas · Berlaku selama aktif di tim", false]];
    rich(ctx, parts, cx, foot, 1000, 12.5, 18, t.mute2, t.mute);
    return canvas;
  }

  window.D04Cert = { draw, loadFont, W, H, tgl };
})();
