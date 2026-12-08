/* D04 Admin — menu Keuangan: buku kas per akun, pengeluaran, rekonsiliasi, Rekap Omset bulanan, Tutup Buku tahunan.
 * Memakai fungsi bersama dari app.js (window.D04). Tanpa pustaka luar; grafik digambar sendiri dengan SVG.
 * Semua aturan (penguncian bulan, rekonsiliasi wajib, hak pemilik) dijaga di database (007_keuangan.sql);
 * panel hanya menampilkan dan memanggil fungsinya. */
(() => {
  "use strict";
  const D = window.D04;
  if (!D) return;
  const {
    $, $$, esc, ic, money, parseMoney, fmtDay, fmtDateTime, todayWib, addDays, BULAN, BULAN_PANJANG,
    db, toast, modal, confirmBox, moneyLooksOk, busy, head, pages, rerender, empty, S, loadDash, changed, uploadImage, signedUrl, viewProof,
  } = D;

  // ════════════════════════════════════════════════════════ utilitas
  const thisPeriod = () => todayWib().slice(0, 7);
  const isPeriod = (x) => /^\d{4}-(0[1-9]|1[0-2])$/.test(x || "");
  const shift = (p, n) => {
    const [y, m] = p.split("-").map(Number);
    const t = y * 12 + (m - 1) + n;
    return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
  };
  const pLabel = (p, short) => `${(short ? BULAN : BULAN_PANJANG)[Number(p.slice(5)) - 1]} ${p.slice(0, 4)}`;
  const monthEnd = (p) => addDays(shift(p, 1) + "-01", -1);
  const num = (v) => Number(v || 0);
  const isOwner = () => D.isOwner();
  const CUR = { IDR: { name: "Nasional", sub: "Rupiah", tag: "IDR" }, USD: { name: "Internasional", sub: "Dolar AS", tag: "USD" } };
  const sign = (n) => (n < 0 ? "−" : "");
  const sm = (cur, n) => sign(n) + money(cur, Math.abs(num(n)));                   // −Rp 10.000
  const pm = (cur, n) => (n > 0 ? "+" : n < 0 ? "−" : "") + money(cur, Math.abs(num(n))); // +Rp 10.000
  const minus = (cur, n) => (num(n) ? "−" + money(cur, Math.abs(num(n))) : money(cur, 0));
  const rateText = (r) => `Rp ${Number(r).toLocaleString("id-ID", { maximumFractionDigits: 2 })}`;
  // Kurs: "16250", "16.250", "16.250,5", "16250.5", "16250,5" semuanya terbaca benar.
  const parseRate = (x) => {
    let t = String(x ?? "").replace(/[^0-9.,]/g, "");
    if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
    else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
    const v = Number(t);
    return isFinite(v) && v > 0 ? v : null;
  };
  const delta = (now, prev) => (prev ? Math.round(((now - prev) / Math.abs(prev)) * 100) : null);
  const deltaChip = (d, label) => d === null ? "" :
    `<span class="chip-delta ${d >= 0 ? "up" : "down"}">${d >= 0 ? "▲" : "▼"} ${Math.abs(d)}%</span><span>${esc(label)}</span>`;
  const weekday = (d) => new Intl.DateTimeFormat("id-ID", { timeZone: "UTC", weekday: "long" }).format(new Date(d + "T00:00:00Z"));
  const compact = (n) => {
    const a = Math.abs(n);
    const f = (v) => v.toLocaleString("id-ID", { maximumFractionDigits: 1 });
    return a >= 1e9 ? f(n / 1e9) + " M" : a >= 1e6 ? f(n / 1e6) + " jt" : a >= 1e3 ? f(n / 1e3) + " rb" : String(Math.round(n));
  };

  const KIND = {
    order: { label: "Pemasukan order", icon: "in", tone: "in" },
    income: { label: "Pemasukan lain", icon: "in", tone: "in" },
    fee: { label: "Potongan biaya", icon: "percent", tone: "out" },
    refund: { label: "Refund", icon: "undo", tone: "out" },
    expense: { label: "Pengeluaran", icon: "receipt", tone: "out" },
    transfer: { label: "Pindah dana", icon: "swap", tone: "move" },
    adjust: { label: "Penyesuaian", icon: "scale", tone: "adj" },
  };
  const ACC_KIND = { bank: "Rekening bank / QRIS", ewallet: "Dompet digital", paypal: "PayPal", cash: "Kas tunai", other: "Lainnya" };

  // Akun dan kategori dipakai hampir di setiap dialog; disimpan sebentar supaya tidak dimuat berulang.
  let FIN = { accounts: [], categories: [], at: 0 };
  async function loadFin(force) {
    if (!force && Date.now() - FIN.at < 30_000) return FIN;
    const [accounts, categories] = await Promise.all([
      db.get("fin_account_list", "order=sort,id"),
      db.get("fin_categories", "order=kind,sort,id"),
    ]);
    FIN = { accounts, categories, at: Date.now() };
    return FIN;
  }
  const accById = (id) => FIN.accounts.find((a) => a.id === Number(id));
  const done = (msg) => { toast(msg); FIN.at = 0; changed(); return rerender(true); };

  // ════════════════════════════════════════════════════════ kerangka halaman
  const SUBS = [
    ["ringkasan", "Ringkasan", "wallet"], ["transaksi", "Transaksi", "list"], ["rekonsiliasi", "Rekonsiliasi", "scale"],
    ["rekap", "Rekap Omset", "chart"], ["tutup-buku", "Tutup Buku", "book"], ["pengaturan", "Pengaturan", "sliders"],
  ];
  let lastPeriod = null; // bulan yang sedang dilihat, dibawa saat pindah sub-menu
  const subnav = (active) => `<nav class="fin-nav" aria-label="Menu Keuangan">${SUBS.map(([k, l, i]) => {
    const withP = lastPeriod && ["ringkasan", "transaksi", "rekonsiliasi", "rekap"].includes(k) ? "/" + lastPeriod : "";
    return `<button type="button" class="${k === active ? "active" : ""}" data-go="keuangan/${k}${withP}">${ic(i)}<span>${l}</span></button>`;
  }).join("")}</nav>`;
  const newButtons = `<button class="btn" data-fin-new="income">${ic("in")}Pemasukan</button>
    <button class="btn" data-fin-new="transfer">${ic("swap")}Pindah dana</button>
    <button class="btn primary" data-fin-new="expense">${ic("plus")}Pengeluaran</button>`;
  const top = (active, sub = "Buku kas Dzerofour. Nasional (Rupiah) dan Internasional (Dolar) dihitung terpisah.") =>
    head("Keuangan", sub, newButtons) + subnav(active);
  const stepper = (sub, p, extra = "") => `<div class="fin-step">
      <button type="button" class="icon-btn" data-go="keuangan/${sub}/${shift(p, -1)}${extra}" title="Bulan sebelumnya" aria-label="Bulan sebelumnya">${ic("left")}</button>
      <b>${pLabel(p)}</b>
      <button type="button" class="icon-btn" data-go="keuangan/${sub}/${shift(p, 1)}${extra}" title="Bulan berikutnya" aria-label="Bulan berikutnya"${p >= thisPeriod() ? " disabled" : ""}>${ic("chevron")}</button></div>`;
  const periodBadge = (m) => m.status === "closed" ? `<span class="badge ok">${ic("lock")}Ditutup</span>`
    : !m.required ? `<span class="badge">Sebelum buku kas</span>`
    : m.ended ? `<span class="badge warn">Belum ditutup</span>` : `<span class="badge info">Bulan berjalan</span>`;

  pages.keuangan = async (arg = "") => {
    const [sub0, a1, a2] = String(arg).split("/");
    const sub = SUBS.some((x) => x[0] === sub0) ? sub0 : "ringkasan";
    await loadFin(true);
    return VIEWS[sub](a1, a2);
  };

  // ════════════════════════════════════════════════════════ grafik
  // Kolom berdampingan per bulan, dalam Rupiah gabungan. 2 seri (omset bersih vs pengeluaran) atau lebih
  // (Membership, Toolkit, Pengeluaran). rows: [{label, sub, a, b}] atau [{label, sub, vals: [..]}], cls: kelas warna per seri.
  // Digambar ulang saat lebar berubah, supaya huruf tetap berukuran asli.
  const resizer = "ResizeObserver" in window ? new ResizeObserver((es) => es.forEach((e) => e.target._draw && e.target._draw())) : null;
  function columns(el, rows0, names, cls = ["s1", "s2"]) {
    const rows = rows0.map((r) => ({ ...r, vals: r.vals || [r.a, r.b] }));
    const n = names.length;
    el._draw = () => {
      const W = Math.max(280, Math.floor(el.clientWidth)), H = 230, L = 46, R = 34, T = 22, B = 30;
      const vals = rows.flatMap((r) => r.vals);
      const step = niceStep(Math.max(1, ...vals) / 4);
      const max = Math.max(step, Math.ceil(Math.max(1, ...vals) / step) * step);
      const y = (v) => T + (H - T - B) * (1 - Math.max(0, v) / max);
      const band = (W - L - R) / rows.length;
      const bw = Math.max(3, Math.min(n > 2 ? 16 : 20, (band - 14) / n));
      const ticks = Array.from({ length: Math.round(max / step) + 1 }, (_, k) => k * step);
      const bar = (x, v, cls) => {
        const yy = y(v), h = H - B - yy, r = Math.min(4, h);
        if (h <= 0.5) return "";
        return `<path class="${cls}" d="M${x} ${H - B}V${yy + r}Q${x} ${yy} ${x + r} ${yy}H${x + bw - r}Q${x + bw} ${yy} ${x + bw} ${yy + r}V${H - B}Z"/>`;
      };
      const last = rows.length - 1;
      el.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="${esc(names.join(", "))} per bulan">
        <g class="grid">${ticks.map((t) => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/>
          <text x="${L - 8}" y="${y(t) + 4}" text-anchor="end">${compact(t)}</text>`).join("")}</g>
        ${rows.map((r, i) => {
          const cx = L + band * i + band / 2, x0 = cx - (n * bw + (n - 1) * 2) / 2;
          const tip = `<b>${esc(r.sub || r.label)}</b>${names.map((nm, k) => `<div class="row"><span><i class="${cls[k]}"></i>${esc(nm)}</span><strong>${esc(money("IDR", r.vals[k]))}</strong></div>`).join("")}
            ${r.note ? `<div class="faint" style="margin-top:4px">${esc(r.note)}</div>` : ""}`;
          return `${r.vals.map((v, k) => bar(x0 + k * (bw + 2), v, cls[k])).join("")}
            ${i === last && n === 2 && r.vals[0] > 0 ? `<text class="val" x="${x0 + bw}" y="${y(r.vals[0]) - 6}" text-anchor="end">${compact(r.vals[0])}</text>` : ""}
            ${i === last && n === 2 && r.vals[1] > 0 ? `<text class="val" x="${x0 + bw + 2}" y="${y(r.vals[1]) - 6}" text-anchor="start">${compact(r.vals[1])}</text>` : ""}
            <text x="${cx}" y="${H - 10}" text-anchor="middle">${esc(r.label)}</text>
            <rect class="hit" x="${L + band * i + 2}" y="${T - 10}" width="${band - 4}" height="${H - T - B + 10}" rx="6" data-tip="${esc(tip)}"/>`;
        }).join("")}
        <line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" stroke="var(--line-strong)"/>
      </svg>`;
    };
    el._draw();
    resizer?.observe(el);
  }
  // Jarak garis bantu yang "bulat": 1, 2, 2,5 atau 5 × 10^n.
  function niceStep(v) {
    const p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
  }
  const legend = (names, cls = ["s1", "s2"]) => `<div class="viz-legend">${names.map((nm, k) => `<span><i class="${cls[k]}"></i>${esc(nm)}</span>`).join("")}</div>`;
  // Omset bersih per lini dari rekap (r.lines). Hasil: { member: {IDR, USD, count}, toolkit: {...}, lain: {...} }.
  const LINES = [["member", "Membership"], ["toolkit", "Toolkit"]];
  const LINE_CLS = ["lm", "lt", "s2"];
  function lineSums(lines) {
    const out = { member: { IDR: 0, USD: 0, count: 0, orders: { IDR: 0, USD: 0 }, cut: { IDR: 0, USD: 0 } }, toolkit: { IDR: 0, USD: 0, count: 0, orders: { IDR: 0, USD: 0 }, cut: { IDR: 0, USD: 0 } } };
    (lines || []).forEach((x) => {
      const o = out[x.line] || (out[x.line] = { IDR: 0, USD: 0, count: 0, orders: { IDR: 0, USD: 0 }, cut: { IDR: 0, USD: 0 } });
      o[x.currency] += num(x.net); o.count += num(x.order_count); o.orders[x.currency] += num(x.orders); o.cut[x.currency] += num(x.fee) + num(x.refund);
    });
    return out;
  }
  const mixLine = (o, rate) => num(o.IDR) + num(o.USD) * num(rate);

  // Batang mendatar: satu ukuran, nama dan angka di atas batang.
  const hbars = (items, cls = "") => {
    const max = Math.max(1, ...items.map((x) => x.value));
    return `<div class="hbars">${items.map((x) => `<div class="hbar"><div class="top"><span>${esc(x.name)}</span><b>${x.valueText}</b></div>
      <div class="track"><div class="fill ${cls}" style="width:${Math.max(1, (x.value / max) * 100).toFixed(1)}%"></div></div>
      ${x.meta ? `<div class="meta">${x.meta}</div>` : ""}</div>`).join("")}</div>`;
  };

  // Tooltip bersama untuk semua [data-tip]. Di HP: ketuk untuk menampilkan, ketuk di luar untuk menutup.
  const tipEl = document.createElement("div");
  tipEl.className = "viz-tip"; tipEl.hidden = true; document.body.appendChild(tipEl);
  let tipOn = null;
  const showTip = (t, x, y) => {
    tipEl.innerHTML = t.getAttribute("data-tip"); tipEl.hidden = false;
    const r = tipEl.getBoundingClientRect();
    tipEl.style.left = Math.min(window.innerWidth - r.width - 8, Math.max(8, x + 14)) + "px";
    tipEl.style.top = Math.max(8, y - r.height - 12) + "px";
    tipOn?.classList.remove("on"); tipOn = t; t.classList.add("on");
  };
  const hideTip = () => { tipEl.hidden = true; tipOn?.classList.remove("on"); tipOn = null; };
  document.addEventListener("pointermove", (e) => {
    const t = e.target.closest?.("[data-tip]");
    if (t && e.pointerType === "mouse") showTip(t, e.clientX, e.clientY); else if (e.pointerType === "mouse" && tipOn) hideTip();
  });
  document.addEventListener("pointerdown", (e) => {
    const t = e.target.closest?.("[data-tip]");
    if (t && e.pointerType !== "mouse") showTip(t, e.clientX, e.clientY); else if (!t) hideTip();
  });
  window.addEventListener("hashchange", hideTip);
  window.addEventListener("scroll", hideTip, { passive: true });

  // Data grafik dari ringkasan bulanan (fin_brief_). Bila kurs belum ada, Dolar belum ikut dijumlahkan.
  const trendRows = (list, rate) => list.map((b) => {
    const t = b.total && typeof b.total === "object" ? b.total : null;
    const r = num(b.rate || rate);
    const net = t ? num(t.net) : num(b.idr?.net) + num(b.usd?.net) * r;
    const exp = t ? num(t.expense) : num(b.idr?.expense) + num(b.usd?.expense) * r;
    const ls = lineSums(b.lines);
    const mem = mixLine(ls.member, r), tk = mixLine(ls.toolkit, r), other = net - mem - tk;
    return { label: BULAN[Number(b.period.slice(5)) - 1], sub: pLabel(b.period), a: net, b: exp, vals: [mem, tk, exp],
      note: [!t && (num(b.usd?.net) || num(b.usd?.expense)) && !r ? "Dolar belum dihitung (kurs kosong)" : b.closed ? "Rekap beku" : "Perkiraan, bulan belum ditutup",
        Math.abs(other) >= 1 ? `Pemasukan lain ${money("IDR", other)}` : ""].filter(Boolean).join(" · ") };
  });
  // Kartu omset bersih per lini (Ringkasan dan Rekap).
  function lineCard(r, rate) {
    const ls = lineSums(r.lines);
    const tot = LINES.reduce((a, [k]) => a + Math.max(0, mixLine(ls[k], rate)), 0);
    const cell = (o, c) => (num(o[c]) ? sm(c, o[c]) : `<span class="faint">${money(c, 0)}</span>`);
    return `<div class="sum-wrap"><table class="sum"><thead><tr><th>Lini</th><th>Order</th><th>Nasional<small>IDR</small></th><th>Internasional<small>USD</small></th>${rate ? `<th>Gabungan<small>IDR</small></th>` : ""}</tr></thead><tbody>
      ${LINES.map(([k, l]) => { const o = ls[k], share = tot ? Math.round(Math.max(0, mixLine(o, rate)) / tot * 100) : 0; return `<tr><td><span class="line-dot ${k === "member" ? "lm" : "lt"}"></span>${l}${rate && tot ? ` <small class="faint">${share}%</small>` : ""}</td>
        <td>${o.count}</td><td>${cell(o, "IDR")}</td><td>${cell(o, "USD")}</td>${rate ? `<td><b>${sm("IDR", mixLine(o, rate))}</b></td>` : ""}</tr>`; }).join("")}
      ${ls.lain && (num(ls.lain.IDR) || num(ls.lain.USD)) ? `<tr><td>Order tanpa produk</td><td>${ls.lain.count}</td><td>${cell(ls.lain, "IDR")}</td><td>${cell(ls.lain, "USD")}</td>${rate ? `<td>${sm("IDR", mixLine(ls.lain, rate))}</td>` : ""}</tr>` : ""}
      </tbody></table></div>
      <p class="foot-note">Omset bersih = order − potongan biaya − refund, ikut lini produknya. Pemasukan lain (sponsor dan sebagainya) tidak termasuk.</p>`;
  }
  function toolkitTable(list) {
    if (!(list || []).length) return `<p class="muted" style="margin:0">Belum ada toolkit terjual.</p>`;
    const rows = {};
    list.forEach((x) => { const o = rows[x.product_code] || (rows[x.product_code] = { name: x.name || x.product_code, count: 0, IDR: 0, USD: 0 }); o.count += num(x.count); o[x.currency] += num(x.amount); });
    return `<table class="sum"><thead><tr><th>Toolkit</th><th>Terjual</th><th>IDR</th><th>USD</th></tr></thead><tbody>
      ${Object.values(rows).sort((a, b) => b.count - a.count).map((o) => `<tr><td>${esc(o.name)}</td><td>${o.count}</td><td>${money("IDR", o.IDR)}</td><td>${money("USD", o.USD)}</td></tr>`).join("")}</tbody></table>`;
  }
  const couponText = (list) => (list || []).length ? list.map((x) => `${x.count} kupon · potongan ${money(x.currency, x.discount)}`).join(" · ") : "";
  const couponLine = (list) => couponText(list) ? `<div class="note mt" style="font-size:13.5px"><b>Diskon kupon:</b> ${couponText(list)}. Sudah termasuk di omset di atas (harga dibayar setelah kupon).</div>` : "";

  // ════════════════════════════════════════════════════════ Ringkasan
  async function viewRingkasan(p0) {
    const p = isPeriod(p0) ? p0 : thisPeriod();
    lastPeriod = p;
    const [m, trend, dash, due] = await Promise.all([
      db.rpc("fin_month", { p_period: p }),
      db.rpc("fin_trend", { p_to: p, p_months: 6 }),
      loadDash(),
      db.get("fin_recurring", `active=is.true&next_due=lte.${todayWib()}&order=next_due`),
    ]);
    const r = m.report, t = r.total && typeof r.total === "object" ? r.total : null;
    const hasUsd = ["gross", "expense", "fee", "refund"].some((k) => num(r.usd[k]));
    const prev = m.compare.prev;
    const prevNet = prev.total && typeof prev.total === "object" ? num(prev.total.net) : null;
    const dNet = t && prevNet !== null ? delta(num(t.net), prevNet) : null;

    const both = (k, neg) => {
      if (t) return (neg ? minus : money)("IDR", t[k]);
      return `${(neg ? minus : money)("IDR", r.idr[k])}<small>${(neg ? minus : money)("USD", r.usd[k])}</small>`;
    };
    const profit = t ? num(t.profit) : num(r.idr.profit);
    const rateNote = !hasUsd ? "" : t ? `${m.status === "closed" ? "Kurs" : "Kurs perkiraan"} ${rateText(m.rate)} per $1`
      : `<a href="#keuangan/pengaturan">Isi kurs USD</a> untuk total gabungan`;

    const todo = [];
    if (dash.fin_unclosed) todo.push(["lock", `Tutup bulan <b>${pLabel(dash.fin_unclosed)}</b>`, `keuangan/rekap/${dash.fin_unclosed}`, "Buka Rekap"]);
    due.forEach((x) => todo.push(["receipt", `Pengeluaran rutin <b>${esc(x.name)}</b> jatuh tempo ${fmtDay(x.next_due)}`, null, "Catat", x.id]));
    if (!num(dash.fin_rate) && FIN.accounts.some((a) => a.currency === "USD" && a.active)) todo.push(["percent", "Isi kurs USD ke IDR untuk total gabungan", "keuangan/pengaturan", "Pengaturan"]);
    const unrec = FIN.accounts.filter((a) => a.active && !a.rec_period);
    if (unrec.length) todo.push(["scale", `Rekonsiliasi pertama untuk <b>${unrec.map((a) => esc(a.name)).join(", ")}</b>`, `keuangan/rekonsiliasi/${p}/${unrec[0].id}`, "Mulai"]);

    D.$("#page").innerHTML = top("ringkasan") + `
      <div class="fin-bar">${stepper("ringkasan", p)}${periodBadge(m)}</div>
      <section class="card fin-hero">
        <div>
          <div class="label">Laba bersih · ${pLabel(p)}${t ? " · gabungan" : ""}</div>
          <div class="big${profit < 0 ? " neg" : ""}">${t ? sm("IDR", t.profit) : `${sm("IDR", r.idr.profit)}<small>${sm("USD", r.usd.profit)}</small>`}</div>
          <div class="sub">${deltaChip(dNet, "omset bersih vs bulan lalu")}${rateNote ? `<span>${rateNote}</span>` : ""}</div>
        </div>
        <div class="fin-kpis">
          <div class="fin-kpi"><span>Omset bersih</span><b>${both("net")}</b></div>
          <div class="fin-kpi"><span>Pengeluaran</span><b>${both("expense", true)}</b></div>
          <div class="fin-kpi"><span>Potongan &amp; refund</span><b>${t ? minus("IDR", num(t.fee) + num(t.refund)) : `${minus("IDR", num(r.idr.fee) + num(r.idr.refund))}<small>${minus("USD", num(r.usd.fee) + num(r.usd.refund))}</small>`}</b></div>
        </div>
      </section>
      <section class="card pad" style="margin-bottom:14px"><div class="card-head"><h2>Omset bersih per lini</h2></div>${lineCard(r, t ? m.rate : null)}${couponLine(r.coupons)}</section>
      <div class="fin-grid">
        ${["IDR", "USD"].map((c) => curCard(c, r[c.toLowerCase()])).join("")}
      </div>
      <div class="fin-grid">
        <section class="card pad"><div class="card-head"><h2>6 bulan terakhir</h2><span class="spacer"></span><button class="btn ghost sm" data-go="keuangan/rekap/${p}">Rekap</button></div>
          ${legend(["Membership", "Toolkit", "Pengeluaran"], LINE_CLS)}<div class="viz" id="trend"></div>
          <div class="viz-note">Omset bersih per lini dan pengeluaran, dalam Rupiah gabungan. Arahkan atau ketuk kolom untuk angka lengkap.</div></section>
        <div style="display:grid;gap:14px">
          <section class="card pad"><div class="card-head"><h2>Saldo akun</h2><span class="spacer"></span><button class="btn ghost sm" data-go="keuangan/rekonsiliasi/${p}">Rekonsiliasi</button></div>
            ${FIN.accounts.filter((a) => a.active).map(accRow).join("") || empty("Belum ada akun kas")}</section>
          <section class="card pad todo-list"><h2>Perlu dikerjakan</h2>
            ${todo.length ? todo.map(([i, text, to, btn, rec]) => `<div class="todo"><span class="ic-dot">${ic(i)}</span><span>${text}</span><span class="spacer"></span>
              <button class="btn sm" ${rec ? `data-rec-record="${rec}"` : `data-go="${to}"`}>${btn}</button></div>`).join("")
              : `<div class="all-good"><span class="ic-dot ok" style="width:30px;height:30px;border-radius:9px;display:grid;place-items:center;background:var(--ok-soft);color:var(--ok)">${ic("check")}</span>Semua pekerjaan keuangan sudah beres.</div>`}
          </section>
        </div>
      </div>`;
    columns($("#trend"), trendRows(trend, m.rate), ["Membership", "Toolkit", "Pengeluaran"], LINE_CLS);
  }

  function curCard(c, x) {
    return `<section class="card fin-cur">
      <div class="fin-cur-head"><span class="cur-tag ${c.toLowerCase()}">${c}</span><div><b>${CUR[c].name}</b><small>${CUR[c].sub}</small></div>
        <span class="spacer"></span><span class="faint">${x.order_count} order</span></div>
      <dl class="ledger">
        <dt>Omset kotor</dt><dd>${money(c, x.gross)}</dd>
        <dt>Potongan biaya</dt><dd class="minus">${minus(c, x.fee)}</dd>
        <dt>Refund</dt><dd class="minus">${minus(c, x.refund)}</dd>
        <dt class="strong">Omset bersih</dt><dd class="strong">${money(c, x.net)}</dd>
        <dt>Pengeluaran</dt><dd class="minus">${minus(c, x.expense)}</dd>
        <dt class="total">Laba bersih</dt><dd class="total${num(x.profit) < 0 ? " neg" : ""}">${sm(c, x.profit)}</dd>
      </dl></section>`;
  }

  function accRow(a) {
    const diff = a.rec_period ? num(a.rec_statement) - num(a.rec_system) : null;
    const rec = !a.rec_period ? "Belum pernah direkonsiliasi"
      : `Rekonsiliasi ${pLabel(a.rec_period, true)}: ${diff === 0 ? "cocok" : "selisih " + sm(a.currency, diff)}`;
    return `<button type="button" class="fin-acc" data-go="keuangan/rekonsiliasi/${lastPeriod || thisPeriod()}/${a.id}">
      <span class="acc-ic ${a.currency}">${ic(a.kind === "cash" ? "wallet" : a.kind === "paypal" ? "swap" : "wallet")}</span>
      <span class="grow"><b>${esc(a.name)}</b><small>${rec}</small></span>
      <span class="amt">${sm(a.currency, a.balance)}</span></button>`;
  }

  // ════════════════════════════════════════════════════════ Transaksi
  const TF = { kind: "semua", acc: "", q: "" };
  const KIND_FILTERS = [
    ["semua", "Semua", (e) => !e.void_at],
    ["masuk", "Pemasukan", (e) => !e.void_at && (e.kind === "order" || e.kind === "income")],
    ["keluar", "Pengeluaran", (e) => !e.void_at && e.kind === "expense"],
    ["potongan", "Potongan & refund", (e) => !e.void_at && (e.kind === "fee" || e.kind === "refund")],
    ["pindah", "Pindah dana", (e) => !e.void_at && e.kind === "transfer"],
    ["penyesuaian", "Penyesuaian", (e) => !e.void_at && e.kind === "adjust"],
    ["batal", "Dibatalkan", (e) => !!e.void_at],
  ];
  const txTitle = (e) => {
    if (e.kind === "order") return e.party_name || e.party_email || e.order_code || "Order";
    if (e.kind === "transfer") return e.direction < 0 ? `Ke ${e.other_account_name || "akun lain"}` : `Dari ${e.other_account_name || "akun lain"}`;
    if (e.kind === "fee") return `Potongan biaya${e.party_name ? " · " + e.party_name : ""}`;
    if (e.kind === "refund") return `Refund${e.party_name ? " · " + e.party_name : ""}`;
    return e.description || e.category_name || KIND[e.kind].label;
  };
  const txSub = (e) => {
    const bits = [];
    if (e.kind === "order") bits.push(D.productName(e.product_code) || "Order", e.order_code || "");
    else if (e.kind === "income" || e.kind === "expense") bits.push(e.category_name || "", e.description && e.description !== txTitle(e) ? e.description : "");
    else bits.push(KIND[e.kind].label);
    bits.push(e.account_name);
    return bits.filter(Boolean).map(esc).join(" · ");
  };
  const txAmount = (e) => {
    const tone = KIND[e.kind].tone;
    const cls = tone === "in" ? "in" : tone === "move" ? "move" : "";
    return `<span class="tx-amt ${cls}">${pm(e.currency, e.direction * num(e.amount))}${e.kind === "transfer" && e.other_currency && e.other_currency !== e.currency
      ? `<small>${money(e.other_currency, e.other_amount)}</small>` : ""}</span>`;
  };
  const txRow = (e) => `<button type="button" class="tx${e.void_at ? " void" : ""}" data-tx="${e.id}">
      <span class="tx-ic ${KIND[e.kind].tone}">${ic(KIND[e.kind].icon)}</span>
      <span class="tx-main"><b>${esc(txTitle(e))}</b><small>${txSub(e)}${e.matched_at ? ` <span class="tag-ok" title="Cocok dengan mutasi">${ic("check")}</span>` : ""}${(e.proof_paths || []).length ? ` ${ic("image")}` : ""}${e.void_at ? ` <span class="badge danger">Dibatalkan</span>` : ""}</small></span>
      ${txAmount(e)}</button>`;

  let TX = []; // transaksi bulan yang sedang dilihat (untuk dialog detail)
  async function viewTransaksi(p0) {
    const p = isPeriod(p0) ? p0 : thisPeriod();
    lastPeriod = p;
    const [rows, per, yr] = await Promise.all([
      db.get("fin_entry_list", `period=eq.${p}&order=entry_date.desc,id.desc`),
      db.get("fin_periods", `period=eq.${p}&select=status`),
      db.get("fin_years", `year=eq.${p.slice(0, 4)}&select=status`),
    ]);
    TX = rows;
    const locked = per[0]?.status === "closed" || yr[0]?.status === "closed";
    D.$("#page").innerHTML = top("transaksi") + `
      <div class="fin-bar">${stepper("transaksi", p)}${locked ? `<span class="badge ok">${ic("lock")}Ditutup</span>` : ""}
        <span class="fin-actions"><button class="btn sm" id="tx-csv">${ic("download")}Unduh (Excel)</button></span></div>
      <div class="fin-sum" id="tx-sum"></div>
      <div class="fin-filters">
        <div class="chips" id="tx-kinds"></div>
        <select id="tx-acc"><option value="">Semua akun</option>${FIN.accounts.map((a) => `<option value="${a.id}"${String(a.id) === TF.acc ? " selected" : ""}>${esc(a.name)} (${a.currency})</option>`).join("")}</select>
        <div class="search">${ic("search")}<input type="text" id="tx-q" placeholder="Cari nama, keterangan, order" value="${esc(TF.q)}" inputmode="search"></div>
      </div>
      <div id="tx-list"></div>`;
    const draw = () => {
      const q = TF.q.trim().toLowerCase();
      const base = rows.filter((e) => (!TF.acc || String(e.account_id) === TF.acc)
        && (!q || [e.party_name, e.party_email, e.description, e.order_code, e.category_name, e.account_name].some((x) => String(x || "").toLowerCase().includes(q))));
      $("#tx-kinds").innerHTML = KIND_FILTERS.map(([k, l, f]) => {
        const n = base.filter(f).length;
        return k === "batal" && !n && TF.kind !== "batal" ? "" : `<button type="button" class="${TF.kind === k ? "on" : ""}" data-kind="${k}">${l}<span class="n">${n}</span></button>`;
      }).join("");
      const list = base.filter((KIND_FILTERS.find((x) => x[0] === TF.kind) || KIND_FILTERS[0])[2]);
      // Ringkasan per mata uang dari transaksi yang tampil (tanpa yang dibatalkan).
      $("#tx-sum").innerHTML = ["IDR", "USD"].map((c) => {
        const l = list.filter((e) => e.currency === c && !e.void_at);
        if (!l.length) return "";
        const inn = l.filter((e) => e.direction > 0).reduce((s, e) => s + num(e.amount), 0);
        const out = l.filter((e) => e.direction < 0).reduce((s, e) => s + num(e.amount), 0);
        return `<div class="card"><span class="cur-tag ${c.toLowerCase()}">${c}</span><div class="net">${pm(c, inn - out)}</div>
          <div class="line"><span>Masuk <b>${money(c, inn)}</b></span><span>Keluar <b>${money(c, out)}</b></span></div></div>`;
      }).join("");
      if (!list.length) {
        $("#tx-list").innerHTML = `<div class="card">${empty(rows.length ? "Tidak ada yang cocok" : `Belum ada transaksi di ${pLabel(p)}`,
          rows.length ? "Ubah filter atau kata kunci." : "Pemasukan dari order muncul sendiri saat order disetujui.")}</div>`;
        return;
      }
      const days = [];
      list.forEach((e) => { const d = String(e.entry_date).slice(0, 10); if (!days.length || days.at(-1).d !== d) days.push({ d, items: [] }); days.at(-1).items.push(e); });
      $("#tx-list").innerHTML = `<div class="card fin-list">${days.map((g) => {
        const sums = ["IDR", "USD"].map((c) => {
          const v = g.items.filter((e) => e.currency === c && !e.void_at && e.kind !== "transfer").reduce((s, e) => s + e.direction * num(e.amount), 0);
          return v ? pm(c, v) : "";
        }).filter(Boolean).join(" · ");
        return `<div class="day-head"><b>${weekday(g.d)}, ${fmtDay(g.d, true).replace(/ \d{4}$/, "")}</b><span>${sums}</span></div>${g.items.map(txRow).join("")}`;
      }).join("")}</div>`;
    };
    draw();
    $("#tx-kinds").addEventListener("click", (e) => { const b = e.target.closest("[data-kind]"); if (b) { TF.kind = b.dataset.kind; draw(); } });
    $("#tx-acc").onchange = (e) => { TF.acc = e.target.value; draw(); };
    $("#tx-q").addEventListener("input", D.debounce((e) => { TF.q = e.target.value; draw(); }, 120));
    $("#tx-csv").onclick = (e) => busy(e.currentTarget, () => entriesCsv(rows, `transaksi-${p}`));
  }

  // Detail satu transaksi.
  async function showEntry(id) {
    let e = TX.find((x) => x.id === Number(id));
    if (!e) e = (await db.get("fin_entry_list", `id=eq.${id}`))[0];
    if (!e) return toast("Transaksi tidak ditemukan.", true);
    const [per, yr] = await Promise.all([
      db.get("fin_periods", `period=eq.${e.period}&select=status`), db.get("fin_years", `year=eq.${e.period.slice(0, 4)}&select=status`)]);
    const locked = per[0]?.status === "closed" || yr[0]?.status === "closed";
    const urls = await db.sign(e.proof_paths || []).catch(() => ({}));
    const k = KIND[e.kind];
    const can = !locked && !e.void_at;
    const btns = [{ label: "Tutup", value: null }];
    if (can) btns.push({ label: "Batalkan", value: "void", cls: "danger" });
    if (can && e.kind === "order" && e.order_id && !e.order_has_fee) btns.push({ label: "Catat potongan", value: "fee" });
    if (can && e.kind === "order" && e.order_id) btns.push({ label: "Catat refund", value: "refund" });
    if (can && e.kind !== "transfer") btns.push({ label: "Ubah", value: "edit", cls: "primary" });
    const r = await modal({
      title: k.label,
      body: `<div class="tx-detail">
        <div class="amount ${k.tone === "in" ? "in" : ""}">${pm(e.currency, e.direction * num(e.amount))}</div>
        <div class="muted">${esc(txTitle(e))}</div>
        ${e.void_at ? `<div class="note danger mt">Dibatalkan ${fmtDateTime(e.void_at)}${e.void_by_name ? " oleh " + esc(e.void_by_name) : ""}: ${esc(e.void_reason)}</div>` : ""}
        ${locked ? `<div class="note mt lock-note">${ic("lock")}Bulan ${pLabel(e.period)} sudah ditutup. Transaksi ini tidak bisa diubah; catat koreksinya di bulan berjalan.</div>` : ""}
        <dl class="kv">
          <dt>Tanggal</dt><dd>${fmtDay(e.entry_date, true)}</dd>
          <dt>Akun</dt><dd>${esc(e.account_name)} (${e.currency})</dd>
          ${e.kind === "transfer" ? `<dt>${e.direction < 0 ? "Ke" : "Dari"}</dt><dd>${esc(e.other_account_name || "—")} · ${money(e.other_currency, e.other_amount)}</dd>` : ""}
          ${e.category_name ? `<dt>Kategori</dt><dd>${esc(e.category_name)}</dd>` : ""}
          ${e.order_code || e.party_email ? `<dt>Order</dt><dd>${esc(e.order_code || "")}${e.order_id ? "" : ` <span class="faint">(order sudah dihapus)</span>`}<br><span class="muted">${esc(e.party_name || "")} ${esc(e.party_email || "")}</span></dd>` : ""}
          ${e.kind === "order" && e.order_list_price != null && num(e.order_list_price) !== num(e.amount) ? `<dt>Harga daftar</dt><dd>${money(e.currency, e.order_list_price)}</dd>` : ""}
          ${e.description ? `<dt>Keterangan</dt><dd>${esc(e.description)}</dd>` : ""}
          <dt>Dicatat</dt><dd>${esc(e.created_by_name || "Sistem")}, ${fmtDateTime(e.created_at)}</dd>
          <dt>Cocok dengan mutasi</dt><dd>${e.matched_at ? `Ya, ${fmtDateTime(e.matched_at)}` : "Belum"}</dd>
        </dl>
        ${(e.proof_paths || []).length ? `<div class="proofs">${e.proof_paths.map((pp) => `<button type="button" class="proof" data-proof-path="${esc(pp)}"${urls[pp] ? ` style="background-image:url('${esc(urls[pp])}')"` : ""}>${urls[pp] ? "" : "Nota"}</button>`).join("")}</div>` : ""}
      </div>`,
      buttons: btns,
    });
    if (!r) return;
    if (r.value === "edit") return entryDialog(e.kind, e);
    if (r.value === "fee") return entryDialog("fee", null, { order: e });
    if (r.value === "refund") return entryDialog("refund", null, { order: e });
    if (r.value === "void") {
      const v = await modal({
        title: "Batalkan transaksi ini?",
        body: `<p class="muted">Transaksi tetap terlihat dicoret dan tidak lagi dihitung.${e.kind === "transfer" ? " Pasangan pindah dananya ikut dibatalkan." : ""}${e.kind === "order" ? " Order dan masa aktif member tidak berubah." : ""}</p>
          <label class="field"><span>Alasan</span><input type="text" name="reason" placeholder="Contoh: tercatat ganda"></label>`,
        buttons: [{ label: "Kembali", value: null }, { label: "Batalkan transaksi", value: true, cls: "danger solid", submit: true, validate: (x) => (!x.reason.trim() ? "Tulis alasannya." : "") }],
      });
      if (v && await busy(null, () => db.rpc("fin_void_entry", { p_id: e.id, p_reason: v.data.reason.trim() }).then(() => true))) done("Transaksi dibatalkan.");
    }
  }

  // ════════════════════════════════════════════════════════ dialog isian
  const TITLES = { expense: "Catat pengeluaran", income: "Catat pemasukan lain", fee: "Catat potongan biaya", refund: "Catat refund", adjust: "Catat penyesuaian" };
  const prefix = (cur) => (cur === "USD" ? "USD" : "Rp");

  // kind: expense | income | fee | refund | adjust. e = transaksi yang diubah. preset: {order, account, amount, direction, date, description, period}
  async function entryDialog(kind, e = null, preset = {}) {
    await loadFin();
    const order = preset.order || null;
    const fixedCur = e?.currency || order?.currency || null;
    const accs = FIN.accounts.filter((a) => (a.active || (e && a.id === e.account_id)) && (!fixedCur || a.currency === fixedCur));
    if (!accs.length) return toast("Belum ada akun kas aktif. Pemilik bisa menambahkannya di Keuangan → Pengaturan.", true);
    const cats = FIN.categories.filter((c) => c.kind === kind && c.code !== "order" && (c.active || (e && c.id === e.category_id)));
    const accDefault = e?.account_id || preset.account || order?.account_id || (accs.find((a) => a.is_default && a.currency === "IDR") || accs[0]).id;
    const amount = e ? num(e.amount) : preset.amount ?? (kind === "refund" && order ? num(order.amount) : "");
    const day = e ? String(e.entry_date).slice(0, 10) : preset.date || todayWib();
    const isOrderEntry = e?.kind === "order";
    const withNota = kind === "expense" || kind === "income";
    const nota = [...(e?.proof_paths || [])];
    const newFiles = [];

    const r = await modal({
      title: e ? `Ubah ${KIND[kind].label.toLowerCase()}` : TITLES[kind],
      body: `${order ? `<div class="note mb">${esc(order.order_code || "")} · ${esc(order.party_name || order.party_email || "")} · dibayar ${money(order.currency, order.amount)}</div>` : ""}
        ${isOrderEntry ? `<div class="note mb">Pemasukan dari order ${esc(e.order_code || "")}. Mengubah jumlah juga mengubah harga yang dibayar di order.</div>` : ""}
        ${kind === "adjust" ? `<div class="dir-switch">
            <label class="choice"><input type="radio" name="direction" value="1"${(preset.direction ?? e?.direction ?? 1) > 0 ? " checked" : ""}><span><b>Uang masuk</b><br><span class="muted">Saldo nyata lebih besar</span></span></label>
            <label class="choice"><input type="radio" name="direction" value="-1"${(preset.direction ?? e?.direction ?? 1) < 0 ? " checked" : ""}><span><b>Uang keluar</b><br><span class="muted">Saldo nyata lebih kecil</span></span></label></div>` : ""}
        <label class="field money-big"><span>Jumlah</span><div class="money-input"><span id="cur-prefix">${prefix(accById(accDefault)?.currency)}</span>
          <input type="text" inputmode="decimal" name="amount" value="${esc(amount)}" placeholder="0" autocomplete="off"></div></label>
        <div class="row2">
          <label class="field"><span>Tanggal</span><input type="date" name="date" value="${day}" max="${todayWib()}"></label>
          <label class="field"><span>${kind === "income" || kind === "order" ? "Masuk ke akun" : kind === "adjust" ? "Akun" : "Dari akun"}</span>
            <select name="account">${accs.map((a) => `<option value="${a.id}"${a.id === accDefault ? " selected" : ""}>${esc(a.name)} (${a.currency})</option>`).join("")}</select></label>
        </div>
        ${cats.length && (kind === "expense" || kind === "income") ? `<div class="field"><span style="display:block;font-size:13px;font-weight:600;color:var(--muted);margin-bottom:6px">Kategori</span>
          <div class="chips">${cats.map((c) => `<label><input type="radio" name="category" value="${c.id}"${(e?.category_id ?? preset.category) === c.id ? " checked" : ""}>${esc(c.name)}</label>`).join("")}</div></div>` : ""}
        <label class="field"><span>${kind === "adjust" ? "Alasan" : "Keterangan"}</span><input type="text" name="description" value="${esc(e?.description ?? preset.description ?? "")}"
          placeholder="${kind === "expense" ? "Contoh: Supabase Pro bulan Desember" : kind === "income" ? "Contoh: Jasa kit custom untuk tim X" : kind === "adjust" ? "Contoh: biaya admin bank yang tidak tercatat" : "Tidak wajib"}"></label>
        ${withNota ? `<div class="field"><span style="display:block;font-size:13px;font-weight:600;color:var(--muted);margin-bottom:6px">Foto nota <em class="faint" style="font-style:normal;font-weight:500">(tidak wajib, maks. 3)</em></span>
          <div class="nota" id="nota"></div></div>` : ""}`,
      buttons: [{ label: "Batal", value: null }, {
        label: e ? "Simpan" : "Catat", value: true, cls: "primary", submit: true,
        validate: (x) => {
          const cur = accById(x.account)?.currency || "IDR";
          const v = parseMoney(cur, x.amount);
          if (!v || v <= 0) return "Isi jumlah dengan angka lebih dari 0.";
          if (!x.date) return "Isi tanggal.";
          if (x.date > todayWib()) return "Tanggal tidak boleh setelah hari ini.";
          if ((kind === "expense" || kind === "income") && !x.category && !isOrderEntry) return "Pilih kategori.";
          const cat = cats.find((c) => String(c.id) === x.category);
          if (cat && /-other$/.test(cat.code || "") && !x.description.trim()) return "Kategori Lain-lain wajib diberi keterangan.";
          if (kind === "adjust" && !x.description.trim()) return "Tulis alasan penyesuaian.";
          if (kind === "refund" && order && v > num(order.amount)) return "Refund tidak boleh lebih dari yang dibayar.";
          return "";
        },
      }],
      onOpen: (form) => {
        form.querySelector("[name=account]").onchange = (ev) => { form.querySelector("#cur-prefix").textContent = prefix(accById(ev.target.value)?.currency); };
        if (isOrderEntry) form.querySelector(".chips")?.closest(".field")?.remove();
        const box = form.querySelector("#nota");
        if (!box) return;
        const drawNota = async () => {
          const urls = await db.sign(nota).catch(() => ({}));
          box.innerHTML = nota.map((pp, i) => `<span class="nota-item"><span class="proof" style="${urls[pp] ? `background-image:url('${esc(urls[pp])}')` : ""}"></span>
              <button type="button" class="x" data-del-nota="old-${i}" title="Hapus">${ic("close")}</button></span>`).join("")
            + newFiles.map((f, i) => `<span class="nota-item"><span class="proof" style="background-image:url('${esc(f.url)}')"></span>
              <button type="button" class="x" data-del-nota="new-${i}" title="Hapus">${ic("close")}</button></span>`).join("")
            + (nota.length + newFiles.length < 3 ? `<button type="button" class="nota-add" title="Tambah foto nota">${ic("image")}</button>` : "");
        };
        box.addEventListener("click", (ev) => {
          const del = ev.target.closest("[data-del-nota]");
          if (del) { const [w, i] = del.dataset.delNota.split("-"); if (w === "old") nota.splice(Number(i), 1); else newFiles.splice(Number(i), 1); drawNota(); return; }
          if (!ev.target.closest(".nota-add")) return;
          const inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*"; inp.multiple = true;
          inp.onchange = () => { Array.from(inp.files || []).slice(0, 3 - nota.length - newFiles.length).forEach((f) => newFiles.push({ file: f, url: URL.createObjectURL(f) })); drawNota(); };
          inp.click();
        });
        drawNota();
      },
    });
    if (!r) return;
    const x = r.data, acc = accById(x.account);
    const ok = await busy(null, async () => {
      const paths = [...nota];
      for (const f of newFiles) paths.push(await uploadImage(`fin/${x.date.slice(0, 7)}`, f.file));
      const payload = {
        date: x.date, account_id: Number(x.account), amount: parseMoney(acc.currency, x.amount), description: x.description.trim(),
        ...(x.category ? { category_id: Number(x.category) } : {}), ...(withNota ? { proof_paths: paths } : {}),
      };
      if (e) await db.rpc("fin_update_entry", { p_id: e.id, p: payload });
      else await db.rpc("fin_add_entry", { p: { ...payload, kind, ...(order?.order_id ? { order_id: order.order_id } : {}), ...(kind === "adjust" ? { direction: Number(x.direction) } : {}) } });
      return true;
    });
    if (ok) done(e ? "Perubahan disimpan." : `${KIND[kind].label} dicatat.`);
  }

  async function transferDialog() {
    await loadFin();
    const accs = FIN.accounts.filter((a) => a.active);
    if (accs.length < 2) return toast("Pindah dana butuh minimal dua akun kas.", true);
    const from = accs.find((a) => a.currency === "USD") || accs[0];
    const to = accs.find((a) => a.id !== from.id && a.currency === "IDR") || accs.find((a) => a.id !== from.id);
    const opts = (sel) => accs.map((a) => `<option value="${a.id}"${a.id === sel ? " selected" : ""}>${esc(a.name)} (${a.currency})</option>`).join("");
    const r = await modal({
      title: "Pindah dana",
      body: `<p class="muted">Misalnya menarik saldo PayPal ke rekening. Tidak dihitung sebagai omset atau pengeluaran.</p>
        <div class="row2"><label class="field"><span>Dari akun</span><select name="from">${opts(from.id)}</select></label>
          <label class="field"><span>Ke akun</span><select name="to">${opts(to.id)}</select></label></div>
        <label class="field"><span>Tanggal</span><input type="date" name="date" value="${todayWib()}" max="${todayWib()}"></label>
        <div class="row2"><label class="field"><span>Jumlah keluar</span><div class="money-input"><span id="p-out"></span><input type="text" inputmode="decimal" name="out" placeholder="0"></div></label>
          <label class="field" id="in-field"><span>Jumlah diterima</span><div class="money-input"><span id="p-in"></span><input type="text" inputmode="decimal" name="in" placeholder="0"></div></label></div>
        <div class="rate-preview" id="rate-prev"></div>
        <label class="field"><span>Keterangan</span><input type="text" name="description" placeholder="Contoh: tarik saldo PayPal"></label>`,
      onOpen: (f) => {
        const upd = () => {
          const a = accById(f.from.value), b = accById(f.to.value), same = a.currency === b.currency;
          f.querySelector("#p-out").textContent = prefix(a.currency); f.querySelector("#p-in").textContent = prefix(b.currency);
          f.querySelector("#in-field").hidden = same;
          const o = parseMoney(a.currency, f.out.value), i = parseMoney(b.currency, f.in.value);
          f.querySelector("#rate-prev").textContent = !same && o && i ? `Kurs yang didapat: ${rateText(a.currency === "USD" ? i / o : o / i)} per $1` : same ? "" : "Isi Dolar yang keluar dan Rupiah yang benar-benar diterima.";
        };
        ["from", "to", "out", "in"].forEach((n) => f[n].addEventListener("input", upd));
        upd();
      },
      buttons: [{ label: "Batal", value: null }, { label: "Catat", value: true, cls: "primary", submit: true, validate: (x) => {
        const a = accById(x.from), b = accById(x.to);
        if (a.id === b.id) return "Akun asal dan tujuan harus berbeda.";
        if (!(parseMoney(a.currency, x.out) > 0)) return "Isi jumlah keluar.";
        if (a.currency !== b.currency && !(parseMoney(b.currency, x.in) > 0)) return "Isi jumlah yang diterima.";
        return x.date ? "" : "Isi tanggal.";
      } }],
    });
    if (!r) return;
    const x = r.data, a = accById(x.from), b = accById(x.to);
    const ok = await busy(null, () => db.rpc("fin_transfer", { p: {
      date: x.date, from_account: a.id, to_account: b.id, amount_out: parseMoney(a.currency, x.out),
      amount_in: a.currency === b.currency ? null : parseMoney(b.currency, x.in), description: x.description.trim() } }).then(() => true));
    if (ok) done("Pindah dana dicatat.");
  }

  async function recordRecurring(id) {
    await loadFin();
    const rec = (await db.get("fin_recurring", `id=eq.${id}`))[0];
    if (!rec) return;
    const acc = accById(rec.account_id);
    const r = await modal({
      title: `Catat ${rec.name}`,
      body: `<p class="muted">Jatuh tempo ${fmtDay(rec.next_due, true)}. Catat setelah benar-benar dibayar.</p>
        <label class="field money-big"><span>Jumlah</span><div class="money-input"><span>${prefix(acc?.currency)}</span><input type="text" inputmode="decimal" name="amount" value="${esc(num(rec.amount))}"></div></label>
        <label class="field"><span>Tanggal dibayar</span><input type="date" name="date" value="${todayWib()}" max="${todayWib()}"></label>`,
      buttons: [{ label: "Batal", value: null }, { label: "Lewati kali ini", value: "skip" }, { label: "Catat", value: "rec", cls: "primary", submit: true }],
    });
    if (!r) return;
    if (r.value === "skip") {
      if (await busy(null, () => db.rpc("fin_skip_recurring", { p_id: rec.id }).then(() => true))) done("Dilewati. Jatuh tempo dimajukan.");
      return;
    }
    const ok = await busy(null, () => db.rpc("fin_record_recurring", { p_id: rec.id, p_date: r.data.date, p_amount: parseMoney(acc?.currency, r.data.amount) }).then(() => true));
    if (ok) done("Pengeluaran rutin dicatat.");
  }

  // ════════════════════════════════════════════════════════ Rekonsiliasi
  async function viewRekonsiliasi(p0, acc0) {
    const p = isPeriod(p0) ? p0 : shift(thisPeriod(), todayWib().slice(8) <= "10" ? -1 : 0);
    lastPeriod = p;
    const m = await db.rpc("fin_month", { p_period: p });
    const accs = m.accounts.filter((a) => a.required);
    if (!accs.length) {
      D.$("#page").innerHTML = top("rekonsiliasi") + `<div class="fin-bar">${stepper("rekonsiliasi", p)}</div>
        <div class="card">${empty("Belum ada akun yang perlu direkonsiliasi", `Buku kas dimulai setelah ${pLabel(p)}.`)}</div>`;
      return;
    }
    const state = (a) => a.statement == null ? "none" : num(a.statement) === num(a.system) ? "ok" : "bad";
    const sel = accs.find((a) => String(a.id) === String(acc0)) || accs.find((a) => state(a) !== "ok") || accs[0];
    const rows = await db.get("fin_entry_list", `account_id=eq.${sel.id}&period=eq.${p}&void_at=is.null&order=entry_date.asc,id.asc`);
    const accInfo = accById(sel.id) || {};
    const live = rows.filter((e) => !accInfo.opening_date || String(e.entry_date).slice(0, 10) >= accInfo.opening_date);
    const inflow = live.filter((e) => e.direction > 0).reduce((s, e) => s + num(e.amount), 0);
    const outflow = live.filter((e) => e.direction < 0).reduce((s, e) => s + num(e.amount), 0);
    const system = num(sel.system), opening = system - inflow + outflow;
    const startsHere = accInfo.opening_date && accInfo.opening_date.slice(0, 7) === p;
    const locked = m.status === "closed" || m.year_closed;
    const cur = sel.currency, end = monthEnd(p);

    D.$("#page").innerHTML = top("rekonsiliasi") + `
      <div class="fin-bar">${stepper("rekonsiliasi", p, "/" + sel.id)}${periodBadge(m)}</div>
      <div class="acc-pills">${accs.map((a) => { const s = state(a); return `<button type="button" class="acc-pill${a.id === sel.id ? " active" : ""}" data-go="keuangan/rekonsiliasi/${p}/${a.id}">
        <span class="st-dot ${s === "ok" ? "ok" : s === "bad" ? "bad" : ""}">${s === "ok" ? ic("check") : s === "bad" ? "!" : ""}</span>
        <span><b>${esc(a.name)}</b><small>${s === "ok" ? "Cocok" : s === "bad" ? "Ada selisih" : "Belum direkonsiliasi"} · ${a.currency}</small></span></button>`; }).join("")}</div>
      <div class="recon">
        <section class="card pad"><h2>Hitung saldo <small>${esc(sel.name)}</small></h2>
          <div class="eq">
            <span class="op"></span><span>${startsHere ? `Saldo awal buku kas (${fmtDay(accInfo.opening_date)})` : `Saldo akhir ${pLabel(shift(p, -1), true)}`}</span><span class="v">${sm(cur, opening)}</span>
            <span class="op">+</span><span>Uang masuk</span><span class="v">${money(cur, inflow)}</span>
            <span class="op">−</span><span>Uang keluar</span><span class="v">${money(cur, outflow)}</span>
            <span class="op res">=</span><span class="res">Saldo menurut panel, ${fmtDay(end)}</span><span class="v res">${sm(cur, system)}</span>
          </div>
          <label class="field stmt"><span>Saldo nyata di ${esc(sel.name)} pada ${fmtDay(end, true)}</span>
            <div class="money-input"><span>${prefix(cur)}</span><input type="text" inputmode="decimal" id="stmt" value="${sel.statement == null ? "" : esc(num(sel.statement))}"
              placeholder="Lihat mutasi rekening atau saldo PayPal"${locked ? " readonly" : ""}></div>
            ${sel.saved_at ? `<div class="help">Terakhir disimpan ${fmtDateTime(sel.saved_at)}${sel.saved_by_name ? " oleh " + esc(sel.saved_by_name) : ""}.</div>` : ""}</label>
          <div class="diff" id="diff"></div>
          ${locked ? `<p class="faint mt" style="margin-bottom:0">${ic("lock")} Bulan ini sudah ditutup.</p>` : `<div class="flex mt">
            <button class="btn primary" id="save-rec">${ic("check")}Simpan rekonsiliasi</button>
            <button class="btn" id="adj-rec" hidden>${ic("scale")}Catat sebagai penyesuaian</button></div>`}
        </section>
        <section class="card pad"><h2>Petunjuk</h2><div class="hints" id="hints"></div></section>
      </div>
      <section class="card pad">
        <div class="match-head"><h2 style="margin:0">Cocokkan dengan mutasi</h2><span class="muted" id="mprog-text"></span>
          <div class="progress"><div id="mprog" style="width:0"></div></div>
          ${locked || !rows.length ? "" : `<button class="btn sm" id="match-all">Centang semua</button>`}</div>
        <p class="muted" style="margin:4px 0 8px;font-size:13.5px">Centang setiap baris yang juga ada di mutasi rekening atau riwayat PayPal. Yang tersisa tanpa centang adalah calon penyebab selisih.</p>
        <div id="mrows">${rows.length ? "" : empty("Tidak ada transaksi di akun ini bulan ini")}</div>
      </section>`;

    const flags = {}; // id → alasan dicurigai
    const drawRows = () => {
      $("#mrows").innerHTML = rows.length ? rows.map((e) => `<label class="mrow${e.matched_at ? " done" : ""}" id="m-${e.id}">
        <input type="checkbox" data-match="${e.id}"${e.matched_at ? " checked" : ""}${locked ? " disabled" : ""}>
        <span class="d">${fmtDay(e.entry_date).replace(/ \d{4}$/, "")}</span>
        <span class="t"><b>${esc(txTitle(e))}</b><small class="${flags[e.id] && !e.matched_at ? "warn" : ""}">${flags[e.id] && !e.matched_at ? esc(flags[e.id]) : esc(KIND[e.kind].label)}</small></span>
        <span class="a ${e.direction > 0 ? "in" : ""}">${pm(cur, e.direction * num(e.amount))}</span></label>`).join("") : $("#mrows").innerHTML;
      const n = rows.filter((e) => e.matched_at).length;
      $("#mprog-text").textContent = `${n} dari ${rows.length} dicocokkan`;
      $("#mprog").style.width = rows.length ? `${(n / rows.length) * 100}%` : "0";
    };
    const update = () => {
      const stmt = parseMoney(cur, $("#stmt").value);
      const diff = stmt === null ? null : Math.round((stmt - system) * 100) / 100;
      const box = $("#diff");
      box.className = "diff" + (diff === null ? "" : diff === 0 ? " ok" : " bad");
      box.innerHTML = diff === null ? `<span class="st-dot">${ic("scale")}</span><div><div class="big">—</div><p>Ketik saldo nyata untuk melihat selisihnya.</p></div>`
        : diff === 0 ? `<span class="st-dot ok">${ic("check")}</span><div><div class="big">Cocok</div><p>Saldo panel sama dengan saldo nyata.</p></div>`
        : `<span class="st-dot bad"><b>!</b></span><div><div class="big">Selisih ${pm(cur, diff)}</div><p>${diff > 0 ? "Ada uang masuk yang belum dicatat, atau uang keluar yang tercatat berlebih." : "Ada uang keluar yang belum dicatat, atau pemasukan yang tercatat padahal uangnya tidak masuk."}</p></div>`;
      const adj = $("#adj-rec");
      if (adj) adj.hidden = !diff;
      // Petunjuk penyebab selisih.
      Object.keys(flags).forEach((k) => delete flags[k]);
      const hints = [];
      const open = rows.filter((e) => !e.matched_at);
      const add = (list, title, text) => { if (list.length) { list.forEach((e) => { flags[e.id] = flags[e.id] || title; }); hints.push({ title, text, ids: list.map((e) => e.id) }); } };
      if (diff) add(open.filter((e) => Math.abs(num(e.amount) - Math.abs(diff)) < 0.005), "Jumlahnya sama dengan selisih", "Mungkin tercatat dua kali, atau pasangannya belum dicatat.");
      add(open.filter((e) => e.kind === "order" && cur === "USD" && !e.order_has_fee), "Order USD tanpa potongan PayPal", "PayPal hampir selalu memotong biaya. Buka transaksinya lalu Catat potongan.");
      add(open.filter((e) => e.kind === "order" && e.order_list_price != null && num(e.order_list_price) !== num(e.amount)), "Harga dibayar berbeda dari harga daftar", "Periksa kembali angka di bukti bayar.");
      add(open.filter((e) => e.kind === "transfer" && e.other_date && String(e.other_date).slice(0, 7) !== p), "Pasangan pindah dana di bulan lain", "Uangnya mungkin baru masuk/keluar di bulan berikutnya.");
      add(open.filter((e) => { const d = Number(String(e.entry_date).slice(8, 10)); return d <= 2 || d >= Number(end.slice(8)) - 2; }), "Dekat pergantian bulan", "Pastikan tanggalnya sama dengan tanggal di mutasi.");
      if (diff && cur === "IDR" && Math.abs(diff) % 9 === 0) hints.push({ title: "Selisih kelipatan 9", text: "Biasanya tanda dua angka tertukar saat diketik, misalnya 150.000 dan 105.000.", ids: [] });
      $("#hints").innerHTML = hints.length ? hints.map((h, i) => `<button type="button" class="hint" data-hint="${i}">${ic("help")}<span><b>${esc(h.title)}${h.ids.length ? ` (${h.ids.length})` : ""}</b>${esc(h.text)}</span></button>`).join("")
        : `<div class="hint calm">${ic("check")}<span>${diff ? "Tidak ada petunjuk otomatis. Cocokkan baris satu per satu dengan mutasi; baris yang tidak ada di mutasi, atau baris mutasi yang tidak ada di sini, adalah penyebabnya." : "Tidak ada yang mencurigakan."}</span></div>`;
      $("#hints").onclick = (ev) => {
        const b = ev.target.closest("[data-hint]"); if (!b) return;
        const h = hints[Number(b.dataset.hint)];
        h.ids.forEach((id, i) => { const el = $(`#m-${id}`); if (!el) return; if (!i) el.scrollIntoView({ behavior: "smooth", block: "center" }); el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash"); });
      };
      drawRows();
      return diff;
    };
    update();
    $("#stmt").addEventListener("input", update);
    $("#mrows").addEventListener("change", async (ev) => {
      const c = ev.target.closest("[data-match]"); if (!c) return;
      const e = rows.find((x) => x.id === Number(c.dataset.match));
      e.matched_at = c.checked ? new Date().toISOString() : null; update();
      try { await db.rpc("fin_set_matched", { p_ids: [e.id], p_on: c.checked }); }
      catch (err) { e.matched_at = c.checked ? null : e.matched_at; c.checked = !c.checked; update(); toast(err.message, true); }
    });
    $("#match-all")?.addEventListener("click", (ev) => busy(ev.currentTarget, async () => {
      const ids = rows.filter((e) => !e.matched_at).map((e) => e.id);
      if (!ids.length) return;
      await db.rpc("fin_set_matched", { p_ids: ids, p_on: true });
      rows.forEach((e) => { e.matched_at = e.matched_at || new Date().toISOString(); }); update();
    }));
    $("#save-rec")?.addEventListener("click", async (ev) => {
      const stmt = parseMoney(cur, $("#stmt").value);
      if (stmt === null) return toast("Ketik saldo nyata dulu.", true);
      if (!(await moneyLooksOk($("#stmt").closest("section") || document.body))) return;
      const res = await busy(ev.currentTarget, () => db.rpc("fin_save_reconciliation", { p_account: sel.id, p_period: p, p_statement: stmt }));
      if (res) done(num(res.difference) === 0 ? "Rekonsiliasi disimpan. Saldo cocok." : `Rekonsiliasi disimpan dengan selisih ${pm(cur, res.difference)}.`);
    });
    $("#adj-rec")?.addEventListener("click", () => {
      const diff = update();
      if (!diff) return;
      entryDialog("adjust", null, { account: sel.id, amount: Math.abs(diff), direction: diff > 0 ? 1 : -1,
        date: end < todayWib() ? end : todayWib(), description: `Selisih rekonsiliasi ${pLabel(p)} yang tidak ditemukan penyebabnya` });
    });
  }

  // ════════════════════════════════════════════════════════ Rekap Omset
  const SUM_ROWS = [
    ["gross", "Omset kotor"], ["fee", "Potongan biaya", "minus"], ["refund", "Refund", "minus"], ["net", "Omset bersih", "strong"],
    ["expense", "Pengeluaran", "minus"], ["profit", "Laba bersih", "total"],
  ];
  function sumTable(r) {
    const t = r.total && typeof r.total === "object" ? r.total : null;
    const L = { IDR: "Nasional", USD: "Internasional" };
    const cell = (cur, v, kind, lab = L[cur]) => `<td data-label="${lab}" class="${kind === "minus" ? "minus" : ""}${kind === "total" && num(v) < 0 ? " neg" : ""}">${kind === "minus" ? minus(cur, v) : sm(cur, v)}</td>`;
    return `<div class="sum-wrap"><table class="sum tri"><thead><tr><th></th><th>Nasional<small>IDR</small></th><th>Internasional<small>USD</small></th><th>Total gabungan<small>IDR</small></th></tr></thead><tbody>
      ${SUM_ROWS.map(([k, l, kind]) => `<tr class="${kind || ""}"><td>${l}</td>${cell("IDR", r.idr[k], kind)}${cell("USD", r.usd[k], kind)}${t ? cell("IDR", t[k], kind, "Gabungan") : `<td data-label="Gabungan" class="faint">—</td>`}</tr>`).join("")}
      ${num(r.idr.adjust) || num(r.usd.adjust) ? `<tr><td>Penyesuaian (di luar laba)</td><td data-label="Nasional">${pm("IDR", r.idr.adjust)}</td><td data-label="Internasional">${pm("USD", r.usd.adjust)}</td><td data-label="Gabungan">${t ? pm("IDR", t.adjust) : "—"}</td></tr>` : ""}
      </tbody></table></div>`;
  }
  const mixVal = (cur, v, rate) => (cur === "USD" ? num(v) * num(rate) : num(v));
  function productBars(list, rate) {
    const byCode = {};
    list.forEach((x) => { const k = x.product_code || x.name; const o = byCode[k] || (byCode[k] = { name: x.name, IDR: 0, USD: 0, count: 0 }); o[x.currency] += num(x.amount); o.count += num(x.count); });
    const items = Object.values(byCode).map((o) => ({ name: o.name, value: o.IDR + o.USD * num(rate),
      valueText: [o.IDR ? money("IDR", o.IDR) : "", o.USD ? money("USD", o.USD) : ""].filter(Boolean).join(" + "), meta: `${o.count} order` }))
      .sort((a, b) => b.value - a.value);
    return items.length ? hbars(items) : `<p class="muted" style="margin:0">Belum ada order.</p>`;
  }
  function categoryBars(list, rate, cls) {
    const byName = {};
    list.forEach((x) => { const o = byName[x.name] || (byName[x.name] = { name: x.name, IDR: 0, USD: 0, count: 0 }); o[x.currency] += num(x.amount); o.count += num(x.count); });
    const items = Object.values(byName).map((o) => ({ name: o.name, value: o.IDR + o.USD * num(rate),
      valueText: [o.IDR ? money("IDR", o.IDR) : "", o.USD ? money("USD", o.USD) : ""].filter(Boolean).join(" + "), meta: `${o.count} transaksi` }))
      .sort((a, b) => b.value - a.value);
    return items.length ? hbars(items, cls) : `<p class="muted" style="margin:0">Tidak ada.</p>`;
  }
  const TYPE_LABEL = { new: "Langganan baru", renewal: "Perpanjangan", reregister: "Daftar ulang" };
  function typeTable(list) {
    if (!list.length) return `<p class="muted" style="margin:0">Belum ada order.</p>`;
    const rows = {};
    list.forEach((x) => { const o = rows[x.order_type] || (rows[x.order_type] = { count: 0, IDR: 0, USD: 0 }); o.count += num(x.count); o[x.currency] += num(x.amount); });
    return `<table class="sum"><thead><tr><th>Jenis</th><th>Order</th><th>IDR</th><th>USD</th></tr></thead><tbody>
      ${Object.entries(rows).map(([k, o]) => `<tr><td>${TYPE_LABEL[k] || k}</td><td>${o.count}</td><td>${money("IDR", o.IDR)}</td><td>${money("USD", o.USD)}</td></tr>`).join("")}</tbody></table>`;
  }
  function accountTable(list) {
    const l = list.filter((a) => a.closing !== null && a.closing !== undefined);
    if (!l.length) return `<p class="muted" style="margin:0">Buku kas belum dimulai.</p>`;
    return `<div class="sum-wrap"><table class="sum"><thead><tr><th>Akun</th><th>Saldo awal</th><th>Masuk</th><th>Keluar</th><th>Saldo akhir</th></tr></thead><tbody>
      ${l.map((a) => `<tr><td>${esc(a.name)}${a.statement != null ? `<br><small class="${num(a.statement) === num(a.closing) ? "up" : "down"}">${num(a.statement) === num(a.closing) ? "Rekonsiliasi cocok" : "Selisih " + pm(a.currency, num(a.statement) - num(a.closing))}</small>` : ""}</td>
        <td>${sm(a.currency, a.opening)}</td><td>${money(a.currency, a.inflow)}</td><td class="minus">${minus(a.currency, a.outflow)}</td><td><b>${sm(a.currency, a.closing)}</b></td></tr>`).join("")}</tbody></table></div>`;
  }
  const adjList = (list) => list.length ? `<div class="hints">${list.map((a) => `<div class="hint calm">${ic("scale")}<span><b>${pm(a.currency, a.amount)} · ${esc(a.account)} · ${fmtDay(a.date)}</b>${esc(a.description || "")}</span></div>`).join("")}</div>`
    : `<p class="muted" style="margin:0">Tidak ada penyesuaian.</p>`;

  async function viewRekap(p0) {
    const p = isPeriod(p0) ? p0 : shift(thisPeriod(), -1);
    lastPeriod = p;
    const m = await db.rpc("fin_month", { p_period: p });
    const r = m.report, closed = m.status === "closed";
    const t = r.total && typeof r.total === "object" ? r.total : null;
    const netOf = (b) => (b?.total && typeof b.total === "object" ? num(b.total.net) : null);
    const dPrev = t && netOf(m.compare.prev) !== null ? delta(num(t.net), netOf(m.compare.prev)) : null;
    const dYear = t && netOf(m.compare.last_year) ? delta(num(t.net), netOf(m.compare.last_year)) : null;
    const hasUsd = ["gross", "expense", "fee", "refund"].some((k) => num(r.usd[k]));

    let status;
    if (closed) {
      status = `<div class="note ok status-note">${ic("lock")}<span>Ditutup ${fmtDateTime(m.closed_at)}${m.closed_by_name ? " oleh " + esc(m.closed_by_name) : ""}. Rekap ini beku dan tidak berubah lagi.${m.note ? ` Catatan: ${esc(m.note)}` : ""}</span>
        <span class="spacer"></span>${isOwner() && !m.closed_after && !m.year_closed ? `<button class="btn sm" id="reopen">Buka kembali</button>` : ""}</div>`;
    } else if (!m.required) {
      status = `<div class="note status-note">${ic("help")}<span>Bulan ini sebelum buku kas dimulai, jadi tidak perlu ditutup.</span></div>`;
    } else if (!m.ended) {
      status = `<div class="note status-note">${ic("help")}<span>Bulan berjalan. Angka masih bisa berubah. Tutup Bulan bisa dilakukan mulai ${fmtDay(addDays(monthEnd(p), 1), true)}.</span></div>`;
    } else status = closePanel(m, p);

    D.$("#page").innerHTML = top("rekap") + `
      <div class="fin-bar">${stepper("rekap", p)}${periodBadge(m)}<span class="fin-actions">
        <button class="btn sm" id="pdf">${ic("download")}PDF</button><button class="btn sm" id="xls">${ic("download")}Excel</button></span></div>
      ${status}
      <section class="card pad" style="margin-bottom:14px"><div class="card-head"><h2>Rekap Omset ${pLabel(p)}</h2></div>
        ${sumTable(r)}
        <div class="compare">${deltaChip(dPrev, "omset bersih vs " + pLabel(shift(p, -1)))}${deltaChip(dYear, "vs " + pLabel(shift(p, -12)))}
          ${hasUsd ? `<span class="spacer"></span><span>${t ? `${closed ? "Kurs" : "Kurs perkiraan"} ${rateText(r.rate)} per $1` : "Total gabungan muncul setelah kurs diisi."}</span>` : ""}</div>
      </section>
      <div class="fin-grid">
        <div class="fin-col">
          <section class="card pad"><h2>Omset per lini</h2>${lineCard(r, t ? (r.rate || m.rate) : null)}${couponLine(r.coupons)}</section>
          <section class="card pad"><h2>Omset per produk</h2>${productBars(r.by_product, r.rate || m.rate)}</section>
          <section class="card pad"><h2>Pengeluaran per kategori</h2>${categoryBars(r.expense_categories, r.rate || m.rate, "s2")}</section>
        </div>
        <div class="fin-col">
          <section class="card pad"><h2>Jenis order</h2>${typeTable(r.by_type)}</section>
          <section class="card pad"><h2>Toolkit per produk</h2>${toolkitTable(r.toolkits)}</section>
          ${r.income_categories.length ? `<section class="card pad"><h2>Pemasukan lain</h2>${categoryBars(r.income_categories, r.rate || m.rate)}</section>` : ""}
          <section class="card pad"><h2>Penyesuaian</h2>${adjList(r.adjustments)}</section>
        </div>
        <section class="card pad wide"><h2>Saldo per akun</h2>${accountTable(r.accounts)}</section>
      </div>`;

    $("#pdf").onclick = () => printReport(monthDoc(m, p));
    $("#xls").onclick = (ev) => busy(ev.currentTarget, async () => {
      const rows = await db.get("fin_entry_list", `period=eq.${p}&order=entry_date.asc,id.asc`);
      entriesCsv(rows, `rekap-omset-${p}`, summaryCsv(`Rekap Omset ${pLabel(p)}`, r, closed ? `Ditutup ${fmtDateTime(m.closed_at)}` : "Belum ditutup (angka sementara)"));
    });
    $("#reopen")?.addEventListener("click", async (ev) => {
      const v = await modal({
        title: `Buka kembali ${pLabel(p)}?`,
        body: `<p class="muted">Rekap beku disimpan sebagai versi sebelumnya. Transaksi bulan ini bisa diubah lagi, lalu bulan harus ditutup ulang.</p>
          <label class="field"><span>Alasan</span><input type="text" name="reason" placeholder="Contoh: kurs salah ketik"></label>`,
        buttons: [{ label: "Batal", value: null }, { label: "Buka kembali", value: true, cls: "danger solid", submit: true, validate: (x) => (!x.reason.trim() ? "Tulis alasannya." : "") }],
      });
      if (v && await busy(ev.currentTarget, () => db.rpc("fin_reopen_month", { p_period: p, p_reason: v.data.reason.trim() }).then(() => true))) done("Bulan dibuka kembali.");
    });
    $("#close-month")?.addEventListener("click", (ev) => closeMonth(p, ev.currentTarget));
  }

  function closePanel(m, p) {
    const accs = m.accounts.filter((a) => a.required);
    const items = [];
    items.push([!m.open_before.length, "Bulan sebelumnya sudah ditutup",
      m.open_before.length ? `Tutup dulu: ${m.open_before.map((x) => `<a href="#keuangan/rekap/${x}">${pLabel(x)}</a>`).join(", ")}` : ""]);
    accs.forEach((a) => {
      const ok = a.statement != null && num(a.statement) === num(a.system);
      items.push([ok, `Rekonsiliasi ${esc(a.name)}`, ok ? `Saldo ${sm(a.currency, a.system)} cocok`
        : a.statement == null ? `<a href="#keuangan/rekonsiliasi/${p}/${a.id}">Belum direkonsiliasi</a>`
        : `<a href="#keuangan/rekonsiliasi/${p}/${a.id}">Masih selisih ${pm(a.currency, num(a.statement) - num(a.system))}</a>`]);
    });
    const ready = items.every((x) => x[0]);
    return `<section class="card pad" style="margin-bottom:14px"><h2>Tutup Bulan ${pLabel(p)}</h2>
      <ul class="checklist">${items.map(([ok, l, sub]) => `<li><span class="st-dot ${ok ? "ok" : "bad"}">${ok ? ic("check") : "!"}</span><span class="grow">${l}${sub ? `<small>${sub}</small>` : ""}</span></li>`).join("")}</ul>
      <div class="close-row">
        <label class="field"><span>Kurs USD ke IDR untuk ${pLabel(p)}</span><div class="money-input"><span>Rp</span><input type="text" inputmode="decimal" data-money="rate" id="close-rate" value="${m.rate ? esc(num(m.rate)) : ""}" placeholder="Contoh: 16250"></div></label>
        <button class="btn primary" id="close-month"${ready ? "" : " disabled"}>${ic("lock")}Tutup Bulan</button>
      </div>
      <div class="help">Misalnya kurs tengah Bank Indonesia pada ${fmtDay(monthEnd(p), true)}. Dipakai untuk menjumlahkan Dolar ke total gabungan bulan ini.</div>
      ${ready ? "" : `<p class="faint" style="margin:8px 0 0">Selesaikan yang bertanda merah dulu.</p>`}
    </section>`;
  }

  async function closeMonth(p, btn) {
    const rate = parseRate($("#close-rate").value);
    if (!rate) return toast("Isi kurs USD ke IDR.", true);
    if (!(await moneyLooksOk($("#close-rate").closest("section") || document.body))) return;
    const preview = await db.rpc("fin_month", { p_period: p, p_rate: rate });
    const t = preview.report.total;
    const ok = await confirmBox(`Tutup ${pLabel(p)}?`,
      `Rekap dibekukan dengan kurs <b>${rateText(rate)}</b>. ${t ? `Omset bersih gabungan <b>${money("IDR", t.net)}</b>, laba bersih <b>${sm("IDR", t.profit)}</b>.` : ""}
       <br><br>Setelah ditutup, transaksi bulan ini tidak bisa diubah. Hanya pemilik yang bisa membukanya kembali.`, "Tutup Bulan");
    if (!ok) return;
    if (await busy(btn, () => db.rpc("fin_close_month", { p_period: p, p_rate: rate }).then(() => true))) done(`${pLabel(p)} ditutup.`);
  }

  // ════════════════════════════════════════════════════════ Tutup Buku
  async function viewTutupBuku(y0) {
    const year = /^\d{4}$/.test(y0 || "") ? Number(y0) : Number(shift(thisPeriod(), -1).slice(0, 4));
    const y = await db.rpc("fin_year", { p_year: year });
    const r = y.report, closed = y.status === "closed";
    const months = y.months;
    const pending = months.filter((x) => x.required && x.status !== "closed");
    const ready = y.ended && !pending.length && !closed;
    const rate = Number(S.dash?.fin_rate) || 0;
    const need = Object.fromEntries(months.map((x) => [x.period, x.required]));
    const hasData = (x) => ["idr", "usd"].some((c) => ["gross", "expense", "adjust"].some((k) => num(x[c]?.[k])));
    const shown = r.months.filter((x) => need[x.period] || hasData(x));

    D.$("#page").innerHTML = top("tutup-buku") + `
      <div class="fin-bar"><div class="fin-step">
          <button type="button" class="icon-btn" data-go="keuangan/tutup-buku/${year - 1}" title="Tahun sebelumnya">${ic("left")}</button><b>Tahun ${year}</b>
          <button type="button" class="icon-btn" data-go="keuangan/tutup-buku/${year + 1}" title="Tahun berikutnya"${year >= Number(todayWib().slice(0, 4)) ? " disabled" : ""}>${ic("chevron")}</button></div>
        ${closed ? `<span class="badge ok">${ic("lock")}Sudah Tutup Buku</span>` : y.ended ? `<span class="badge warn">Belum Tutup Buku</span>` : `<span class="badge info">Tahun berjalan</span>`}
        <span class="fin-actions"><button class="btn sm" id="pdf">${ic("download")}PDF</button><button class="btn sm" id="xls">${ic("download")}Excel</button></span></div>
      ${closed ? `<div class="note ok status-note">${ic("lock")}<span>Tutup Buku ${fmtDateTime(y.closed_at)}${y.closed_by_name ? " oleh " + esc(y.closed_by_name) : ""}. Laporan Tahunan ini beku. Saldo akhir 31 Desember menjadi saldo awal ${year + 1}.</span>
          <span class="spacer"></span>${y.is_owner ? `<button class="btn sm" id="reopen-year">Buka kembali</button>` : ""}</div>` : ""}
      <div class="months">${months.map((x) => {
        const st = x.status === "closed" ? "closed" : x.future ? "future" : x.required ? "open" : "skip";
        const txt = st === "closed" ? `${ic("check")}Ditutup` : st === "open" ? "Belum ditutup" : st === "future" ? "Belum selesai" : "Tidak perlu";
        return `<button type="button" class="mtile ${st}" data-go="keuangan/rekap/${x.period}"><b>${BULAN_PANJANG[Number(x.period.slice(5)) - 1]}</b><span>${txt}</span></button>`;
      }).join("")}</div>
      ${closed ? "" : `<section class="card pad" style="margin-bottom:14px"><h2>Tutup Buku ${year}</h2>
        <ul class="checklist">
          <li><span class="st-dot ${y.ended ? "ok" : "bad"}">${y.ended ? ic("check") : "!"}</span><span class="grow">Tahun ${year} sudah selesai${y.ended ? "" : `<small>Tutup Buku bisa dilakukan mulai 1 Januari ${year + 1}.</small>`}</span></li>
          <li><span class="st-dot ${pending.length ? "bad" : "ok"}">${pending.length ? "!" : ic("check")}</span><span class="grow">Semua bulan sudah ditutup${pending.length ? `<small>Belum: ${pending.map((x) => `<a href="#keuangan/rekap/${x.period}">${pLabel(x.period, true)}</a>`).join(", ")}</small>` : ""}</span></li>
          <li><span class="st-dot ${y.recurring_due ? "bad" : "ok"}">${y.recurring_due ? "!" : ic("check")}</span><span class="grow">Pengeluaran rutin sudah dicatat${y.recurring_due ? `<small>${y.recurring_due} masih jatuh tempo. <a href="#keuangan">Lihat Ringkasan</a></small>` : ""}</span></li>
        </ul>
        ${y.is_owner ? `<button class="btn primary" id="close-year"${ready ? "" : " disabled"}>${ic("book")}Tutup Buku ${year}</button>`
          : `<p class="muted" style="margin:0">Tutup Buku dilakukan oleh pemilik. Draf Laporan Tahunan di bawah bisa diperiksa dulu.</p>`}
      </section>`}
      <section class="card pad" style="margin-bottom:14px"><div class="card-head"><h2>Laporan Tahunan ${year}${closed ? "" : " <small>draf</small>"}</h2></div>
        ${sumTable(r)}
        <p class="foot-note">Total gabungan setahun = jumlah total gabungan tiap bulan dengan kurs bulannya masing-masing.</p></section>
      <div class="fin-grid">
        <section class="card pad wide"><h2>Per bulan</h2>${shown.length ? `${legend(["Omset bersih", "Pengeluaran"])}<div class="viz" id="year-chart"></div>` : `<p class="muted" style="margin:0">Buku kas belum dimulai di tahun ini.</p>`}
          <div class="sum-wrap mt"><table class="sum"><thead><tr><th>Bulan</th><th>Omset bersih</th><th>Pengeluaran</th><th>Laba bersih</th><th>Kurs</th></tr></thead><tbody>
          ${shown.map((x) => { const tt = x.total && typeof x.total === "object" ? x.total : null; return `<tr><td>${pLabel(x.period, true)}${x.closed ? "" : ` <small class="faint">sementara</small>`}</td>
            <td>${tt ? money("IDR", tt.net) : "—"}</td><td class="minus">${tt ? minus("IDR", tt.expense) : "—"}</td><td${tt && num(tt.profit) < 0 ? ' class="neg"' : ""}>${tt ? sm("IDR", tt.profit) : "—"}</td>
            <td>${x.rate ? Number(x.rate).toLocaleString("id-ID") : "—"}</td></tr>`; }).join("")}</tbody></table></div></section>
        <section class="card pad wide"><h2>Omset per lini</h2>${lineCard(r, null)}${couponLine(r.coupons)}<h2 class="mt">Toolkit per produk</h2>${toolkitTable(r.toolkits)}</section>
        <section class="card pad"><h2>Omset per produk</h2>${productBars(r.by_product, rate)}</section>
        <section class="card pad"><h2>Member sepanjang tahun</h2><div class="stat-tiles">
          <div><span>Langganan baru</span><b>${r.members.new}</b></div><div><span>Perpanjangan</span><b>${r.members.renewal}</b></div>
          <div><span>Daftar ulang</span><b>${r.members.reregister}</b></div><div><span>Refund</span><b>${r.members.refund}</b></div></div>
          <h2 class="mt">Pengeluaran per kategori</h2>${categoryBars(r.expense_categories, rate, "s2")}</section>
        <section class="card pad wide"><h2>Saldo per akun</h2>${accountTable(r.accounts)}</section>
        <section class="card pad wide"><h2>Penyesuaian sepanjang tahun</h2>${adjList(r.adjustments)}</section>
      </div>`;
    if (shown.length) columns($("#year-chart"), shown.map((x) => {
      const tt = x.total && typeof x.total === "object" ? x.total : null;
      return { label: BULAN[Number(x.period.slice(5)) - 1], sub: pLabel(x.period), a: tt ? num(tt.net) : num(x.idr?.net), b: tt ? num(tt.expense) : num(x.idr?.expense),
        note: x.closed ? "Rekap beku" : "Sementara" };
    }), ["Omset bersih", "Pengeluaran"]);

    $("#pdf").onclick = () => printReport(yearDoc(y, year));
    $("#xls").onclick = (ev) => busy(ev.currentTarget, async () => {
      const rows = await db.get("fin_entry_list", `entry_date=gte.${year}-01-01&entry_date=lte.${year}-12-31&order=entry_date.asc,id.asc`);
      const monthsCsv = [[], ["Per bulan"], ["Bulan", "Omset bersih (IDR gabungan)", "Pengeluaran", "Laba bersih", "Kurs", "Status"],
        ...r.months.map((x) => { const tt = x.total && typeof x.total === "object" ? x.total : {}; return [pLabel(x.period), csvNum("IDR", tt.net), csvNum("IDR", tt.expense), csvNum("IDR", tt.profit), x.rate || "", x.closed ? "Ditutup" : "Sementara"]; })];
      entriesCsv(rows, `laporan-tahunan-${year}`, [...summaryCsv(`Laporan Tahunan ${year}`, r, closed ? `Tutup Buku ${fmtDateTime(y.closed_at)}` : "Draf"), ...monthsCsv]);
    });
    $("#close-year")?.addEventListener("click", async (ev) => {
      const v = await modal({
        title: `Tutup Buku ${year}?`,
        body: `<p>Laporan Tahunan ${year} dibekukan dan seluruh tahun dikunci. Saldo akhir 31 Desember menjadi saldo awal ${year + 1}.</p>
          <label class="field"><span>Ketik <b>${year}</b> untuk konfirmasi</span><input type="text" name="confirm" inputmode="numeric" autocomplete="off"></label>`,
        buttons: [{ label: "Batal", value: null }, { label: "Tutup Buku", value: true, cls: "primary", submit: true, validate: (x) => (x.confirm.trim() !== String(year) ? "Tahun yang diketik tidak sama." : "") }],
      });
      if (v && await busy(ev.currentTarget, () => db.rpc("fin_close_year", { p_year: year, p_confirm: Number(v.data.confirm) }).then(() => true))) done(`Tutup Buku ${year} selesai.`);
    });
    $("#reopen-year")?.addEventListener("click", async (ev) => {
      const v = await modal({
        title: `Buka kembali tahun ${year}?`,
        body: `<p class="muted">Laporan Tahunan saat ini disimpan sebagai versi sebelumnya.</p><label class="field"><span>Alasan</span><input type="text" name="reason"></label>`,
        buttons: [{ label: "Batal", value: null }, { label: "Buka kembali", value: true, cls: "danger solid", submit: true, validate: (x) => (!x.reason.trim() ? "Tulis alasannya." : "") }],
      });
      if (v && await busy(ev.currentTarget, () => db.rpc("fin_reopen_year", { p_year: year, p_reason: v.data.reason.trim() }).then(() => true))) done(`Tahun ${year} dibuka kembali.`);
    });
  }

  // ════════════════════════════════════════════════════════ Pengaturan
  async function viewPengaturan() {
    const [recs, settings, periods] = await Promise.all([
      db.get("fin_recurring", "order=active.desc,next_due"),
      db.get("settings", "key=in.(fin_fx_usd_idr,fin_start_date)&select=key,value"),
      db.get("fin_periods", "status=eq.closed&select=period&order=period.desc&limit=1"),
    ]);
    const st = Object.fromEntries(settings.map((x) => [x.key, x.value]));
    const owner = isOwner();
    const catCol = (kind, title) => `<div><h3>${title}</h3>${FIN.categories.filter((c) => c.kind === kind).map((c) => `<div class="set-row${c.active ? "" : " off"}">
        <span class="grow"><b>${esc(c.name)}</b>${c.code === "order" ? `<small>Otomatis dari order</small>` : !c.active ? `<small>Disembunyikan</small>` : ""}</span>
        <button class="btn ghost sm" data-cat-edit="${c.id}">Ubah</button></div>`).join("")}
      <div class="add-line"><input type="text" placeholder="Kategori baru" data-cat-new="${kind}"><button class="btn sm" data-cat-add="${kind}">${ic("plus")}Tambah</button></div></div>`;

    D.$("#page").innerHTML = top("pengaturan", "Akun kas, kategori, pengeluaran rutin, kurs, dan impor data lama.") + `
      <div class="fin-grid">
        <section class="card pad"><div class="card-head"><h2>Akun kas</h2><span class="spacer"></span>${owner ? `<button class="btn sm" id="acc-add">${ic("plus")}Tambah akun</button>` : ""}</div>
          ${FIN.accounts.map((a) => `<div class="set-row${a.active ? "" : " off"}"><span class="acc-ic ${a.currency}">${ic("wallet")}</span>
            <span class="grow"><b>${esc(a.name)} ${a.is_default ? `<span class="badge ok">Bawaan ${a.currency}</span>` : `<span class="badge">${a.currency}</span>`}</b>
              <small>${ACC_KIND[a.kind] || a.kind} · saldo awal ${sm(a.currency, a.opening_balance)} pada ${fmtDay(a.opening_date)}${a.active ? "" : " · tidak aktif"}</small></span>
            ${owner ? `<button class="btn ghost sm" data-acc-edit="${a.id}">Ubah</button>` : ""}</div>`).join("")}
          ${owner ? "" : `<p class="faint" style="margin:8px 0 0">Akun kas dan saldo awal diubah oleh pemilik.</p>`}
        </section>
        <section class="card pad"><h2>Kurs dan buku kas</h2>
          <form id="rate-form" class="close-row">
            <label class="field"><span>Kurs USD ke IDR terakhir</span><div class="money-input"><span>Rp</span><input type="text" inputmode="decimal" data-money="rate" name="rate" value="${st.fin_fx_usd_idr ? esc(num(st.fin_fx_usd_idr)) : ""}" placeholder="Contoh: 16250"></div></label>
            <button class="btn" type="submit">Simpan kurs</button></form>
          <div class="help">Dipakai sebagai perkiraan total gabungan bulan yang belum ditutup. Saat Tutup Bulan, kurs bulan itu diisi sendiri.</div>
          <dl class="kv mt"><dt>Buku kas dimulai</dt><dd>${fmtDay(st.fin_start_date, true)}</dd>
            <dt>Terakhir Tutup Bulan</dt><dd>${periods.length ? pLabel(periods[0].period) : "Belum ada"}</dd></dl>
        </section>
        <section class="card pad wide"><h2>Kategori</h2><div class="cat-cols">${catCol("expense", "Pengeluaran")}${catCol("income", "Pemasukan lain")}</div></section>
        <section class="card pad"><div class="card-head"><h2>Pengeluaran rutin</h2><span class="spacer"></span><button class="btn sm" id="rec-add">${ic("plus")}Tambah</button></div>
          ${recs.length ? recs.map((x) => { const a = accById(x.account_id); return `<div class="set-row${x.active ? "" : " off"}">
            <span class="grow"><b>${esc(x.name)}</b><small>${money(a?.currency || "IDR", x.amount)} · ${x.every === "month" ? "bulanan" : "tahunan"} · berikutnya ${fmtDay(x.next_due)}${x.active ? "" : " · berhenti"}</small></span>
            ${x.active && x.next_due <= todayWib() ? `<button class="btn sm primary" data-rec-record="${x.id}">Catat</button>` : ""}
            <button class="btn ghost sm" data-rec-edit="${x.id}">Ubah</button></div>`; }).join("")
            : `<p class="muted" style="margin:0">Belum ada. Contoh: domain tiap tahun, server tiap bulan. Saat jatuh tempo, muncul di Ringkasan untuk dicatat.</p>`}
        </section>
        <section class="card pad"><h2>Impor data lama</h2>
          <p class="muted" style="margin-top:0">Untuk memasukkan pemasukan dan pengeluaran lama sekaligus, misalnya Januari–November 2026, dari file CSV (bisa dibuat di Excel).</p>
          <div class="flex"><button class="btn" id="tpl">${ic("download")}Unduh templat</button><button class="btn primary" id="imp">${ic("upload")}Pilih file CSV</button></div>
          <p class="help">Kolom: Tanggal; Jenis (Pemasukan/Pengeluaran); Kategori; Jumlah; Mata Uang (IDR/USD); Akun; Keterangan. Semua baris masuk atau tidak sama sekali.</p>
        </section>
      </div>`;
    const recsById = Object.fromEntries(recs.map((x) => [x.id, x]));
    $("#rate-form").onsubmit = async (e) => {
      e.preventDefault();
      const v = parseRate(e.target.rate.value);
      if (!v) return toast("Isi kurs dengan angka.", true);
      if (!(await moneyLooksOk(e.target))) return;
      if (await busy(e.submitter, () => db.rpc("set_setting", { p_key: "fin_fx_usd_idr", p_value: v }).then(() => true))) done("Kurs disimpan.");
    };
    $("#acc-add")?.addEventListener("click", () => accountDialog(null));
    $$("[data-acc-edit]").forEach((b) => b.onclick = () => accountDialog(accById(b.dataset.accEdit)));
    $$("[data-cat-edit]").forEach((b) => b.onclick = () => categoryDialog(FIN.categories.find((c) => c.id === Number(b.dataset.catEdit))));
    $$("[data-cat-add]").forEach((b) => b.onclick = async () => {
      const inp = $(`[data-cat-new="${b.dataset.catAdd}"]`);
      if (!inp.value.trim()) return inp.focus();
      if (await busy(b, () => db.rpc("fin_save_category", { p: { kind: b.dataset.catAdd, name: inp.value.trim() } }).then(() => true))) done("Kategori ditambahkan.");
    });
    $("#rec-add").onclick = () => recurringDialog(null);
    $$("[data-rec-edit]").forEach((b) => b.onclick = () => recurringDialog(recsById[b.dataset.recEdit]));
    $("#tpl").onclick = () => download("templat-impor-keuangan.csv", csvText([
      ["Tanggal", "Jenis", "Kategori", "Jumlah", "Mata Uang", "Akun", "Keterangan"],
      ["2026-11-05", "Pengeluaran", "Server & hosting", "150000", "IDR", "", "Contoh: hosting bulan November"],
      ["2026-11-12", "Pemasukan", "Jasa custom", "25", "USD", "", "Contoh: jasa kit custom"]]));
    $("#imp").onclick = () => importCsv();
  }

  async function accountDialog(a) {
    const r = await modal({
      title: a ? `Ubah ${a.name}` : "Tambah akun kas",
      body: `<label class="field"><span>Nama akun</span><input type="text" name="name" value="${esc(a?.name || "")}" placeholder="Contoh: Rekening BCA"></label>
        <div class="row2"><label class="field"><span>Mata uang</span>${a ? `<input type="text" readonly value="${a.currency}">` : `<select name="currency"><option value="IDR">IDR (Nasional)</option><option value="USD">USD (Internasional)</option></select>`}</label>
          <label class="field"><span>Jenis</span><select name="kind">${Object.entries(ACC_KIND).map(([k, l]) => `<option value="${k}"${(a?.kind || "bank") === k ? " selected" : ""}>${l}</option>`).join("")}</select></label></div>
        <div class="row2"><label class="field"><span>Saldo awal</span><div class="money-input"><span id="ob-cur">${(a?.currency || "IDR") === "USD" ? "USD" : "Rp"}</span><input type="text" inputmode="decimal" name="opening_balance" value="${esc(a ? num(a.opening_balance) : 0)}"></div></label>
          <label class="field"><span>Pada tanggal</span><input type="date" name="opening_date" value="${a?.opening_date || todayWib()}"></label></div>
        <div class="help" style="margin:-6px 0 12px">Saldo nyata di rekening/PayPal pada awal tanggal itu. Transaksi sebelum tanggal ini tidak mengubah saldo.</div>
        <label class="choice"><input type="checkbox" name="is_default" value="1"${a?.is_default ? " checked" : ""}><span><b>Akun bawaan</b><br><span class="muted">Order dengan mata uang ini otomatis masuk ke akun ini.</span></span></label>
        ${a ? `<label class="choice"><input type="checkbox" name="active" value="1"${a.active ? " checked" : ""}><span><b>Aktif</b><br><span class="muted">Akun tidak aktif tidak bisa dipilih untuk transaksi baru.</span></span></label>` : ""}`,
      buttons: [{ label: "Batal", value: null }, { label: "Simpan", value: true, cls: "primary", submit: true, validate: (x) => (!x.name.trim() ? "Isi nama akun." : "") }],
      onOpen: (f) => { const s = f.querySelector("[name=currency]"); if (s) s.onchange = () => { f.querySelector("#ob-cur").textContent = prefix(s.value); }; },
    });
    if (!r) return;
    const x = r.data, cur = a?.currency || x.currency;
    const ok = await busy(null, () => db.rpc("fin_save_account", { p: {
      id: a?.id, name: x.name.trim(), currency: cur, kind: x.kind, opening_balance: parseMoney(cur, String(x.opening_balance).replace(/^-/, "")) * (String(x.opening_balance).trim().startsWith("-") ? -1 : 1),
      opening_date: x.opening_date, is_default: !!x.is_default, active: a ? !!x.active : true } }).then(() => true));
    if (ok) done("Akun disimpan.");
  }

  async function categoryDialog(c) {
    const r = await modal({
      title: `Ubah kategori`,
      body: `<label class="field"><span>Nama</span><input type="text" name="name" value="${esc(c.name)}"></label>
        ${c.code === "order" ? "" : `<label class="choice"><input type="checkbox" name="active" value="1"${c.active ? " checked" : ""}><span><b>Tampilkan</b><br><span class="muted">Kategori yang disembunyikan tidak muncul saat mencatat, tetapi transaksi lamanya tetap.</span></span></label>`}`,
      buttons: [{ label: "Batal", value: null }, { label: "Simpan", value: true, cls: "primary", submit: true, validate: (x) => (!x.name.trim() ? "Isi nama kategori." : "") }],
    });
    if (r && await busy(null, () => db.rpc("fin_save_category", { p: { id: c.id, name: r.data.name.trim(), active: c.code === "order" ? true : !!r.data.active } }).then(() => true))) done("Kategori disimpan.");
  }

  async function recurringDialog(x) {
    const cats = FIN.categories.filter((c) => c.kind === "expense" && (c.active || c.id === x?.category_id));
    const accs = FIN.accounts.filter((a) => a.active || a.id === x?.account_id);
    const r = await modal({
      title: x ? `Ubah ${x.name}` : "Tambah pengeluaran rutin",
      body: `<label class="field"><span>Nama</span><input type="text" name="name" value="${esc(x?.name || "")}" placeholder="Contoh: Domain dzerofour"></label>
        <div class="row2"><label class="field"><span>Jumlah</span><div class="money-input"><span id="rec-cur">${prefix(accById(x?.account_id || accs[0]?.id)?.currency)}</span><input type="text" inputmode="decimal" name="amount" value="${esc(x ? num(x.amount) : "")}"></div></label>
          <label class="field"><span>Setiap</span><select name="every"><option value="month"${x?.every === "year" ? "" : " selected"}>Bulan</option><option value="year"${x?.every === "year" ? " selected" : ""}>Tahun</option></select></label></div>
        <div class="row2"><label class="field"><span>Kategori</span><select name="category">${cats.map((c) => `<option value="${c.id}"${x?.category_id === c.id ? " selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label>
          <label class="field"><span>Dibayar dari</span><select name="account">${accs.map((a) => `<option value="${a.id}"${x?.account_id === a.id ? " selected" : ""}>${esc(a.name)} (${a.currency})</option>`).join("")}</select></label></div>
        <label class="field"><span>Jatuh tempo berikutnya</span><input type="date" name="next_due" value="${x?.next_due || todayWib()}"></label>
        ${x ? `<label class="choice"><input type="checkbox" name="active" value="1"${x.active ? " checked" : ""}><span><b>Masih berjalan</b></span></label>` : ""}`,
      buttons: [{ label: "Batal", value: null }, { label: "Simpan", value: true, cls: "primary", submit: true,
        validate: (v) => !v.name.trim() ? "Isi nama." : !(parseMoney(accById(v.account)?.currency, v.amount) > 0) ? "Isi jumlah." : !v.next_due ? "Isi tanggal." : "" }],
      onOpen: (f) => { const s = f.querySelector("[name=account]"); s.onchange = () => { f.querySelector("#rec-cur").textContent = prefix(accById(s.value)?.currency); }; },
    });
    if (!r) return;
    const v = r.data;
    const ok = await busy(null, () => db.rpc("fin_save_recurring", { p: {
      id: x?.id, name: v.name.trim(), category_id: Number(v.category), account_id: Number(v.account), amount: parseMoney(accById(v.account)?.currency, v.amount),
      every: v.every, next_due: v.next_due, active: x ? !!v.active : true } }).then(() => true));
    if (ok) done("Pengeluaran rutin disimpan.");
  }

  // ════════════════════════════════════════════════════════ CSV (Excel) & PDF
  const csvCell = (v) => { const s = String(v ?? ""); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csvText = (rows) => "﻿" + rows.map((r) => r.map(csvCell).join(";")).join("\r\n");
  const csvNum = (cur, v) => (v === undefined || v === null || v === "" ? "" : cur === "USD" ? String(Number(v)).replace(".", ",") : String(Math.round(Number(v))));
  function download(name, text) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function summaryCsv(title, r, status) {
    const t = r.total && typeof r.total === "object" ? r.total : null;
    return [[title], ["Status", status], ["Kurs USD ke IDR", r.rate || ""], [],
      ["Ringkasan", "Nasional (IDR)", "Internasional (USD)", "Total gabungan (IDR)"],
      ...SUM_ROWS.map(([k, l]) => [l, csvNum("IDR", r.idr[k]), csvNum("USD", r.usd[k]), t ? csvNum("IDR", t[k]) : ""]),
      ["Jumlah order", r.idr.order_count, r.usd.order_count, t ? t.order_count : ""], [],
      ["Omset bersih per lini", "Order", "Nasional (IDR)", "Internasional (USD)"],
      ...Object.entries(lineSums(r.lines)).filter(([k, o]) => k !== "lain" || num(o.IDR) || num(o.USD))
        .map(([k, o]) => [k === "member" ? "Membership" : k === "toolkit" ? "Toolkit" : "Order tanpa produk", o.count, csvNum("IDR", o.IDR), csvNum("USD", o.USD)]),
      ...(r.toolkits || []).length ? [[], ["Toolkit per produk", "Mata uang", "Terjual", "Jumlah"], ...r.toolkits.map((x) => [x.name, x.currency, x.count, csvNum(x.currency, x.amount)])] : [],
      ...(r.coupons || []).length ? [[], ["Diskon kupon", "Mata uang", "Kupon", "Potongan"], ...r.coupons.map((x) => ["Kupon dipakai", x.currency, x.count, csvNum(x.currency, x.discount)])] : [],
      [],
      ["Saldo per akun", "Mata uang", "Saldo awal", "Masuk", "Keluar", "Saldo akhir", "Saldo nyata"],
      ...r.accounts.filter((a) => a.closing != null).map((a) => [a.name, a.currency, csvNum(a.currency, a.opening), csvNum(a.currency, a.inflow), csvNum(a.currency, a.outflow), csvNum(a.currency, a.closing), csvNum(a.currency, a.statement)])];
  }
  function entriesCsv(rows, name, before = []) {
    const lines = [...before, ...(before.length ? [[], ["Transaksi"]] : []),
      ["Tanggal", "Jenis", "Akun", "Mata Uang", "Masuk", "Keluar", "Kategori", "Order", "Pembeli", "Keterangan", "Dicocokkan", "Status"],
      ...rows.map((e) => [String(e.entry_date).slice(0, 10), KIND[e.kind]?.label || e.kind, e.account_name, e.currency,
        e.direction > 0 ? csvNum(e.currency, e.amount) : "", e.direction < 0 ? csvNum(e.currency, e.amount) : "", e.category_name || "",
        e.order_code || "", [e.party_name, e.party_email].filter(Boolean).join(" "), e.description || "", e.matched_at ? "Ya" : "",
        e.void_at ? `Dibatalkan: ${e.void_reason}` : ""])];
    download(`${name}.csv`, csvText(lines));
    toast(`${rows.length} transaksi diunduh.`);
  }

  // Impor CSV: pemisah ; atau , · tanggal YYYY-MM-DD atau DD/MM/YYYY · angka 150.000 atau 150000.
  function parseCsv(text) {
    const delim = (text.split(/\r?\n/)[0].match(/;/g) || []).length >= (text.split(/\r?\n/)[0].match(/,/g) || []).length ? ";" : ",";
    const out = []; let row = [], cell = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
      else if (ch === '"') q = true;
      else if (ch === delim) { row.push(cell); cell = ""; }
      else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); out.push(row); row = []; cell = ""; }
      else cell += ch;
    }
    if (cell || row.length) { row.push(cell); out.push(row); }
    return out.filter((r) => r.some((c) => c.trim()));
  }
  function importCsv() {
    const inp = document.createElement("input"); inp.type = "file"; inp.accept = ".csv,text/csv";
    inp.onchange = async () => {
      const f = inp.files?.[0]; if (!f) return;
      const rows = parseCsv((await f.text()).replace(/^﻿/, ""));
      const body = rows[0] && /tanggal/i.test(rows[0][0]) ? rows.slice(1) : rows;
      const toDate = (s) => { const t = s.trim(); const m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/); return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : t; };
      const items = body.map((c) => {
        const cur = (c[4] || "IDR").trim().toUpperCase() === "USD" ? "USD" : "IDR";
        return { date: toDate(c[0] || ""), kind: /^pengeluaran|^expense/i.test((c[1] || "").trim()) ? "expense" : /^pemasukan|^income/i.test((c[1] || "").trim()) ? "income" : (c[1] || "").trim(),
          category: (c[2] || "").trim(), amount: parseMoney(cur, c[3]), currency: cur, account: (c[5] || "").trim(), description: (c[6] || "").trim() };
      });
      if (!items.length) return toast("File kosong.", true);
      const tot = (k, cur) => items.filter((x) => x.kind === k && x.currency === cur).reduce((s, x) => s + num(x.amount), 0);
      const ok = await confirmBox(`Impor ${items.length} baris?`,
        `Pemasukan: ${money("IDR", tot("income", "IDR"))} + ${money("USD", tot("income", "USD"))}<br>Pengeluaran: ${money("IDR", tot("expense", "IDR"))} + ${money("USD", tot("expense", "USD"))}
         <br><br><span class="muted">Kategori yang tidak dikenal masuk ke Lain-lain. Akun kosong memakai akun bawaan sesuai mata uang.</span>`, "Impor");
      if (!ok) return;
      const n = await busy(null, () => db.rpc("fin_import_entries", { p_rows: items }));
      if (n) done(`${n} transaksi diimpor.`);
    };
    inp.click();
  }

  // PDF: halaman cetak di tab baru. Di HP/laptop pilih "Simpan sebagai PDF" pada dialog cetak.
  function printReport(doc) {
    const w = window.open("", "_blank");
    if (!w) return toast("Browser memblokir jendela baru. Izinkan pop-up untuk panel ini.", true);
    const logo = new URL("assets/logo.png", location.href).href;
    w.document.write(`<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(doc.title)}</title>
      <style>
        @page { size: A4; margin: 14mm 14mm 16mm; }
        * { box-sizing: border-box; }
        body { font-family: "Segoe UI", system-ui, Roboto, Arial, sans-serif; color: #16202a; margin: 0; padding: 24px; font-size: 12.5px; line-height: 1.45; }
        header { display: flex; align-items: center; gap: 14px; border-bottom: 2px solid #16202a; padding-bottom: 12px; margin-bottom: 16px; }
        header img { height: 28px; background: #10171f; padding: 5px 8px; border-radius: 6px; }
        h1 { font-size: 19px; margin: 0; } header p { margin: 2px 0 0; color: #5d6b79; }
        h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .5px; color: #5d6b79; margin: 18px 0 6px; }
        table { width: 100%; border-collapse: collapse; }
        th { text-align: right; font-size: 11px; color: #5d6b79; font-weight: 600; padding: 4px 0 6px 10px; border-bottom: 1px solid #cfd6de; }
        th:first-child, td:first-child { text-align: left; padding-left: 0; }
        td { text-align: right; padding: 5px 0 5px 10px; border-bottom: 1px solid #edf0f3; font-variant-numeric: tabular-nums; }
        tr.strong td { font-weight: 700; } tr.total td { font-weight: 800; font-size: 13.5px; border-top: 2px solid #16202a; border-bottom: 0; }
        .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0 24px; }
        .muted { color: #5d6b79; } .foot { margin-top: 22px; color: #8a96a3; font-size: 11px; border-top: 1px solid #e4e8ed; padding-top: 8px; }
        .bar { display: flex; justify-content: flex-end; gap: 8px; margin-bottom: 14px; }
        .bar button { font: inherit; padding: 8px 14px; border-radius: 8px; border: 1px solid #cfd6de; background: #0b8f61; color: #fff; font-weight: 600; cursor: pointer; }
        @media print { .bar { display: none; } body { padding: 0; } }
      </style></head><body>
      <div class="bar"><button onclick="print()">Cetak / Simpan PDF</button></div>
      <header><img src="${esc(logo)}" alt=""><div><h1>${esc(doc.title)}</h1><p>${doc.subtitle}</p></div></header>
      ${doc.body}
      <div class="foot">Dibuat dari D04 Admin, ${esc(fmtDateTime(new Date().toISOString()))}. Nasional = Rupiah, Internasional = Dolar AS. Total gabungan = IDR + USD × kurs.</div>
      <script>window.onload = function () { setTimeout(function () { print(); }, 300); };<\/script></body></html>`);
    w.document.close();
  }
  function docSum(r) {
    const t = r.total && typeof r.total === "object" ? r.total : null;
    return `<table><thead><tr><th></th><th>Nasional (IDR)</th><th>Internasional (USD)</th><th>Total gabungan (IDR)</th></tr></thead><tbody>
      ${SUM_ROWS.map(([k, l, kind]) => `<tr class="${kind || ""}"><td>${l}</td><td>${kind === "minus" ? minus("IDR", r.idr[k]) : sm("IDR", r.idr[k])}</td>
        <td>${kind === "minus" ? minus("USD", r.usd[k]) : sm("USD", r.usd[k])}</td><td>${t ? (kind === "minus" ? minus("IDR", t[k]) : sm("IDR", t[k])) : "—"}</td></tr>`).join("")}
      <tr><td>Jumlah order</td><td>${r.idr.order_count}</td><td>${r.usd.order_count}</td><td>${t ? t.order_count : "—"}</td></tr></tbody></table>`;
  }
  const docList = (list, cols) => list.length ? `<table><thead><tr>${cols.map((c) => `<th>${c[0]}</th>`).join("")}</tr></thead><tbody>
      ${list.map((x) => `<tr>${cols.map((c) => `<td>${c[1](x)}</td>`).join("")}</tr>`).join("")}</tbody></table>` : `<p class="muted">Tidak ada.</p>`;
  const docCommon = (r) => `
    <h2>Omset bersih per lini</h2>${docList(Object.entries(lineSums(r.lines)).filter(([k, o]) => k !== "lain" || num(o.IDR) || num(o.USD)),
      [["Lini", ([k]) => (k === "member" ? "Membership" : k === "toolkit" ? "Toolkit" : "Order tanpa produk")], ["Order", ([, o]) => o.count],
       ["Nasional (IDR)", ([, o]) => sm("IDR", o.IDR)], ["Internasional (USD)", ([, o]) => sm("USD", o.USD)]])}
    ${couponText(r.coupons) ? `<p class="muted">Diskon kupon: ${couponText(r.coupons)}.</p>` : ""}
    <div class="grid">
      <div><h2>Toolkit per produk</h2>${docList(r.toolkits || [], [["Toolkit", (x) => esc(x.name)], ["Terjual", (x) => x.count], ["Jumlah", (x) => money(x.currency, x.amount)]])}</div>
      <div></div>
      <div><h2>Omset per produk</h2>${docList(r.by_product, [["Produk", (x) => esc(x.name)], ["Order", (x) => x.count], ["Jumlah", (x) => money(x.currency, x.amount)]])}</div>
      <div><h2>Jenis order</h2>${docList(r.by_type, [["Jenis", (x) => TYPE_LABEL[x.order_type] || x.order_type], ["Order", (x) => x.count], ["Jumlah", (x) => money(x.currency, x.amount)]])}</div>
      <div><h2>Pengeluaran per kategori</h2>${docList(r.expense_categories, [["Kategori", (x) => esc(x.name)], ["Transaksi", (x) => x.count], ["Jumlah", (x) => money(x.currency, x.amount)]])}</div>
      <div><h2>Pemasukan lain</h2>${docList(r.income_categories, [["Kategori", (x) => esc(x.name || "—")], ["Transaksi", (x) => x.count], ["Jumlah", (x) => money(x.currency, x.amount)]])}</div>
    </div>
    <h2>Saldo per akun</h2>${docList(r.accounts.filter((a) => a.closing != null), [["Akun", (x) => esc(x.name)], ["Saldo awal", (x) => sm(x.currency, x.opening)], ["Masuk", (x) => money(x.currency, x.inflow)],
      ["Keluar", (x) => minus(x.currency, x.outflow)], ["Saldo akhir", (x) => sm(x.currency, x.closing)], ["Saldo nyata", (x) => x.statement == null ? "—" : sm(x.currency, x.statement)]])}
    <h2>Penyesuaian</h2>${docList(r.adjustments, [["Tanggal", (x) => fmtDay(x.date)], ["Akun", (x) => esc(x.account)], ["Jumlah", (x) => pm(x.currency, x.amount)], ["Alasan", (x) => esc(x.description || "")]])}`;
  const monthDoc = (m, p) => ({
    title: `Rekap Omset ${pLabel(p)}`,
    subtitle: `Dzerofour · ${m.status === "closed" ? `Ditutup ${esc(fmtDateTime(m.closed_at))}${m.closed_by_name ? " oleh " + esc(m.closed_by_name) : ""}` : "Belum ditutup, angka sementara"}${m.report.rate ? ` · Kurs ${esc(rateText(m.report.rate))} per $1` : ""}`,
    body: `<h2>Ringkasan</h2>${docSum(m.report)}${docCommon(m.report)}`,
  });
  const yearDoc = (y, year) => ({
    title: `Laporan Tahunan ${year}`,
    subtitle: `Dzerofour · ${y.status === "closed" ? `Tutup Buku ${esc(fmtDateTime(y.closed_at))}${y.closed_by_name ? " oleh " + esc(y.closed_by_name) : ""}` : "Draf, belum Tutup Buku"}`,
    body: `<h2>Laba rugi</h2>${docSum(y.report)}
      <h2>Per bulan (Rupiah gabungan)</h2>${docList(y.report.months, [["Bulan", (x) => pLabel(x.period)], ["Omset bersih", (x) => x.total && typeof x.total === "object" ? money("IDR", x.total.net) : "—"],
        ["Pengeluaran", (x) => x.total && typeof x.total === "object" ? minus("IDR", x.total.expense) : "—"], ["Laba bersih", (x) => x.total && typeof x.total === "object" ? sm("IDR", x.total.profit) : "—"],
        ["Kurs", (x) => (x.rate ? Number(x.rate).toLocaleString("id-ID") : "—")], ["Status", (x) => (x.closed ? "Ditutup" : "Sementara")]])}
      <h2>Member sepanjang tahun</h2><p>Langganan baru ${y.report.members.new} · Perpanjangan ${y.report.members.renewal} · Daftar ulang ${y.report.members.reregister} · Refund ${y.report.members.refund}</p>
      ${docCommon(y.report)}`,
  });

  // ════════════════════════════════════════════════════════ tombol bersama
  document.addEventListener("click", (e) => {
    const n = e.target.closest("[data-fin-new]");
    if (n) { const k = n.dataset.finNew; if (k === "transfer") transferDialog(); else entryDialog(k); return; }
    const tx = e.target.closest("[data-tx]");
    if (tx) { showEntry(tx.dataset.tx); return; }
    const rr = e.target.closest("[data-rec-record]");
    if (rr) { recordRecurring(Number(rr.dataset.recRecord)); return; }
  });

  const VIEWS = { ringkasan: viewRingkasan, transaksi: viewTransaksi, rekonsiliasi: viewRekonsiliasi, rekap: viewRekap, "tutup-buku": viewTutupBuku, pengaturan: viewPengaturan };
  D.fin = { entryDialog, transferDialog };
  void mixVal; void signedUrl; void viewProof;
})();
