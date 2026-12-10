/* D04 Admin — panel admin membership Dzerofour Patch.
 * Tanpa pustaka luar: berbicara langsung dengan Supabase (Auth, REST, Storage, Edge Functions).
 * Semua data dilindungi di server: hanya akun di tabel `admins` yang bisa membaca atau mengubahnya. */
(() => {
  "use strict";

  const CFG = window.D04_CONFIG || {};
  const BASE = String(CFG.supabaseUrl || "").replace(/\/$/, "");
  const KEY = CFG.publishableKey || "";
  const MEMBER_PRODUCT = "dzerofour-patch";

  // ════════════════════════════════════════════════════════ utilitas
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ic = (name) => `<svg class="ic"><use href="#i-${name}"/></svg>`;
  const canHover = window.matchMedia("(hover: hover)").matches; // komputer: boleh fokus otomatis ke kolom isian
  const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const BULAN_PANJANG = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  const TZ = "Asia/Jakarta";

  const dtFmt = new Intl.DateTimeFormat("id-ID", { timeZone: TZ, day: "numeric", month: "short", year: "numeric" });
  const dtTimeFmt = new Intl.DateTimeFormat("id-ID", { timeZone: TZ, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const fmtDate = (iso) => (iso ? dtFmt.format(new Date(iso)) : "—");
  const fmtDateTime = (iso) => (iso ? dtTimeFmt.format(new Date(iso)).replace(/\./g, ":") : "—");
  // Tanggal tanpa jam ("2027-05-07") ditulis apa adanya, tanpa geser zona waktu.
  const fmtDay = (d, long) => {
    if (!d) return "—";
    const [y, m, dd] = String(d).slice(0, 10).split("-").map(Number);
    return `${dd} ${(long ? BULAN_PANJANG : BULAN)[m - 1]} ${y}`;
  };
  const addDays = (d, n) => {
    const t = new Date(String(d).slice(0, 10) + "T00:00:00Z");
    t.setUTCDate(t.getUTCDate() + n);
    return t.toISOString().slice(0, 10);
  };
  const todayWib = () => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
  const ago = (iso) => {
    const s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (s < 60) return "baru saja";
    if (s < 3600) return `${Math.floor(s / 60)} menit lalu`;
    if (s < 86400) return `${Math.floor(s / 3600)} jam lalu`;
    if (s < 86400 * 7) return `${Math.floor(s / 86400)} hari lalu`;
    return fmtDate(iso);
  };
  const money = (cur, n) => {
    const v = Number(n || 0);
    return cur === "USD"
      ? "$" + v.toLocaleString("en-US", { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })
      : "Rp " + v.toLocaleString("id-ID", { maximumFractionDigits: 0 });
  };
  const parseMoney = (cur, s) => {
    const t = String(s ?? "").trim();
    if (t === "") return null;
    if (cur === "USD") { const v = Number(t.replace(/[^0-9.,]/g, "").replace(",", ".")); return isFinite(v) ? v : null; }
    const v = Number(t.replace(/[^0-9]/g, ""));
    return isFinite(v) ? v : null;
  };
  const daysText = (n) => (n == null ? "" : n > 0 ? `sisa ${n} hari` : n === 0 ? "hari terakhir" : `habis ${-n} hari lalu`);
  // Nomor diawali "+" atau "00" = internasional, dipakai apa adanya (+81…, +44…, 0044…).
  // Tanpa "+": 08… / 8… dianggap nomor Indonesia dan diberi 62.
  const waNumber = (raw) => {
    const s = String(raw || "").trim();
    let d = s.replace(/\D/g, "");
    if (s.startsWith("+")) { /* sudah ada kode negara */ }
    else if (d.startsWith("00")) d = d.slice(2);
    else if (d.startsWith("0")) d = "62" + d.slice(1);
    else if (d.startsWith("8")) d = "62" + d;
    d = d.replace(/^620/, "62"); // "+62 0812…" → 62812…
    return d.length >= 9 ? d : "";
  };
  const WA_CC = {
    1: "AS/Kanada", 7: "Rusia/Kazakhstan", 20: "Mesir", 27: "Afrika Selatan", 30: "Yunani", 31: "Belanda", 32: "Belgia",
    33: "Prancis", 34: "Spanyol", 36: "Hungaria", 39: "Italia", 40: "Rumania", 41: "Swiss", 43: "Austria", 44: "Inggris",
    45: "Denmark", 46: "Swedia", 47: "Norwegia", 48: "Polandia", 49: "Jerman", 51: "Peru", 52: "Meksiko", 54: "Argentina",
    55: "Brasil", 56: "Chili", 57: "Kolombia", 58: "Venezuela", 60: "Malaysia", 61: "Australia", 62: "Indonesia",
    63: "Filipina", 64: "Selandia Baru", 65: "Singapura", 66: "Thailand", 81: "Jepang", 82: "Korea Selatan", 84: "Vietnam",
    86: "China", 90: "Turki", 91: "India", 92: "Pakistan", 93: "Afganistan", 94: "Sri Lanka", 95: "Myanmar", 98: "Iran",
    212: "Maroko", 213: "Aljazair", 216: "Tunisia", 218: "Libya", 233: "Ghana", 234: "Nigeria", 254: "Kenya",
    351: "Portugal", 353: "Irlandia", 358: "Finlandia", 380: "Ukraina", 420: "Ceko", 670: "Timor Leste", 673: "Brunei",
    852: "Hong Kong", 853: "Makau", 855: "Kamboja", 856: "Laos", 880: "Bangladesh", 886: "Taiwan", 960: "Maladewa",
    961: "Lebanon", 962: "Yordania", 964: "Irak", 965: "Kuwait", 966: "Arab Saudi", 967: "Yaman", 968: "Oman",
    970: "Palestina", 971: "Uni Emirat Arab", 972: "Israel", 973: "Bahrain", 974: "Qatar", 977: "Nepal",
  };
  const waCountry = (d) => WA_CC[d.slice(0, 3)] || WA_CC[d.slice(0, 2)] || WA_CC[d.slice(0, 1)] || "";
  // Baris pratinjau di bawah kolom nomor: admin melihat nomor akhir sebelum menekan Buka WhatsApp.
  const bindWaHint = (input) => {
    const hint = document.createElement("div");
    hint.className = "help";
    input.insertAdjacentElement("afterend", hint);
    const draw = () => {
      const raw = input.value.trim(), d = waNumber(raw);
      hint.style.color = "";
      if (!raw) { hint.textContent = "Luar negeri: wajib pakai +kode negara, contoh +44 7700 900123 atau +81 90 1234 5678."; return; }
      if (!d) { hint.textContent = "Nomor belum lengkap."; hint.style.color = "var(--warn)"; return; }
      const c = waCountry(d);
      hint.textContent = `Akan dibuka: wa.me/${d}` + (c ? ` · ${c}` : " · kode negara tidak dikenal, cek lagi");
      if (!c || d.length > 15) hint.style.color = "var(--warn)";
    };
    input.addEventListener("input", draw); draw();
  };
  const openWa = (number, text) => {
    const n = waNumber(number);
    if (!n) { toast("Nomor WhatsApp tidak valid.", true); return false; }
    window.open(`https://wa.me/${n}${text ? "?text=" + encodeURIComponent(text) : ""}`, "_blank", "noopener");
    return true;
  };
  const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); }
    catch {
      const ta = document.createElement("textarea");
      ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
    }
    toast("Disalin.");
  };
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  // ════════════════════════════════════════════════════════ koneksi Supabase
  class ApiError extends Error {}
  const SKEY = "d04admin.session";
  let session = null;
  try { session = JSON.parse(localStorage.getItem(SKEY) || "null"); } catch { session = null; }
  let refreshing = null;

  const friendly = (data, status) => {
    const raw = (data && (data.message || data.msg || data.error_description || data.error)) || "";
    const m = String(raw);
    if (/invalid login credentials/i.test(m)) return "Email atau password salah.";
    if (/email not confirmed/i.test(m)) return "Email akun ini belum dikonfirmasi. Hubungi pemilik.";
    if (/jwt expired|invalid jwt|session/i.test(m) && status === 401) return "Sesi berakhir. Silakan masuk lagi.";
    if (/hanya admin/i.test(m) || status === 403) return m || "Hanya admin yang boleh melakukan ini.";
    if (status === 429) return "Terlalu banyak percobaan. Tunggu beberapa menit.";
    if (status >= 500 && !m) return "Server sedang bermasalah. Coba lagi sebentar lagi.";
    return m || `Terjadi kesalahan (kode ${status}).`;
  };

  async function call(url, opts) {
    try { return await fetch(url, opts); }
    catch { throw new ApiError("Tidak bisa terhubung ke server. Periksa koneksi internet lalu coba lagi."); }
  }

  async function authToken(grant, body) {
    const res = await call(`${BASE}/auth/v1/token?grant_type=${grant}`, {
      method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(friendly(data, res.status));
    session = {
      access_token: data.access_token, refresh_token: data.refresh_token,
      expires_at: data.expires_at || Math.floor(Date.now() / 1000) + (data.expires_in || 3600),
      user: { id: data.user?.id, email: data.user?.email },
    };
    localStorage.setItem(SKEY, JSON.stringify(session));
    return session;
  }

  function refresh() {
    if (!session?.refresh_token) return Promise.reject(new ApiError("Sesi berakhir. Silakan masuk lagi."));
    refreshing = refreshing || authToken("refresh_token", { refresh_token: session.refresh_token })
      .catch((e) => { signOut("Sesi berakhir. Silakan masuk lagi."); throw e; })
      .finally(() => { refreshing = null; });
    return refreshing;
  }

  async function request(path, opts = {}, retry = true) {
    if (!session) throw new ApiError("Silakan masuk dulu.");
    if (session.expires_at * 1000 - Date.now() < 60_000) await refresh();
    const res = await call(BASE + path, {
      method: opts.method || "GET",
      headers: { apikey: KEY, Authorization: "Bearer " + session.access_token, "Content-Type": "application/json", ...(opts.headers || {}) },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
    if (res.status === 401 && retry) { await refresh(); return request(path, opts, false); }
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = { message: text }; }
    if (!res.ok) throw new ApiError(friendly(data, res.status));
    return data;
  }

  const db = {
    get: (table, query = "") => request(`/rest/v1/${table}${query ? "?" + query : ""}`),
    rpc: (fn, args = {}) => request(`/rest/v1/rpc/${fn}`, { method: "POST", body: args }),
    fn: (name, body) => request(`/functions/v1/${name}`, { method: "POST", body }),
    sign: async (paths) => {
      if (!paths.length) return {};
      const out = await request("/storage/v1/object/sign/proofs", { method: "POST", body: { expiresIn: 3600, paths } });
      const map = {};
      (out || []).forEach((r) => { if (r.signedURL) map[r.path] = BASE + "/storage/v1" + r.signedURL; });
      return map;
    },
  };

  // ════════════════════════════════════════════════════════ bukti bayar (bucket privat `proofs`)
  // Link file selalu dibuat baru saat dibuka (link bertanda tangan kedaluwarsa dalam 1 jam).
  const isPdf = (path) => /\.pdf$/i.test(path);
  const WEB_IMAGE = ["image/jpeg", "image/png", "image/webp"];
  const MAX_PROOF = 8 * 1024 * 1024;

  async function signedUrl(path) {
    const url = (await db.sign([path]))[path];
    if (!url) throw new ApiError("File bukti tidak ditemukan di penyimpanan.");
    return url;
  }

  // Foto besar diperkecil (sisi terpanjang 2000 px, JPEG) supaya cepat dibuka di HP. Format yang tidak bisa dibaca
  // browser (mis. HEIC di Chrome) dikirim apa adanya bila memang format web; selain itu ditolak dengan pesan jelas.
  async function shrinkImage(file) {
    const looksImage = /^image\//.test(file.type) || /\.(heic|heif|jpe?g|png|webp|gif|bmp|avif|tiff?)$/i.test(file.name);
    if (!looksImage) throw new ApiError("Pilih file gambar (foto atau screenshot bukti transfer).");
    let bmp;
    try { bmp = await createImageBitmap(file); }
    catch {
      if (WEB_IMAGE.includes(file.type) && file.size <= MAX_PROOF) return file;
      throw new ApiError("Gambar ini tidak bisa dibaca browser. Ambil screenshot gambarnya (hasilnya PNG/JPG), lalu lampirkan screenshot itu.");
    }
    const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    if (scale === 1 && WEB_IMAGE.includes(file.type) && file.size <= 3 * 1024 * 1024) { bmp.close?.(); return file; }
    const cv = document.createElement("canvas");
    cv.width = Math.round(bmp.width * scale); cv.height = Math.round(bmp.height * scale);
    const g = cv.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);
    g.drawImage(bmp, 0, 0, cv.width, cv.height);
    bmp.close?.();
    const out = await new Promise((ok) => cv.toBlob(ok, "image/jpeg", 0.88));
    if (!out) throw new ApiError("Gambar tidak bisa diproses. Coba gambar lain.");
    return out;
  }

  // Mengunggah satu gambar ke bucket proofs di folder tertentu (manual/<id order>/ atau fin/<bulan>/). Mengembalikan path-nya.
  async function uploadImage(folder, file) {
    const blob = await shrinkImage(file);
    if (blob.size > MAX_PROOF) throw new ApiError("Gambar terlalu besar (maks. 8 MB).");
    const type = WEB_IMAGE.includes(blob.type) ? blob.type : "image/jpeg";
    const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg"}`;
    if (!session) throw new ApiError("Silakan masuk dulu.");
    if (session.expires_at * 1000 - Date.now() < 60_000) await refresh();
    const res = await call(`${BASE}/storage/v1/object/proofs/${path}`, {
      method: "POST", body: blob,
      headers: { apikey: KEY, Authorization: "Bearer " + session.access_token, "Content-Type": type, "x-upsert": "false" },
    });
    if (!res.ok) throw new ApiError(friendly(await res.json().catch(() => ({})), res.status));
    return path;
  }

  // Admin melampirkan bukti yang dikirim member lewat WhatsApp: unggah ke manual/<id order>/ lalu tempel ke order.
  async function uploadProof(orderId, file) {
    const path = await uploadImage(`manual/${orderId}`, file);
    return db.rpc("attach_proof", { p_order: orderId, p_path: path });
  }

  // Menghapus file bukti bayar (dipakai saat member dihapus). Gagal di sini tidak membatalkan penghapusan data.
  async function removeProofFiles(paths) {
    for (let i = 0; i < paths.length; i += 100) {
      await request("/storage/v1/object/proofs", { method: "DELETE", body: { prefixes: paths.slice(i, i + 100) } });
    }
  }

  // ════════════════════════════════════════════════════════ tampilan umum
  function toast(msg, err) {
    const el = document.createElement("div");
    el.className = "toast" + (err ? " err" : "");
    el.textContent = msg;
    $("#toasts").appendChild(el);
    setTimeout(() => el.remove(), err ? 6000 : 3200);
  }

  // Jendela dialog. Mengembalikan { value, data } (data = isi form) atau null bila ditutup.
  function modal({ title, body = "", buttons = [{ label: "Tutup", value: null }], wide = false, onOpen }) {
    return new Promise((resolve) => {
      const back = document.createElement("div");
      back.className = "modal-back";
      back.innerHTML = `<form class="modal${wide ? " wide" : ""}" novalidate>
        <div class="modal-head"><h3>${esc(title)}</h3></div>
        <div class="modal-body">${body}</div>
        <div class="modal-error note danger" style="margin:0 22px" hidden></div>
        <div class="modal-foot">${buttons.map((b, i) =>
          `<button type="${b.submit ? "submit" : "button"}" class="btn ${b.cls || ""}" data-i="${i}">${esc(b.label)}</button>`).join("")}</div>
      </form>`;
      const form = back.querySelector("form");
      const done = (v) => { back.remove(); document.removeEventListener("keydown", onKey); resolve(v); };
      const onKey = (e) => { if (e.key === "Escape") done(null); };
      const pick = async (i) => {
        const b = buttons[i];
        if (b.value === null || b.value === undefined) return done(null);
        const data = Object.fromEntries(new FormData(form).entries());
        const box = back.querySelector(".modal-error");
        if (b.validate) {
          const err = b.validate(data, form);
          if (err) { box.className = "modal-error note danger"; box.textContent = err; box.hidden = false; return; }
        }
        // Angka janggal (misalnya Rp 2): klik pertama memberi peringatan, klik kedua dengan angka yang sama tetap lanjut.
        if (b.submit) {
          const odd = oddMoney(form), sig = odd.map(([i]) => `${i.name}=${i.value}`).join("|");
          if (odd.length && form.dataset.oddAck !== sig) {
            form.dataset.oddAck = sig;
            box.className = "modal-error note warn";
            box.innerHTML = `<b>Periksa lagi angkanya.</b> ${odd.map(([, t]) => esc(t)).join(" ")} Klik <b>${esc(b.label)}</b> sekali lagi bila sudah benar.`;
            box.hidden = false;
            odd[0][0].focus();
            return;
          }
        }
        done({ value: b.value, data, form });
      };
      form.addEventListener("click", (e) => { const btn = e.target.closest("button[data-i]"); if (btn && btn.type === "button") pick(Number(btn.dataset.i)); });
      form.addEventListener("submit", (e) => { e.preventDefault(); const i = buttons.findIndex((b) => b.submit); if (i >= 0) pick(i); });
      back.addEventListener("mousedown", (e) => { if (e.target === back) done(null); });
      document.addEventListener("keydown", onKey);
      $("#layer").appendChild(back);
      const first = form.querySelector("input:not([type=hidden]):not([type=radio]):not([type=checkbox]), textarea, select");
      if (first && canHover) first.focus();
      if (onOpen) onOpen(form);
    });
  }
  const confirmBox = (title, text, ok = "Ya, lanjutkan", danger = false) =>
    modal({ title, body: `<p>${text}</p>`, buttons: [{ label: "Batal", value: null }, { label: ok, value: true, cls: danger ? "danger solid" : "primary", submit: true }] })
      .then((r) => !!r);

  async function busy(btn, fn) {
    const old = btn ? btn.innerHTML : "";
    if (btn) { btn.disabled = true; btn.innerHTML = "Memproses…"; }
    try { return await fn(); }
    catch (e) { toast(e.message || String(e), true); return undefined; }
    finally { if (btn && btn.isConnected) { btn.disabled = false; btn.innerHTML = old; } }
  }

  const ORDER_TYPE = { new: ["Langganan baru", "info"], renewal: ["Perpanjangan", "ok"], reregister: ["Daftar ulang", "warn"] };
  // Toolkit dibeli sekali (tanpa langganan), jadi order barunya disebut Pembelian.
  const typeBadge = (t, kind) => { const [l, c] = kind === "toolkit" && t === "new" ? ["Pembelian", "info"] : ORDER_TYPE[t] || [t, ""]; return `<span class="badge ${c}">${esc(l)}</span>`; };
  const MEMBER_STATUS = {
    aktif: ["Aktif", "ok"], segera: ["Segera habis", "warn"], habis: ["Habis", "danger"], "tanpa-batas": ["Tanpa batas", "info"],
    "belum-mulai": ["Belum mulai", ""], "tanpa-member": ["Tanpa langganan", ""], blokir: ["Diblokir", "danger"],
  };
  const statusBadge = (m) => {
    if (m.status === "tanpa-member" && clientOnly(m)) return `<span class="badge line-t">Klien toolkit</span>`;
    const [l, c] = MEMBER_STATUS[m.status] || [m.status, ""];
    return `<span class="badge ${c}">${esc(l)}</span>`;
  };
  const accountBadge = (m) => {
    if (m.account_sent_at) return `<span class="badge ok">Terkirim via ${m.account_sent_via === "email" ? "Email" : "WhatsApp"}</span>`;
    if (!m.has_access || m.banned) return `<span class="faint">—</span>`;
    return `<span class="badge warn">Belum dikirim</span>`;
  };
  const SOURCE = { new: "Langganan baru", renewal: "Perpanjangan", reregister: "Daftar ulang", legacy: "Sisa masa lama", team: "Tim", manual: "Diberikan admin" };
  const LOGIN_RESULT = {
    ok: ["Berhasil masuk", "ok"], other_device: ["Ditolak: dipakai di PC lain", "warn"], expired: ["Ditolak: langganan habis", "danger"],
    no_access: ["Ditolak: belum punya akses", "danger"], no_license: ["Ditolak: belum punya akses", "danger"], banned: ["Ditolak: diblokir", "danger"],
    revoked: ["Ditolak: akses dicabut", "danger"], version_disabled: ["Ditolak: versi aplikasi lama", "warn"],
    bad_proof: ["Ditolak: launcher tidak resmi", "danger"], plain_refused: ["Ditolak: launcher tidak resmi", "danger"],
  };
  const empty = (title, text = "") => `<div class="empty"><b>${esc(title)}</b>${esc(text)}</div>`;

  // ════════════════════════════════════════════════════════ data bersama
  const S = { me: null, admins: {}, products: [], settings: {}, templates: [], dash: null, members: null, membersAt: 0 };
  const productName = (code) => S.products.find((p) => p.code === code)?.name || code;
  const productKind = (code) => S.products.find((p) => p.code === code)?.kind || "member";
  const productByName = (name) => S.products.find((p) => p.name === name);
  const toolkitProducts = () => S.products.filter((p) => p.kind === "toolkit");
  // Link unduh Exclusive Member ada di produknya; setelan lama download_url dipakai bila produk belum punya.
  const downloadUrl = (p) => (p ? p.download_url || (p.kind === "member" ? setting("download_url") : "") || "" : "");
  // Link form per produk, dibuat Apps Script. Exclusive Member memakai form order utama.
  const formUrl = (p) => (p && p.form_url) || (!p || p.kind === "member" ? setting("form_url") : "") || "";
  const LINE = { member: ["Membership", "line-m"], toolkit: ["Toolkit", "line-t"] };
  const lineBadge = (kind) => { const [l, c] = LINE[kind] || LINE.member; return `<span class="badge ${c}">${l}</span>`; };
  // Orang yang hanya membeli toolkit (bukan member, bukan tim).
  const clientOnly = (m) => !!m && m.is_member === false;
  const setting = (k) => S.settings[k];

  async function loadBase() {
    const [admins, products, settings, templates] = await Promise.all([
      db.get("admins", "select=user_id,name,role"),
      db.get("products", "select=*&order=sort"),
      db.get("settings", "select=key,value"),
      db.get("wa_templates", "select=key,lang,product_code,body,updated_at").catch(() => []),
    ]);
    S.templates = templates;
    S.admins = Object.fromEntries(admins.map((a) => [a.user_id, a]));
    S.products = products;
    S.settings = Object.fromEntries(settings.map((s) => [s.key, s.value]));
    S.me = S.admins[session.user.id] || { name: session.user.email };
  }

  async function loadDash() {
    S.dash = await db.rpc("dashboard");
    S.dash.fin_todo = (S.dash.fin_unclosed ? 1 : 0) + Number(S.dash.fin_recurring_due || 0);
    // Akun belum dikirim dipisah per lini: klien yang hanya punya toolkit ada di menu Toolkit.
    S.dash.accounts_unsent_member = Number(S.dash.accounts_unsent || 0) - Number(S.dash.accounts_unsent_client || 0);
    S.dash.toolkit_todo = Number(S.dash.accounts_unsent_client || 0);
    S.dash.reports_new = await db.get("bug_reports", "select=id&status=eq.baru").then((r) => r.length).catch(() => 0);
    $$("[data-count]").forEach((el) => {
      const n = Number(S.dash[el.dataset.count] || 0);
      el.textContent = n; el.classList.toggle("zero", n === 0);
    });
    return S.dash;
  }

  async function loadMembers(force) {
    if (!force && S.members && Date.now() - S.membersAt < 60_000) return S.members;
    S.members = await db.get("member_list", "select=*&order=name.asc.nullslast");
    S.membersAt = Date.now();
    return S.members;
  }
  const changed = () => { S.membersAt = 0; loadDash().catch(() => {}); };

  // ════════════════════════════════════════════════════════ template WhatsApp
  // Isi bawaan ada di sini; pemilik bisa mengubahnya di Pengaturan → Template WhatsApp (tabel wa_templates).
  // Urutan pencarian: versi khusus produk → versi umum yang diubah pemilik → bawaan per jenis produk → bawaan umum.
  // {isian} diganti data. Baris yang isiannya kosong dan tinggal label ("Unduh X:") atau kosong, dibuang.
  const TPL = {
    link_order: { label: "Info produk + link order", use: "Tombol Kirim link order (Beranda, Order)", perProduct: true,
      vars: ["produk", "deskripsi", "harga", "masa_berlaku", "link_order", "link_info"],
      id: `Halo! Berikut info *{produk}*.
{deskripsi}

Harga: *{harga}*
{masa_berlaku}

*Cara order*
1. Bayar lewat QRIS (Rupiah) atau PayPal (Dolar).
2. Isi form order dan lampirkan bukti bayarnya: {link_order}
3. Admin memeriksa pembayaran, lalu mengirim data login lewat email atau WhatsApp.

Email Google yang dipakai mengisi form menjadi email login akun Dzerofour.
Info lengkap: {link_info}`,
      en: `Hi! Here is the info for *{produk}*.
{deskripsi}

Price: *{harga}*
{masa_berlaku}

*How to order*
1. Pay with PayPal (USD) or QRIS (IDR).
2. Fill in the order form and attach your proof of payment: {link_order}
3. The admin verifies the payment, then sends your login details by email or WhatsApp.

The Google email you use to fill in the form becomes your Dzerofour account login.
More info: {link_info}` },
    data_login: { label: "Data login (member)", use: "Kirim data login lewat WhatsApp untuk member dan Tester Team",
      vars: ["nama", "email", "password", "berlaku_sampai", "daftar_toolkit", "daftar_unduh"],
      id: `Halo {nama}, akun Dzerofour Patch kamu sudah aktif.

Email: {email}
Password: {password}
Berlaku sampai: {berlaku_sampai}
{daftar_toolkit}

{daftar_unduh}
Login di Dzerofour Launcher dengan email dan password di atas. Satu akun hanya bisa aktif di satu PC pada satu waktu. Jangan bagikan password ini ke siapa pun.

Terima kasih sudah bergabung!`,
      en: `Hi {nama}, your Dzerofour Patch account is ready.

Email: {email}
Password: {password}
Valid until: {berlaku_sampai}
{daftar_toolkit}

{daftar_unduh}
Log in to Dzerofour Launcher with the email and password above. One account can be active on one PC at a time. Do not share this password with anyone.

Thank you for joining!` },
    data_login_klien: { label: "Data login (klien toolkit)", use: "Kirim data login lewat WhatsApp untuk orang yang hanya membeli toolkit",
      vars: ["nama", "email", "password", "daftar_toolkit", "daftar_unduh"],
      id: `Halo {nama}, akun Dzerofour kamu sudah aktif.

Email: {email}
Password: {password}
{daftar_toolkit} (berlaku selamanya)

{daftar_unduh}
Simpan email dan password di atas untuk login. Satu akun hanya untuk satu orang. Jangan bagikan password ini ke siapa pun.

Terima kasih sudah bergabung!`,
      en: `Hi {nama}, your Dzerofour account is ready.

Email: {email}
Password: {password}
{daftar_toolkit} (lifetime access)

{daftar_unduh}
Keep the email and password above to log in. One account is for one person only. Do not share this password with anyone.

Thank you for joining!` },
    kabari: { label: "Order disetujui (sudah punya akun)", use: "Tombol Kabari lewat WhatsApp setelah order disetujui",
      vars: ["nama", "produk", "berlaku_sampai", "link_unduh", "kode_order"],
      member: {
        id: `Halo {nama}, pembayaran kamu sudah kami terima. {produk} kamu berlaku sampai {berlaku_sampai}. Terima kasih!`,
        en: `Hi {nama}, we have received your payment. Your {produk} is valid until {berlaku_sampai}. Thank you!` },
      toolkit: {
        id: `Halo {nama}, pembayaran kamu sudah kami terima. {produk} kamu sudah aktif dan berlaku selamanya.

Unduh {produk}: {link_unduh}

Login memakai email dan password akun Dzerofour yang sudah kamu terima sebelumnya. Terima kasih!`,
        en: `Hi {nama}, we have received your payment. Your {produk} is now active with lifetime access.

Download {produk}: {link_unduh}

Log in with the Dzerofour account email and password you received before. Thank you!` } },
    tagih_bukti: { label: "Tagih bukti bayar", use: "Order → Tanpa bukti → Tagih bukti bayar", perProduct: true,
      vars: ["nama", "produk", "kode_order", "harga"],
      id: `Halo {nama}, terima kasih sudah order {produk} (no. order {kode_order}).

Bukti pembayaran {harga} untuk order ini belum kami terima. Form order sebelumnya sempat bermasalah sehingga gambar tidak bisa diunggah, mohon maaf ya.

Mohon balas chat ini dengan foto atau screenshot bukti transfer. Terima kasih!`,
      en: `Hi {nama}, thank you for ordering {produk} (order no. {kode_order}).

We have not received the proof of payment for {harga} for this order yet.

Please reply to this chat with a photo or screenshot of your payment. Thank you!` },
    pengingat_sebelum: { label: "Pengingat: akan habis", use: "Pengingat → Kirim WhatsApp (sebelum habis)",
      vars: ["nama", "produk", "berlaku_sampai", "sisa_hari", "link_order"],
      member: {
        id: `Halo {nama}, langganan {produk} kamu berakhir pada {berlaku_sampai} (sisa {sisa_hari} hari). Perpanjang sebelum habis supaya langsung disambung dan sisa hari kamu tidak hilang.

Order perpanjangan: {link_order}

Terima kasih!`,
        en: `Hi {nama}, your {produk} subscription ends on {berlaku_sampai} ({sisa_hari} days left). Renew before it ends so your new period continues and you keep your remaining days.

Renewal order: {link_order}

Thank you!` },
      toolkit: {
        id: `Halo {nama}, akses {produk} kamu berakhir pada {berlaku_sampai} (sisa {sisa_hari} hari). Balas pesan ini bila ingin memperpanjang.

Terima kasih!`,
        en: `Hi {nama}, your {produk} access ends on {berlaku_sampai} ({sisa_hari} days left). Reply to this message if you would like to renew.

Thank you!` } },
    pengingat_hari_ini: { label: "Pengingat: hari terakhir", use: "Pengingat → Kirim WhatsApp (hari terakhir)",
      vars: ["nama", "produk", "berlaku_sampai", "link_order"],
      member: {
        id: `Halo {nama}, hari ini hari terakhir langganan {produk} kamu ({berlaku_sampai}). Perpanjang hari ini supaya langsung disambung dan sisa hari kamu tidak hilang.

Order perpanjangan: {link_order}

Terima kasih!`,
        en: `Hi {nama}, today is the last day of your {produk} subscription ({berlaku_sampai}). Renew today so your new period continues without a gap.

Renewal order: {link_order}

Thank you!` },
      toolkit: {
        id: `Halo {nama}, hari ini hari terakhir akses {produk} kamu ({berlaku_sampai}). Balas pesan ini bila ingin memperpanjang.

Terima kasih!`,
        en: `Hi {nama}, today is the last day of your {produk} access ({berlaku_sampai}). Reply to this message if you would like to renew.

Thank you!` } },
    pengingat_habis: { label: "Pengingat: sudah habis", use: "Pengingat → Kirim WhatsApp (sesudah habis)",
      vars: ["nama", "produk", "berlaku_sampai", "batas_perpanjang", "link_order"],
      member: {
        id: `Halo {nama}, langganan {produk} kamu sudah berakhir pada {berlaku_sampai}. Kamu masih bisa memperpanjang dan masa aktifnya disambung dari tanggal habis sampai {batas_perpanjang}.

Order perpanjangan: {link_order}

Terima kasih!`,
        en: `Hi {nama}, your {produk} subscription ended on {berlaku_sampai}. You can still renew and continue from your end date until {batas_perpanjang}.

Renewal order: {link_order}

Thank you!` },
      toolkit: {
        id: `Halo {nama}, akses {produk} kamu sudah berakhir pada {berlaku_sampai}. Balas pesan ini bila ingin memperpanjang.

Terima kasih!`,
        en: `Hi {nama}, your {produk} access ended on {berlaku_sampai}. Reply to this message if you would like to renew.

Thank you!` } },
    info_kupon: { label: "Info kupon", use: "Pengingat → Kupon, dan detail member (kupon masih berlaku)",
      vars: ["nama", "kode_kupon", "diskon", "harga_kupon", "kupon_sampai", "link_order"],
      id: `Halo {nama}, kamu punya kupon perpanjangan *diskon {diskon}* untuk Dzerofour Patch: *{kode_kupon}*
Harga dengan kupon: *{harga_kupon}*
Berlaku sampai {kupon_sampai}.

Cara pakai: isi Form Membership seperti biasa, lalu ketik kodenya di kolom *Kode kupon*: {link_order}
Kupon hanya berlaku untuk email kamu dan sekali pakai. Masa aktif baru disambung dari tanggal habis sekarang.

Terima kasih!`,
      en: `Hi {nama}, you have a *{diskon} off* renewal coupon for Dzerofour Patch: *{kode_kupon}*
Price with the coupon: *{harga_kupon}*
Valid until {kupon_sampai}.

How to use it: fill in the Membership form as usual and enter the code in the *Coupon code* field: {link_order}
The coupon only works for your email, once. Your new period continues from your current end date.

Thank you!` },
    kupon_berakhir: { label: "Kupon sudah berakhir", use: "Pengingat → Kupon → Kabari lewat WhatsApp (kupon berakhir)",
      vars: ["nama", "kode_kupon", "kupon_sampai", "link_order"],
      id: `Halo {nama}, kupon perpanjangan {kode_kupon} kamu sudah berakhir pada {kupon_sampai}. Kamu tetap bisa memperpanjang dengan harga normal, dan perpanjangan sebelum habis langsung disambung.

Order perpanjangan: {link_order}

Terima kasih!`,
      en: `Hi {nama}, your renewal coupon {kode_kupon} expired on {kupon_sampai}. You can still renew at the regular price, and renewing early keeps your remaining days.

Renewal order: {link_order}

Thank you!` },
    kirim_sertifikat: { label: "Kirim sertifikat", use: "Sertifikat → Lihat → Kirim lewat WhatsApp",
      vars: ["nama", "judul", "kode_sertifikat", "link_sertifikat"],
      id: `Halo {nama}! Selamat, kamu menerima *{judul}* dari Dzerofour.
Kode sertifikat: *{kode_sertifikat}*
Lihat, unduh (PNG/PDF), dan cek keasliannya: {link_sertifikat}

Terima kasih!`,
      en: `Hi {nama}! Congratulations, you have received the *{judul}* from Dzerofour.
Certificate ID: *{kode_sertifikat}*
View, download (PNG/PDF), and verify it: {link_sertifikat}

Thank you!` },
    juara: { label: "Ucapan juara teraktif", use: "Membership → Juara teraktif → Ucapkan selamat",
      vars: ["nama", "peringkat", "periode", "hari_aktif"],
      id: `Halo {nama}! Selamat, kamu jadi Juara {peringkat} member paling aktif Dzerofour {periode} dengan {hari_aktif} hari aktif. Terima kasih sudah setia memakai Dzerofour Patch!`,
      en: `Hi {nama}! Congratulations, you are number {peringkat} of the most active Dzerofour members {periode} with {hari_aktif} active days. Thank you for your loyalty to Dzerofour Patch!` },
    link_lapor: { label: "Cara lapor bug", use: "Laporan Bug → Kirim cara lapor",
      vars: ["link_paket", "link_form_laporan"],
      id: `Untuk melaporkan bug Dzerofour:
1. Unduh paket laporan: {link_paket}
2. Ekstrak, isi file INFO BUG.txt, taruh screenshot di folder Screenshot dan file lain di folder Lampiran.
3. ZIP lagi foldernya, lalu unggah di form ini: {link_form_laporan}

Terima kasih sudah membantu!`,
      en: `To report a Dzerofour bug:
1. Download the report kit: {link_paket}
2. Extract it, fill in INFO BUG.txt, put screenshots in the Screenshot folder and other files in the Lampiran folder.
3. Zip the folder again and upload it in this form: {link_form_laporan}

Thank you for helping!` },
    laporan_diterima: { label: "Laporan bug dikonfirmasi", use: "Laporan Bug → Kabari (setelah Ini bug)", perProduct: true,
      vars: ["nama", "kode_laporan", "judul_laporan"],
      id: `Halo {nama}, terima kasih sudah melaporkan "{judul_laporan}" ({kode_laporan}). Sudah kami cek dan memang bug. Kami sedang memperbaikinya dan akan mengabari lagi setelah selesai.`,
      en: `Hi {nama}, thank you for reporting "{judul_laporan}" ({kode_laporan}). We checked it and it is a bug. We are working on a fix and will let you know when it is done.` },
    laporan_fixed: { label: "Laporan bug sudah diperbaiki", use: "Laporan Bug → Kabari (setelah Fixed)", perProduct: true,
      vars: ["nama", "kode_laporan", "judul_laporan", "catatan"],
      id: `Halo {nama}, bug yang kamu laporkan ("{judul_laporan}", {kode_laporan}) sudah diperbaiki.
Catatan: {catatan}

Terima kasih sudah membantu membuat Dzerofour lebih baik!`,
      en: `Hi {nama}, the bug you reported ("{judul_laporan}", {kode_laporan}) has been fixed.
Note: {catatan}

Thank you for helping make Dzerofour better!` },
  };
  const TPL_VARS = {
    nama: "nama orangnya", produk: "nama produk", deskripsi: "deskripsi singkat produk", harga: "harga sesuai bahasa (Rupiah / Dolar)",
    masa_berlaku: "lama akses produk", link_order: "link form order produk", link_info: "website informasi", link_unduh: "link unduh produk",
    email: "email login", password: "password baru", berlaku_sampai: "tanggal berakhir", daftar_toolkit: "baris Toolkit: …",
    daftar_unduh: "baris Unduh …: link (satu per produk)", kode_order: "nomor order", sisa_hari: "sisa hari",
    batas_perpanjang: "batas perpanjangan disambung", peringkat: "peringkat juara", periode: "periode juara", hari_aktif: "jumlah hari aktif",
    link_paket: "link paket ZIP laporan", link_form_laporan: "link Form Lapor Bug", kode_laporan: "kode laporan", judul_laporan: "judul laporan",
    catatan: "catatan perbaikan", kode_kupon: "kode kupon pribadi", diskon: "persen diskon kupon", harga_kupon: "harga setelah kupon",
    kupon_sampai: "batas berlaku kupon", role: "label di bawah nama (lama)", judul: "judul sertifikat", kode_sertifikat: "kode sertifikat", link_sertifikat: "link lihat & cek keaslian sertifikat",
  };
  // Bahasa pesan: Internasional → English, selain itu Indonesia.
  const langOf = (region) => (region === "internasional" || region === "USD" ? "en" : "id");
  const regionOfCustomer = (id) => S.members?.find((m) => m.id === id)?.region || null;
  function tplText(key, lang = "id", product = null) {
    const t = TPL[key];
    if (!t) return "";
    const kind = product ? S.products.find((p) => p.code === product)?.kind : null;
    const own = (pc) => (S.templates || []).find((x) => x.key === key && x.lang === lang && x.product_code === pc)?.body;
    return (product && own(product)) || own("") || (kind && t[kind]?.[lang]) || t[lang] || (t.member || {})[lang] || "";
  }
  function fillTpl(text, vars) {
    return String(text).split("\n").map((line) => {
      let emptied = false;
      const out = line.replace(/\{([a-z_]+)\}/g, (all, k) => {
        if (!(k in vars)) return all;
        const v = vars[k] == null ? "" : String(vars[k]);
        if (!v.trim()) emptied = true;
        return v;
      });
      return emptied && (/^\s*$/.test(out) || /:\s*$/.test(out)) ? null : out;
    }).filter((l) => l !== null).join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  const tpl = (key, vars, lang = "id", product = null) => fillTpl(tplText(key, lang, product), vars);
  const priceText = (p, lang) => (lang === "en" ? money("USD", p.price_usd) : money("IDR", p.price_idr));
  const accessText = (p, lang) => (p.duration_months
    ? (lang === "en" ? `Valid for ${p.duration_months} months after approval.` : `Berlaku ${p.duration_months} bulan sejak disetujui.`)
    : (lang === "en" ? "One-time purchase, lifetime access." : "Sekali beli, berlaku selamanya."));
  const dayText = (d, lang) => (d ? (lang === "en" ? new Date(String(d).slice(0, 10) + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : fmtDay(d, true)) : "");

  // Pesan data login. Member: link unduh Patch. Klien toolkit: link unduh setiap toolkit yang dimiliki.
  function waAccountText(a, lang = "id") {
    const member = a.member !== undefined ? !!a.member : !!(a.lastDay || a.team);
    const kits = a.toolkits || [];
    const downloads = a.downloads || [
      ...(member && a.downloadUrl ? [{ name: "Dzerofour Patch", kind: "member", url: a.downloadUrl }] : []),
      ...kits.map((n) => ({ name: n, kind: "toolkit", url: downloadUrl(productByName(n)) })),
    ];
    const dl = downloads.filter((x) => x.url).map((x) => `${lang === "en" ? "Download" : "Unduh"} ${x.kind === "member" ? "Dzerofour Patch" : x.name}: ${x.url}`);
    return tpl(member ? "data_login" : "data_login_klien", {
      nama: a.name || "", email: a.email, password: a.password,
      berlaku_sampai: a.lastDay ? dayText(a.lastDay, lang) : a.team ? (lang === "en" ? "no limit" : "tanpa batas") : "",
      daftar_toolkit: kits.length ? `Toolkit: ${kits.join(", ")}` : "",
      daftar_unduh: dl.length ? dl.join("\n") + "\n" : "",
    }, lang);
  }
  // Toolkit milik orang ini yang link unduhnya belum diisi di Produk & Harga.
  const missingLinks = (m) => (m?.toolkits || []).filter((n) => !downloadUrl(productByName(n)));
  function waReminderText(r) {
    const lang = langOf(regionOfCustomer(r.customer_id));
    const p = S.products.find((x) => x.code === r.product_code);
    const key = r.days_left > 0 ? "pengingat_sebelum" : r.days_left === 0 ? "pengingat_hari_ini" : "pengingat_habis";
    return tpl(key, {
      nama: r.name || "", produk: r.product_name || "Dzerofour Patch", berlaku_sampai: dayText(r.last_day, lang), sisa_hari: r.days_left,
      batas_perpanjang: dayText(addDays(r.last_day, Number(setting("renewal_grace_days") || 30)), lang), link_order: formUrl(p),
    }, lang, r.product_code);
  }
  // Info produk + link order, untuk tombol Kirim link order.
  const linkOrderText = (p, lang) => tpl("link_order", {
    produk: p.name, deskripsi: p.blurb || "", harga: priceText(p, lang), masa_berlaku: accessText(p, lang),
    link_order: formUrl(p), link_info: setting("info_url") || "",
  }, lang, p.code);

  async function sendOrderLink(preCode) {
    const list = S.products.filter((p) => (p.kind === "member" || p.on_sale) && formUrl(p));
    if (!list.length) return toast("Belum ada produk yang dijual dengan link form.", true);
    const pick = list.find((p) => p.code === preCode) || list[0];
    const r = await modal({
      title: "Kirim link order", wide: true,
      body: `<div class="row2"><label class="field"><span>Produk</span><select name="product">${list.map((p) =>
          `<option value="${esc(p.code)}"${p === pick ? " selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>
        <label class="field"><span>Bahasa</span><select name="lang"><option value="id">Indonesia (Rupiah)</option><option value="en">English (Dolar)</option></select></label></div>
        <label class="field"><span>Nomor WhatsApp pembeli <em class="faint">(untuk Buka WhatsApp)</em></span><input type="tel" name="wa" inputmode="tel" placeholder="0812… atau +kode negara"></label>
        <label class="field"><span>Pesan</span><textarea name="text" rows="12"></textarea>
          <div class="help">Boleh diubah sebelum dikirim. Isi bawaannya diatur di Pengaturan → Template WhatsApp.</div></label>`,
      buttons: [{ label: "Tutup", value: null }, { label: "Salin pesan", value: "copy" },
        { label: "Buka WhatsApp", value: "wa", cls: "wa", submit: true, validate: (d) => (waNumber(d.wa) ? "" : "Isi nomor WhatsApp pembeli, atau pakai Salin pesan.") }],
      onOpen: (form) => {
        const el = form.elements;
        const draw = () => { const p = list.find((x) => x.code === el.product.value); el.text.value = linkOrderText(p, el.lang.value); };
        el.product.onchange = draw; el.lang.onchange = draw; draw();
        bindWaHint(el.wa);
      },
    });
    if (!r) return;
    if (r.value === "copy") copy(r.data.text);
    else openWa(r.data.wa, r.data.text);
  }

  // Kirim data login. Selalu membuat password baru.
  async function sendAccount(customerId, via, btn) {
    // Tab WhatsApp dibuka langsung saat tombol diklik (kalau menunggu server dulu, browser bisa memblokirnya).
    const tab = via === "whatsapp" ? window.open("about:blank", "_blank") : null;
    const res = await busy(btn, () => db.fn("admin-account", { customerId, via }));
    if (!res) { if (tab) tab.close(); return false; }
    if (via === "email") toast(`Data login terkirim ke ${res.email}.`);
    else {
      const url = `https://wa.me/${waNumber(res.whatsapp)}?text=${encodeURIComponent(waAccountText(res.account, langOf(regionOfCustomer(customerId))))}`;
      if (tab) { tab.opener = null; tab.location.href = url; } else window.open(url, "_blank", "noopener");
      toast("WhatsApp dibuka. Tekan kirim di WhatsApp.");
    }
    changed();
    return true;
  }

  async function askSendAccount(customerId, intro) {
    const m = (await loadMembers(true)).find((x) => x.id === customerId);
    if (!m) return;
    const client = clientOnly(m);
    const r = await modal({
      title: client ? "Kirim data login ke klien?" : "Kirim data login ke member?",
      body: `${intro ? `<div class="note ok mb">${intro}</div>` : ""}
        <p><b>${esc(m.name || m.email)}</b><br><span class="muted">${esc(m.email)}${m.whatsapp ? " · " + esc(m.whatsapp) : ""}</span></p>
        ${linkNote(m)}
        <p class="muted">Sistem membuat password baru lalu mengirimkannya. Lewat WhatsApp, pesan sudah terisi otomatis
          (${langOf(m.region) === "en" ? "bahasa Inggris, member Internasional" : "bahasa Indonesia"}), kamu tinggal menekan kirim di WhatsApp.
          Email berisi tombol unduh setiap produk yang dimiliki${client ? " (link unduh toolkit)" : ""}.</p>`,
      buttons: [
        { label: "Nanti saja", value: null },
        ...(m.whatsapp ? [{ label: "Kirim lewat WhatsApp", value: "whatsapp", cls: "wa" }] : []),
        { label: "Kirim lewat Email", value: "email", cls: "primary" },
      ],
    });
    if (r) await sendAccount(customerId, r.value);
  }
  // Peringatan bila link unduh toolkit belum diisi: pesan tetap bisa dikirim, tapi tanpa link itu.
  function linkNote(m) {
    const miss = missingLinks(m);
    return miss.length ? `<div class="note warn mb">Link unduh <b>${esc(miss.join(", "))}</b> belum diisi di <b>Produk &amp; Harga</b>,
      jadi pesan dan emailnya tidak berisi link unduh toolkit itu. Isi dulu bila klien perlu linknya.</div>` : "";
  }

  // ════════════════════════════════════════════════════════ halaman
  const pages = {};
  let current = { name: "", arg: "" };
  const page = () => $("#page");
  const head = (title, sub = "", actions = "") =>
    `<div class="page-head"><div><h1>${esc(title)}</h1>${sub ? `<p>${sub}</p>` : ""}</div><div class="actions">${actions}</div></div>`;

  function go(name, arg = "") { location.hash = arg ? `${name}/${arg}` : name; }

  async function route() {
    const [name, ...rest] = (location.hash.replace(/^#/, "") || "beranda").split("/");
    const arg = rest.join("/");
    const fn = pages[name] || pages.beranda;
    current = { name: pages[name] ? name : "beranda", arg: decodeURIComponent(arg) };
    $$(".nav, .tabbar [data-go]").forEach((b) => b.classList.toggle("active", b.dataset.go === current.name));
    $(".tabbar [data-more]").classList.toggle("active", !TABBAR.includes(current.name));
    $$(".nav[data-go]").forEach((b) => b.classList.toggle("active", b.dataset.go === current.name || (b.dataset.go === "keuangan" && current.name === "pemasukan")));
    page().innerHTML = `<div class="loading">Memuat…</div>`;
    removeDrawer();
    closeSheet();
    try { await fn(current.arg || undefined); applyTheme(); }
    catch (e) { page().innerHTML = `<div class="note danger">${esc(e.message || e)}</div>`; }
    if (!keepScroll) { page().scrollTop = 0; window.scrollTo(0, 0); }
    keepScroll = false;
  }
  let keepScroll = false;
  // Menggambar ulang halaman yang sama. keep = posisi gulir dipertahankan (mis. setelah mencentang baris).
  const rerender = (keep) => { keepScroll = !!keep; return route(); };

  // ── Menu bawah (HP) & tema ──────────────────────────────
  const TABBAR = ["beranda", "order", "member", "pengingat"];
  const MORE = [["toolkit", "Toolkit", "tool"], ["laporan", "Laporan Bug", "bug"], ["keuangan", "Keuangan", "wallet"], ["produk", "Produk & Harga", "box"], ["tim", "Tester Team", "star"], ["sertifikat", "Sertifikat", "award"],
    ["aktivitas", "Aktivitas", "list"], ["pengaturan", "Pengaturan", "sliders"], ["bantuan", "Bantuan", "help"]];

  const THEME_KEY = "d04admin.theme";
  const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
  const themePref = () => { try { return localStorage.getItem(THEME_KEY) || "auto"; } catch { return "auto"; } };
  function applyTheme() {
    const p = themePref();
    const dark = p === "dark" || (p === "auto" && darkQuery.matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    $('meta[name="theme-color"]').content = dark ? "#0a0f13" : "#10171f";
    // Ikon tombol menunjukkan tema yang akan dipilih bila diklik.
    $$("[data-theme-toggle] use").forEach((u) => u.setAttribute("href", dark ? "#i-sun" : "#i-moon"));
    $$("[data-theme-toggle]").forEach((b) => b.title = dark ? "Pakai tema terang" : "Pakai tema gelap");
    $$("[data-theme-set]").forEach((b) => b.classList.toggle("on", b.dataset.themeSet === p));
  }
  function setTheme(p) {
    try { p === "auto" ? localStorage.removeItem(THEME_KEY) : localStorage.setItem(THEME_KEY, p); } catch { /* mode privat */ }
    applyTheme();
  }
  const themeSwitch = () => `<div class="seg" role="group" aria-label="Tema">
      <button type="button" data-theme-set="auto">${ic("auto")}Otomatis</button>
      <button type="button" data-theme-set="light">${ic("sun")}Terang</button>
      <button type="button" data-theme-set="dark">${ic("moon")}Gelap</button></div>`;
  darkQuery.addEventListener?.("change", applyTheme);
  window.addEventListener("storage", (e) => { if (e.key === THEME_KEY) applyTheme(); }); // tab lain mengganti tema
  applyTheme();

  function closeSheet() { $$(".modal-back.sheet").forEach((el) => el.remove()); }
  function openMore() {
    closeSheet();
    const back = document.createElement("div");
    back.className = "modal-back sheet";
    back.innerHTML = `<div class="modal"><div class="modal-head"><h3>Menu lainnya</h3></div><div class="modal-body">
      <div class="sheet-list">${MORE.map(([k, l, i]) => `<button type="button" data-go="${k}" class="${current.name === k ? "active" : ""}">${ic(i)}${esc(l)}<svg class="ic chev"><use href="#i-chevron"/></svg></button>`).join("")}</div>
      <div class="sheet-me"><div class="me-text"><b>${esc(S.me?.name || "")}</b><span class="muted">${esc(session?.user?.email || "")}</span></div>
        <button class="btn sm" type="button" data-logout>${ic("logout")}Keluar</button></div>
      <div style="padding:12px 0 6px"><div class="muted" style="font-size:13px;margin-bottom:6px">Tema tampilan</div>${themeSwitch()}</div>
    </div></div>`;
    back.addEventListener("click", (e) => { if (e.target === back || e.target.closest("[data-go]")) closeSheet(); });
    $("#layer").appendChild(back);
    applyTheme();
  }

  // Di HP tabel tampil sebagai kartu; setiap sel diberi label dari judul kolomnya.
  function labelTables(root) {
    root.querySelectorAll("table.list:not([data-labeled])").forEach((t) => {
      t.dataset.labeled = "1";
      const heads = Array.from(t.querySelectorAll("thead th")).map((th) => th.textContent.trim());
      if (!heads.length) { t.classList.add("nohead"); return; }
      t.querySelectorAll("tbody tr").forEach((tr) => Array.from(tr.children).forEach((td, i) => td.setAttribute("data-label", heads[i] || "")));
    });
  }
  // ── Kolom uang ──────────────────────────────────────────
  // Semua input di dalam .money-input (mata uang dibaca dari awalan "Rp"/"USD") dan input[data-money] mendapat:
  // titik ribuan otomatis (Rupiah), bacaan singkat di bawahnya ("2,5 juta"), tombol 000 di HP, dan peringatan angka janggal.
  // data-money="rate" untuk kurs: titik ribuan + koma desimal.
  const MONEY_SEL = ".money-input input, input[data-money]";
  const moneyKind = (inp) => {
    if (inp.dataset.money) return inp.dataset.money;
    const pre = inp.closest(".money-input")?.querySelector(":scope > span");
    return pre && pre.textContent.trim() === "USD" ? "USD" : "IDR";
  };
  const groupThousands = (digits) => digits.replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const splitRate = (s) => { const i = s.indexOf(","); return i < 0 ? [s, null] : [s.slice(0, i), s.slice(i + 1).replace(/\D/g, "").slice(0, 4)]; };
  const rateValue = (s) => { const [a, d] = splitRate(String(s || "")); const n = Number(a.replace(/\D/g, "") + (d ? "." + d : "")); return a.replace(/\D/g, "") || d ? n : null; };
  const shortIdr = (v) => {
    const a = Math.abs(v), f = (x) => x.toLocaleString("id-ID", { maximumFractionDigits: 2 });
    const s = a >= 1e9 ? `${f(a / 1e9)} miliar` : a >= 1e6 ? `${f(a / 1e6)} juta` : a >= 1e3 ? `${f(a / 1e3)} ribu` : "";
    return s && v < 0 ? "minus " + s : s;
  };
  // Tulis ulang isi kolom dengan titik ribuan; posisi kursor dijaga dengan menghitung angka di depannya.
  function formatMoneyInput(inp) {
    const kind = moneyKind(inp);
    if (kind === "USD") return;
    const old = inp.value, neg = /^\s*-/.test(old);
    const [intPart, dec] = kind === "rate" ? splitRate(old) : [old, null];
    const digits = intPart.replace(/\D/g, "");
    const next = !digits && dec === null ? (neg ? "-" : "") : (neg ? "-" : "") + groupThousands(digits || "0") + (dec !== null ? "," + dec : "");
    if (next === old) return;
    const focused = document.activeElement === inp;
    const keep = focused ? old.slice(0, inp.selectionStart ?? old.length).replace(/[^\d,]/g, "").length : 0;
    inp.value = next;
    if (focused) {
      let pos = 0, seen = 0;
      while (pos < next.length && seen < keep) { if (/[\d,]/.test(next[pos])) seen++; pos++; }
      inp.setSelectionRange(pos, pos);
    }
  }
  // Pesan bila angkanya janggal (kosong = wajar).
  function moneyOdd(inp) {
    const kind = moneyKind(inp), raw = inp.value.trim();
    if (!raw || raw === "-") return "";
    if (kind === "rate") {
      const v = rateValue(raw);
      return v !== null && (v < 5000 || v > 50000) ? `Kurs ${raw} tidak biasa. Kurs Dolar biasanya sekitar Rp 16.000.` : "";
    }
    // Harga yang dibayar dibandingkan dengan harga daftar (data-ref): kurang dari separuh atau lebih dari dua kali lipat.
    const ref = Number(inp.dataset.ref || 0);
    if (ref > 0 && kind !== "rate") {
      const v = parseMoney(kind, raw);
      if (v > 0 && (v < ref / 2 || v > ref * 2)) return `${money(kind, v)} jauh berbeda dari harga daftar ${money(kind, ref)}.`;
    }
    if (kind === "USD") {
      const v = parseMoney("USD", raw);
      if (/^\d{1,3}([.,]\d{3})+$/.test(raw)) return `Untuk Dolar, titik atau koma dibaca sebagai sen: ${raw} terbaca USD ${v}. Tulis tanpa titik bila maksudnya ribuan.`;
      return v > 1000 ? `USD ${v.toLocaleString("id-ID")} besar sekali untuk Dolar. Pastikan tidak tertukar dengan Rupiah.` : "";
    }
    const v = parseMoney("IDR", raw);
    if (v > 0 && v < 1000) return `${money("IDR", v)} terlalu kecil. Mungkin kurang nol?`;
    if (v > 50e6) return `${money("IDR", v)} (${shortIdr(v)}) besar sekali. Pastikan nolnya tidak kelebihan.`;
    return "";
  }
  function moneyHint(inp) {
    let hint = inp._hint;
    if (!hint || !hint.isConnected) {
      hint = inp._hint = document.createElement("div");
      hint.className = "money-hint";
      (inp.closest(".money-input") || inp).after(hint);
    }
    const kind = moneyKind(inp), raw = inp.value.trim(), odd = moneyOdd(inp);
    let text = odd;
    if (!text && raw && raw !== "-") {
      if (kind === "USD") { const v = parseMoney("USD", raw); text = v ? `USD ${v.toLocaleString("id-ID", { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })}` : ""; }
      else if (kind === "IDR") { const v = parseMoney("IDR", raw); text = shortIdr(raw.startsWith("-") ? -v : v); }
    }
    if (hint.textContent !== text) hint.textContent = text;   // hanya bila berubah, supaya MutationObserver tidak berputar
    if (hint.classList.contains("warn") !== !!odd) hint.classList.toggle("warn", !!odd);
  }
  function enhanceMoney(root) {
    root.querySelectorAll(MONEY_SEL).forEach((inp) => {
      if (inp.readOnly || inp.type === "hidden") return;
      if (!inp._money) {
        inp._money = true;
        // Nilai awal dari database memakai titik desimal (16450.5); ubah dulu ke cara tulis Indonesia.
        if (/^\d+\.\d+$/.test(inp.value)) inp.value = moneyKind(inp) === "rate" ? inp.value.replace(".", ",") : moneyKind(inp) === "IDR" ? String(Math.round(Number(inp.value))) : inp.value;
        const wrap = inp.closest(".money-input");
        if (wrap) {
          const b = document.createElement("button");
          b.type = "button"; b.className = "k000"; b.tabIndex = -1; b.textContent = "000"; b.setAttribute("aria-label", "Tambah tiga nol");
          b.addEventListener("mousedown", (e) => e.preventDefault());   // keyboard HP tetap terbuka
          b.addEventListener("click", () => {
            if (/\d/.test(inp.value)) { inp.value = inp.value.replace(/\s+$/, "") + "000"; inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); inp.dispatchEvent(new Event("input", { bubbles: true })); }
            else inp.focus();
          });
          inp.after(b);
        }
      }
      const kind = moneyKind(inp);
      if (inp._kind !== kind) {   // pertama kali, atau mata uang berganti (akun lain dipilih)
        inp._kind = kind;
        inp.closest(".money-input")?.classList.toggle("with-k000", kind === "IDR");
        formatMoneyInput(inp);
      }
      moneyHint(inp);
    });
  }
  document.addEventListener("input", (e) => {
    const inp = e.target;
    if (!inp._money || !inp.matches?.(MONEY_SEL)) return;
    formatMoneyInput(inp);
    moneyHint(inp);
  }, true);
  const oddMoney = (root) => Array.from(root.querySelectorAll(MONEY_SEL))
    .filter((i) => i.offsetParent && !i.readOnly).map((i) => [i, moneyOdd(i)]).filter(([, t]) => t);
  // Untuk tombol simpan di luar dialog: tanya dulu bila ada angka janggal.
  async function moneyLooksOk(root) {
    const odd = oddMoney(root);
    return !odd.length || confirmBox("Periksa lagi angkanya", odd.map(([, t]) => esc(t)).join("<br>"), "Sudah benar, lanjutkan");
  }

  let labelPending = false;
  new MutationObserver(() => {
    if (labelPending) return;
    labelPending = true;
    requestAnimationFrame(() => { labelPending = false; labelTables(document.body); enhanceMoney(document.body); });
  }).observe(document.body, { childList: true, subtree: true });

  // ── Beranda ─────────────────────────────────────────────
  pages.beranda = async () => {
    const d = await loadDash();
    // Omset bersih 30 hari: Nasional + Internasional × kurs terakhir (perkiraan).
    const rate = Number(d.fin_rate) || 0;
    const netOf = (o, c) => Number(o?.[c]?.net || 0);
    const mixed = (o) => netOf(o, "IDR") + netOf(o, "USD") * rate;
    const usdNow = netOf(d.fin_30d, "USD");
    const omsetMain = rate || !usdNow ? money("IDR", mixed(d.fin_30d)) : `${money("IDR", netOf(d.fin_30d, "IDR"))}<br>${money("USD", usdNow)}`;
    const prev = mixed(d.fin_30d_prev), now = mixed(d.fin_30d);
    const trend = (rate || !usdNow) && prev > 0 ? Math.round((now - prev) / prev * 100) : null;
    const todo = [];
    if (d.orders_pending) todo.push([`Periksa <b>${d.orders_pending}</b> order baru`, "order", "Buka Order"]);
    if (d.orders_no_proof) todo.push([`Tagih bukti bayar dari <b>${d.orders_no_proof}</b> order`, "order/tanpa-bukti", "Tagih"]);
    if (d.accounts_unsent_member) todo.push([`Kirim data login ke <b>${d.accounts_unsent_member}</b> member`, "member/belum-kirim", "Buka Membership"]);
    if (d.accounts_unsent_client) todo.push([`Kirim data login ke <b>${d.accounts_unsent_client}</b> klien toolkit`, "toolkit/semua/belum-kirim", "Buka Toolkit"]);
    if (d.reminders_wa) todo.push([`Kirim <b>${d.reminders_wa}</b> pengingat lewat WhatsApp`, "pengingat", "Buka Pengingat"]);
    const cb = await db.rpc("coupon_brief").catch(() => null);
    if (cb?.expired_due) todo.push([`Kupon berakhir: kirim pemberitahuan ke <b>${cb.expired_due}</b> member`, "pengingat/kupon", "Buka Kupon"]);
    if (cb?.candidates) todo.push([`Kirim kupon ke <b>${cb.candidates}</b> member yang memenuhi syarat`, "pengingat/kupon", "Buka Kupon"]);
    if (d.reports_new) todo.push([`Periksa <b>${d.reports_new}</b> laporan bug baru`, "laporan", "Buka Laporan"]);
    if (d.fin_unclosed) todo.push([`Tutup bulan <b>${BULAN_PANJANG[Number(d.fin_unclosed.slice(5)) - 1]} ${d.fin_unclosed.slice(0, 4)}</b> di Keuangan`, `keuangan/rekap/${d.fin_unclosed}`, "Buka Rekap"]);
    if (d.fin_recurring_due) todo.push([`Catat <b>${d.fin_recurring_due}</b> pengeluaran rutin yang jatuh tempo`, "keuangan", "Buka Keuangan"]);
    const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "numeric" }).format(new Date()));
    const greet = hour < 11 ? "Selamat pagi" : hour < 15 ? "Selamat siang" : hour < 18 ? "Selamat sore" : "Selamat malam";
    const stat = (go, label, value, hint, alert, small) => `<div class="card stat link${alert ? " alert" : ""}" data-go="${go}"><div class="label">${label}</div>
      <div class="value${small ? " small" : ""}">${value}</div><div class="hint">${hint}</div></div>`;
    const pendTk = Number(d.orders_pending_toolkit || 0), pendM = Number(d.orders_pending || 0) - pendTk;
    const sales = d.toolkit_sales_30d || {};
    const salesText = Number(sales.USD) ? `${money("IDR", sales.IDR || 0)}<br>${money("USD", sales.USD)}` : money("IDR", sales.IDR || 0);
    // Link order: Membership dulu, lalu toolkit yang dijual. Setiap produk punya form sendiri (dibuat Apps Script).
    const linkRows = S.products.filter((p) => p.kind === "member" || p.on_sale).map((p) => [p, formUrl(p)]);
    page().innerHTML = head(`${greet}, ${S.me.name}`, fmtDay(todayWib(), true)) + `
      <div class="grid stats">
        ${stat("order", "Order menunggu", d.orders_pending, d.orders_pending ? `Membership ${pendM} · Toolkit ${pendTk}` : "perlu diperiksa", d.orders_pending)}
        ${stat("keuangan", "Omset bersih 30 hari", omsetMain, trend === null ? "Membership + Toolkit, Nasional + Internasional"
          : `<span class="${trend >= 0 ? "up" : "down"}">${trend >= 0 ? "▲" : "▼"} ${Math.abs(trend)}%</span> dari 30 hari sebelumnya`, false, true)}
      </div>
      <h2 class="line-head lm">Membership</h2>
      <div class="grid stats">
        ${stat("member/belum-kirim", "Akun belum dikirim", d.accounts_unsent_member, "data login member", d.accounts_unsent_member)}
        ${stat("member/aktif", "Member aktif", d.members_active, `tidak termasuk Tester Team (${d.team})`)}
        ${stat("member/segera", "Segera habis", d.members_expiring, "dalam 30 hari")}
        ${stat("member/habis", "Baru habis", d.members_expired, "30 hari terakhir")}
      </div>
      <h2 class="line-head lt">Toolkit</h2>
      <div class="grid stats">
        ${stat("toolkit", "Klien aktif", d.clients_total || 0, "punya minimal satu toolkit")}
        ${stat("toolkit", "Klien baru 30 hari", d.clients_new_30d || 0, "mendapat toolkit dalam 30 hari")}
        ${stat("toolkit", "Penjualan toolkit 30 hari", salesText, `${sales.count || 0} order disetujui, sebelum potongan`, false, true)}
        ${d.accounts_unsent_client ? stat("toolkit/semua/belum-kirim", "Akun klien belum dikirim", d.accounts_unsent_client, "data login klien toolkit", true) : ""}
      </div>
      <div class="grid" style="grid-template-columns: repeat(auto-fit, minmax(320px, 1fr))">
        <div class="card pad"><h2>Yang perlu dikerjakan</h2>
          ${todo.length ? todo.map(([t, to, b]) => `<div class="todo"><span>${t}</span><span class="spacer"></span><button class="btn sm" data-go="${to}">${b}</button></div>`).join("")
            : `<p class="muted" style="margin:0">Semua pekerjaan sudah beres. Tidak ada yang menunggu.</p>`}
        </div>
        <div class="card pad"><h2>Link order untuk pembeli</h2>
          ${linkRows.some(([, u]) => u) ? `<p class="muted" style="margin:0 0 10px">Kirim ke pembeli lewat WhatsApp. <b>Kirim link order</b> menyusun pesan berisi info produk, harga, dan link form.</p>
            <button class="btn wa mb" type="button" data-send-order-link>Kirim link order</button>
            <div class="order-links">${linkRows.map(([p, u]) => `<div class="order-link"><div class="ol-name">${lineBadge(p.kind)} ${esc(p.name)}</div>
              ${u ? `<div class="flex"><input type="text" readonly value="${esc(u)}" style="flex:1"><button class="btn" data-copy="${esc(u)}">Salin</button></div>`
                : `<span class="faint">Form belum dibuat. Buka Produk &amp; Harga → Perbarui form.</span>`}</div>`).join("")}</div>
            ${toolkitProducts().some((p) => p.on_sale) ? "" : `<p class="help">Belum ada toolkit yang dijual. Toolkit tampil di sini setelah diberi status <b>Dijual</b> di Produk &amp; Harga.</p>`}`
            : `<p class="muted" style="margin:0">Link Form belum tersedia. Pemilik perlu menjalankan setup Apps Script.</p>`}
          ${d.legacy_total ? `<h2 class="mt">Daftar ulang member lama</h2>
            <div class="flex"><b>${d.legacy_done}</b><span class="muted">dari ${d.legacy_total} orang sudah daftar ulang</span></div>
            <div class="progress"><div style="width:${Math.round(d.legacy_done / d.legacy_total * 100)}%"></div></div>` : ""}
        </div>
      </div>`;
  };

  // ── Order ───────────────────────────────────────────────
  // Ubin bukti bayar. Gambar tampil sebagai pratinjau; klik membuka jendela dengan link baru.
  const proofTiles = (paths, urls, small) => (paths || []).map((p) => {
    const u = urls[p], cls = `proof${small ? " sm" : ""}`;
    if (isPdf(p)) return `<button type="button" class="${cls}" data-proof-path="${esc(p)}" title="Buka PDF">PDF</button>`;
    return `<button type="button" class="${cls}" data-proof-path="${esc(p)}" title="Lihat bukti"${u ? ` style="background-image:url('${esc(u)}')"` : ""}>${u ? "" : "Bukti"}</button>`;
  }).join("");

  // Order berbayar yang belum punya bukti bayar (sama dengan order_needs_proof_ di database).
  const needsProof = (o) => ["pending", "approved"].includes(o.status) && !(o.proof_paths || []).length
    && Number(o.list_price) > 0 && Number(o.agreed_price ?? o.list_price) > 0;
  const orderPrice = (o) => o.status === "approved" ? o.agreed_price : o.list_price;

  function waProofText(o) {
    return tpl("tagih_bukti", { nama: o.name || "", produk: o.product_name, kode_order: o.code || "#" + o.id, harga: money(o.currency, orderPrice(o)) },
      langOf(o.currency), o.product_code);
  }

  // Tombol Tagih & Lampirkan untuk order tanpa bukti bayar.
  const proofAsk = (o, compact) => `<div class="proof-actions">
      ${o.whatsapp ? `<button type="button" class="btn wa sm" data-ask-proof="${o.id}">${o.proof_requested_at ? "Tagih lagi" : "Tagih bukti bayar"}</button>` : ""}
      <button type="button" class="btn sm" data-attach-proof="${o.id}">Lampirkan bukti</button>
      ${!compact && o.proof_requested_at ? `<span class="faint">Ditagih ${ago(o.proof_requested_at)}</span>` : ""}</div>`;

  const ORDER_STATUS = { pending: ["Menunggu", "warn"], approved: ["Disetujui", "ok"], rejected: ["Ditolak", "danger"] };
  const orderStatusBadge = (s, cancelled) => { const [l, c] = cancelled ? ["Dibatalkan", ""] : ORDER_STATUS[s] || [s, ""]; return `<span class="badge ${c}">${l}</span>`; };

  // ── Order mirip (kemungkinan dobel) ─────────────────────
  // Order lain untuk produk yang sama dalam 7 hari dengan email, nomor WA, atau nama yang sama (order_dupes di database).
  const DUPE_MATCH = { email: "email sama", wa: "nomor WA sama", nama: "nama sama" };
  const shortCode = (c) => (c ? `…${String(c).slice(-3)}` : "");
  const span = (min) => { const m = Math.abs(min); return m < 1 ? "kurang dari 1 menit" : m < 60 ? `${m} menit` : m < 1440 ? `${Math.round(m / 60)} jam` : `${Math.round(m / 1440)} hari`; };
  const dupeWhen = (min) => (Math.abs(min) < 1 ? "dikirim bersamaan" : `${span(min)} ${min < 0 ? "sebelumnya" : "sesudahnya"}`);
  const loadDupes = (ids) => (ids.length ? db.rpc("order_dupes", { p_ids: ids }).catch(() => ({})) : Promise.resolve({}));

  function dupeBox(o, dupes, urls) {
    return `<div class="dupe">
      <div class="dupe-head">${ic("alert")}<div><b>Kemungkinan order dobel.</b> Orang yang sama sudah mengirim order lain untuk produk ini.
        Buka bukti bayar keduanya. Kalau gambarnya sama atau transaksinya sama, tolak order ini.</div></div>
      ${dupes.map((x) => `<div class="dupe-row">
        <div class="dupe-info"><span class="mono">${esc(x.code || "#" + x.id)}</span> ${orderStatusBadge(x.status)}
          <div class="cell-sub">${esc(dupeWhen(x.minutes))} · ${esc((x.match || []).map((k) => DUPE_MATCH[k] || k).join(", "))} · ${money(x.currency, x.price)}</div></div>
        ${(x.proof_paths || []).length ? `<div class="proofs inline">${proofTiles(x.proof_paths, urls, true)}</div>` : `<span class="faint">Tanpa bukti</span>`}
        <button type="button" class="btn sm danger" data-reject-dupe="${o.id}" data-of="${esc(x.code || "#" + x.id)}">Tolak: dobel dari ${esc(shortCode(x.code) || "#" + x.id)}</button>
      </div>`).join("")}
    </div>`;
  }

  async function rejectDupe(id, of, btn) {
    const ok = await confirmBox("Tolak sebagai order dobel?",
      `Order ini ditolak dengan alasan <b>Order dobel dari ${esc(of)}</b>. Tidak ada akses dan pemasukan yang dibuat. Bila salah, order bisa dibuka lagi dari tab Ditolak.`,
      "Tolak order ini", true);
    if (!ok) return;
    if (await busy(btn, () => db.rpc("reject_order", { p_order: id, p_reason: `Order dobel dari ${of}` }).then(() => true))) {
      toast("Order ditolak sebagai order dobel."); changed(); rerender(true);
    }
  }

  // Batalkan order yang sudah disetujui: akses dicabut, pemasukan dicoret, periode sesudahnya dimajukan, dalam satu langkah.
  async function cancelOrder(id, btn) {
    const p = await busy(btn, () => db.rpc("order_cancel_preview", { p_order: id }));
    if (!p) return;
    if (p.status !== "approved") return toast("Order ini sudah tidak berstatus disetujui.", true);
    const twin = (p.dupes || []).find((x) => x.status === "approved") || (p.dupes || [])[0];
    const dobel = twin ? `Order dobel. Hanya bayar sekali (${twin.code || "#" + twin.id})` : "Order dobel. Pembeli hanya bayar sekali";
    const reasons = [[dobel, "Order dobel (pembeli hanya bayar sekali)"], ["Salah setujui", "Salah setujui"]];
    const periods = p.periods || [];
    const items = [
      periods.length ? `Akses dari order ini dicabut: ${periods.map((x) => `${fmtDate(x.starts_at)} – ${x.last_day ? fmtDay(x.last_day) : "tanpa batas"}`).join("; ")}.` : "Order ini tidak punya akses yang masih berjalan.",
      p.cut_days ? (p.later ? `${p.later} periode yang menyambung sesudahnya dimajukan ${p.cut_days} hari. Masa aktif member berkurang ${p.cut_days} hari.`
        : `Masa aktif member berkurang ${p.cut_days} hari.`) : "",
      p.entries ? `Pemasukan ${money(p.currency, p.counted)} dicoret dari Keuangan (${p.entries} transaksi). Catatannya tetap tersimpan.` : "Tidak ada pemasukan yang tercatat untuk order ini.",
      "Order pindah ke tab Ditolak dengan tanda Dibatalkan. Bila salah, bisa dibuka lagi.",
    ].filter(Boolean);
    const r = await modal({
      title: "Batalkan order ini?",
      body: `<p><b>${esc(p.name || p.email)}</b> · <span class="mono">${esc(p.code || "#" + p.id)}</span><br><span class="muted">${esc(p.product_name)} · dibayar ${money(p.currency, p.price)}</span></p>
        ${twin ? `<div class="note warn mb">Mirip order <b>${esc(twin.code || "#" + twin.id)}</b> (${esc(ORDER_STATUS[twin.status]?.[0] || twin.status)}).</div>` : ""}
        <div class="note mb"><b>Yang terjadi:</b><ul class="tight">${items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
        ${p.closed ? `<div class="note danger">Pemasukannya ada di bulan yang sudah ditutup, jadi order ini belum bisa dibatalkan. Minta pemilik membuka bulan itu dulu di Keuangan → Tutup Buku.</div>`
          : `${reasons.map(([v, l], i) => `<label class="choice"><input type="radio" name="reason" value="${esc(v)}"${i === 0 ? " checked" : ""}><span>${esc(l)}</span></label>`).join("")}
          <label class="choice"><input type="radio" name="reason" value="__lain"><span>Lainnya</span></label>
          <label class="field"><span>Alasan lainnya</span><input type="text" name="other" placeholder="Tulis alasannya"></label>`}`,
      buttons: p.closed ? [{ label: "Tutup", value: null }] : [{ label: "Jangan", value: null }, {
        label: "Batalkan order", value: true, cls: "danger solid", submit: true,
        validate: (d) => (d.reason === "__lain" && !String(d.other || "").trim() ? "Tulis alasan lainnya." : ""),
      }],
    });
    if (!r) return;
    const reason = r.data.reason === "__lain" ? r.data.other.trim() : r.data.reason;
    const res = await busy(btn, () => db.rpc("cancel_order", { p_order: id, p_reason: reason }));
    if (!res) return;
    toast(`Order dibatalkan: ${res.periods} periode akses dicabut, ${res.entries} transaksi dicoret${res.shifted ? `, ${res.shifted} periode dimajukan` : ""}.`);
    changed();
    const dr = $(".drawer");
    if (dr) drawMember(dr, dr.dataset.id);
    if (current.name === "order") rerender(true);
  }

  // Pilihan lini di atas tab Order: semua, membership, toolkit.
  let orderLine = "semua";
  const ORDER_LINES = [["semua", "Semua"], ["member", "Membership"], ["toolkit", "Toolkit"]];
  const inOrderLine = (o) => orderLine === "semua" || (o.product_kind || productKind(o.product_code)) === orderLine;

  pages.order = async (tab = "menunggu") => {
    const form = setting("form_url") || S.products.some((p) => p.form_url);
    // Jumlah per tab dan per lini dari ringkasan semua order (beberapa kolom kecil).
    const statuses = await db.get("orders", "select=status,product_code,proof_paths,list_price,agreed_price").catch(() => []);
    const lineAll = (k) => statuses.filter((x) => k === "semua" || productKind(x.product_code) === k);
    const mine = lineAll(orderLine);
    const nStatus = (s) => mine.filter((x) => x.status === s).length;
    const tabs = [["menunggu", "Menunggu", nStatus("pending")], ["tanpa-bukti", "Tanpa bukti", mine.filter(needsProof).length],
      ["disetujui", "Disetujui", nStatus("approved")], ["ditolak", "Ditolak", nStatus("rejected")]];
    const top = head("Order", "Order dari Google Form. Periksa bukti bayar, lalu setujui atau tolak.",
      form ? `<button class="btn wa" data-send-order-link>Kirim link order</button>` : "") +
      `<div class="seg line-pick" role="group" aria-label="Lini">${ORDER_LINES.map(([k, l]) => { const n = lineAll(k).filter((x) => x.status === "pending").length;
        return `<button type="button" class="${k === orderLine ? "on" : ""}" data-order-line="${k}">${l}${n ? `<span class="n">${n}</span>` : ""}</button>`; }).join("")}</div>` +
      `<div class="tabs">${tabs.map(([k, l, n]) => `<button class="tab${k === tab ? " active" : ""}" data-go="order/${k}">${l}<span class="n">${Number(n) || 0}</span></button>`).join("")}</div>`;
    const bindLine = () => $$("[data-order-line]").forEach((b) => b.onclick = () => { orderLine = b.dataset.orderLine; rerender(true); });
    const lineName = orderLine === "member" ? " Membership" : orderLine === "toolkit" ? " toolkit" : "";

    if (tab === "menunggu") {
      const [allOrders, accounts] = await Promise.all([db.get("order_list", "status=eq.pending&order=submitted_at.asc"),
        db.get("fin_accounts", "select=id,name,currency,is_default&active=is.true&order=sort,id").catch(() => [])]);
      const orders = allOrders.filter(inOrderLine);
      S.finAccounts = accounts;
      const dupes = S.orderDupes = await loadDupes(orders.map((o) => o.id));
      const urls = await db.sign([...orders.flatMap((o) => o.proof_paths || []),
        ...Object.values(dupes).flat().flatMap((x) => (x.proof_paths || []).filter((p) => !isPdf(p)))]).catch(() => ({}));
      const nDupe = orders.filter((o) => dupes[o.id]).length;
      page().innerHTML = top + (nDupe ? `<div class="note danger mb flex">${ic("alert")}<span><b>${nDupe} order</b> mirip order lain dari orang yang sama. Cek bukti bayarnya sebelum menyetujui.</span></div>` : "")
        + (orders.length ? `<div class="orders">${orders.map((o) => orderCard(o, urls, dupes[o.id])).join("")}</div>`
        : `<div class="card">${empty(`Tidak ada order${lineName} yang menunggu`, "Order baru dari Google Form akan muncul di sini.")}</div>`);
      bindLine();
      return;
    }

    if (tab === "tanpa-bukti") {
      const rows = (await db.get("order_list", "status=in.(pending,approved)&proof_paths=eq.{}&list_price=gt.0&order=submitted_at.asc")).filter(needsProof).filter(inOrderLine);
      page().innerHTML = top + `<div class="note mb">Order berbayar yang belum ada bukti bayarnya. Klik <b>Tagih bukti bayar</b> untuk membuka WhatsApp dengan pesan yang sudah terisi.
          Setelah member membalas dengan foto atau screenshot, simpan gambarnya lalu klik <b>Lampirkan bukti</b>.</div>
        <div class="card table-wrap">${rows.length ? `<table class="list"><thead><tr>
          <th>Order</th><th>Pembeli</th><th>Produk</th><th class="num">Harga</th><th>Bukti bayar</th></tr></thead><tbody>
          ${rows.map((o) => `<tr class="${o.customer_id ? "click" : ""}" ${o.customer_id ? `data-member="${o.customer_id}"` : ""}>
            <td class="nowrap">${fmtDate(o.submitted_at)}<div class="cell-sub mono">${esc(o.code || "")}</div><div>${orderStatusBadge(o.status)}</div></td>
            <td><div class="cell-main">${esc(o.name || "—")}</div><div class="cell-sub">${esc(o.email)}</div><div class="cell-sub">${esc(o.whatsapp || "Tanpa nomor WA")}</div></td>
            <td>${esc(o.product_name)}<div>${lineBadge(o.product_kind)} ${typeBadge(o.order_type, o.product_kind)}</div></td>
            <td class="num nowrap">${money(o.currency, orderPrice(o))}</td>
            <td>${o.proof_requested_at ? `<div class="cell-sub">Ditagih ${ago(o.proof_requested_at)}</div>` : `<div class="cell-sub">Belum ditagih</div>`}${proofAsk(o, true)}</td></tr>`).join("")}
          </tbody></table>` : empty("Semua order sudah ada bukti bayarnya", "Tidak ada yang perlu ditagih.")}</div>`;
      bindLine();
      return;
    }

    const status = tab === "ditolak" ? "rejected" : "approved";
    const orders = (await db.get("order_list", `status=eq.${status}&order=decided_at.desc&limit=200`)).filter(inOrderLine);
    const [urls, dupes] = await Promise.all([db.sign(orders.flatMap((o) => (o.proof_paths || []).filter((p) => !isPdf(p)))).catch(() => ({})),
      status === "approved" ? loadDupes(orders.map((o) => o.id)) : {}]);
    const twins = (o) => (dupes[o.id] || []).filter((x) => x.status === "approved");
    const nTwin = orders.filter((o) => twins(o).length).length;
    page().innerHTML = top + (nTwin ? `<div class="note warn mb flex">${ic("alert")}<span><b>${nTwin} order</b> yang disetujui mirip order lain yang juga disetujui.
        Cek apakah pembelinya memang bayar lebih dari sekali. Kalau ternyata dobel, klik <b>Batalkan</b> pada order yang tidak dibayar.</span></div>` : "")
      + `<div class="card table-wrap">${orders.length ? `<table class="list"><thead><tr>
        <th>Diputuskan</th><th>Pembeli</th><th>Produk</th><th class="num">Harga</th><th>Bukti bayar</th><th>${status === "rejected" ? "Alasan" : "Oleh"}</th><th></th></tr></thead><tbody>
        ${orders.map((o) => `<tr class="${o.customer_id ? "click" : ""}" ${o.customer_id ? `data-member="${o.customer_id}"` : ""}>
          <td class="nowrap">${fmtDateTime(o.decided_at)}<div class="cell-sub mono">${esc(o.code || "")}</div>
            ${o.cancelled_at ? `<div>${orderStatusBadge(o.status, true)}</div>` : ""}
            ${twins(o).length ? `<div><span class="badge danger" title="Mirip ${esc(twins(o).map((x) => x.code).join(", "))}">Mirip ${esc(twins(o).map((x) => shortCode(x.code)).join(", "))}</span></div>` : ""}</td>
          <td><div class="cell-main">${esc(o.name || "—")}</div><div class="cell-sub">${esc(o.email)}</div></td>
          <td>${esc(o.product_name)}<div>${lineBadge(o.product_kind)} ${typeBadge(o.order_type, o.product_kind)}</div></td>
          <td class="num nowrap">${status === "approved" ? money(o.currency, o.agreed_price) : `<span class="faint">${money(o.currency, o.list_price)}</span>`}</td>
          <td>${(o.proof_paths || []).length ? `<div class="proofs inline">${proofTiles(o.proof_paths, urls, true)}</div>`
            : needsProof(o) ? `<span class="badge warn">Belum ada</span>${proofAsk(o, true)}` : `<span class="faint">—</span>`}</td>
          <td>${status === "rejected" ? esc(o.reject_reason || "") : esc(o.decided_by_name || "—")}</td>
          <td class="right">${status === "rejected" ? `<button class="btn sm" data-reopen="${o.id}">Buka lagi</button>`
            : `<button class="btn sm ghost" data-cancel-order="${o.id}">Batalkan</button>`}</td></tr>`).join("")}
        </tbody></table>` : empty(status === "rejected" ? `Belum ada order${lineName} yang ditolak` : `Belum ada order${lineName} yang disetujui`)}</div>
        <p class="faint">Menampilkan 200 order terakhir.</p>`;
    bindLine();
  };

  // Jendela bukti bayar. Gambar ditampilkan langsung; PDF (order lama) ditampilkan di dalam panel bila browser
  // mendukung, selain itu (mis. Chrome di HP) bisa diunduh lalu dibuka di HP.
  async function viewProof(path, title = "Bukti pembayaran") {
    let url;
    try { url = await signedUrl(path); } catch (e) { return toast(e.message, true); }
    if (!isPdf(path)) {
      return modal({ title, wide: true, body: `<img class="full" src="${esc(url)}" alt="${esc(title)}">
        <p class="mt"><a href="${esc(url)}" target="_blank" rel="noopener">Buka gambar di tab baru</a></p>` });
    }
    const inline = navigator.pdfViewerEnabled === true;
    const name = path.split("/").pop();
    const r = await modal({
      title: "Bukti pembayaran (PDF)", wide: true,
      body: inline ? `<iframe class="pdf" src="${esc(url)}#view=FitH" title="Bukti pembayaran"></iframe>`
        : `<div class="note">Browser ini tidak bisa menampilkan PDF di dalam panel. Klik <b>Unduh PDF</b>, lalu buka filenya dari notifikasi unduhan.</div>`,
      buttons: [{ label: "Tutup", value: null }, { label: "Unduh PDF", value: "dl", cls: "primary" }],
    });
    if (r?.value !== "dl") return;
    try {
      const res = await call(await signedUrl(path));
      if (!res.ok) throw new ApiError("File tidak bisa diunduh.");
      const blobUrl = URL.createObjectURL(await res.blob());
      const a = document.createElement("a"); a.href = blobUrl; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    } catch (e) { toast(e.message || String(e), true); }
  }

  async function askProof(id, btn) {
    const o = (await db.get("order_list", `id=eq.${id}`))[0];
    if (!o) return toast("Order tidak ditemukan.", true);
    if (!openWa(o.whatsapp, waProofText(o))) return;
    const ok = await busy(btn, () => db.rpc("mark_proof_requested", { p_order: id, p_via: "whatsapp" }).then(() => true));
    if (ok) { toast("WhatsApp dibuka. Tekan kirim di WhatsApp."); changed(); if (current.name === "order") rerender(); }
  }

  function attachProof(id, btn) {
    const input = document.createElement("input");
    input.type = "file"; input.accept = "image/*";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const ok = await busy(btn, () => uploadProof(id, file).then(() => true));
      if (ok) { toast("Bukti bayar dilampirkan."); changed(); if (current.name === "order") rerender(); else { const dr = $(".drawer"); if (dr) drawMember(dr, dr.dataset.id); } }
    };
    input.click();
  }

  function orderCard(o, urls, dupes) {
    const blocked = String(o.note || "").startsWith("PELANGGAN DIBLOKIR");
    const free = Number(o.list_price) === 0;
    const proofs = proofTiles(o.proof_paths, urls);
    return `<div class="card order${dupes ? " is-dupe" : ""}" data-order="${o.id}">
      <div class="body">
        <div class="top"><span class="badge mono">${esc(o.code || "#" + o.id)}</span>${lineBadge(o.product_kind)}${typeBadge(o.order_type, o.product_kind)}${dupes ? `<span class="badge danger">Kemungkinan dobel</span>` : ""}<span class="faint">${ago(o.submitted_at)}</span></div>
        <div class="who">${esc(o.name || o.email)}</div>
        <dl>
          <dt>Email</dt><dd>${esc(o.email)}</dd>
          <dt>WhatsApp</dt><dd>${o.whatsapp ? `${esc(o.whatsapp)} <button class="btn ghost sm" data-wa="${esc(o.whatsapp)}">Chat</button>` : "—"}</dd>
          ${o.social ? `<dt>Media sosial</dt><dd>${esc(o.social)}</dd>` : ""}
          <dt>Produk</dt><dd><b>${esc(o.product_name)}</b></dd>
          ${o.legacy_email && o.legacy_email !== o.email ? `<dt>Email lama</dt><dd>${esc(o.legacy_email)}</dd>` : ""}
          ${o.note ? `<dt>Catatan</dt><dd>${blocked ? `<span class="badge danger">Diblokir</span> ` : ""}${esc(o.note)}</dd>` : ""}
        </dl>
        ${proofs ? `<div class="proofs">${proofs}</div>` : free ? ""
          : `<div class="note warn mt">Belum ada bukti bayar.${o.proof_requested_at ? ` Sudah ditagih ${ago(o.proof_requested_at)}.` : " Tagih lewat WhatsApp, lalu lampirkan gambar yang dikirim member."}</div>${proofAsk(o, true)}`}
        ${dupes ? dupeBox(o, dupes, urls) : ""}
      </div>
      <div class="decide">
        ${o.coupon_code ? `<div class="price-line"><span class="muted">Sebelum kupon</span><span class="v faint"><s>${money(o.currency, o.price_before_coupon)}</s></span></div>` : ""}
        <div class="price-line"><span class="muted">Harga daftar</span><span class="v">${money(o.currency, o.list_price)}</span></div>
        ${o.coupon_code ? `<div class="note ok mb coupon-on">Kupon <b class="mono">${esc(o.coupon_code)}</b> (diskon ${esc(o.coupon_percent)}%) sudah dipasang.
            <button type="button" class="btn ghost sm" data-coupon-off="${o.id}">Lepas kupon</button></div>`
          : o.coupon_hint ? `<div class="note info mb">Member ini punya kupon <b class="mono">${esc(o.coupon_hint)}</b> yang masih berlaku, tetapi tidak diisi di form.
            <button type="button" class="btn sm" data-coupon-on="${o.id}" data-code="${esc(o.coupon_hint)}">Pasang kupon</button></div>` : ""}
        ${free ? `<div class="note ok mb">Gratis: member lama yang memenuhi syarat daftar ulang.</div>` : ""}
        <label class="field"><span>Harga yang dibayar</span>
          <div class="money-input"><span>${o.currency === "USD" ? "USD" : "Rp"}</span><input type="text" inputmode="decimal" name="price" data-ref="${esc(Number(o.list_price))}" value="${esc(Number(o.list_price))}"></div>
          <div class="help">Ubah bila pembeli membayar harga lain sesuai kesepakatan.</div></label>
        ${free ? "" : orderFinFields(o)}
        ${blocked ? `<div class="note danger">Pelanggan ini diblokir. Buka blokir dulu di halaman Member bila memang ingin menyetujui.</div>`
          : `<button class="btn primary" data-approve="${o.id}">Setujui</button>`}
        <button class="btn danger" data-reject="${o.id}">Tolak</button>
      </div>
    </div>`;
  }

  // Isian keuangan di kartu order: tanggal uang masuk, akun tujuan (bila lebih dari satu), potongan biaya.
  function orderFinFields(o) {
    const accs = (S.finAccounts || []).filter((a) => a.currency === o.currency);
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(o.submitted_at));
    return `<div class="fin-fields">
      <label class="field"><span>Tanggal uang masuk</span><input type="date" name="paid_date" value="${day}" max="${todayWib()}"></label>
      ${accs.length > 1 ? `<label class="field"><span>Masuk ke akun</span><select name="account">${accs.map((a) =>
        `<option value="${a.id}"${a.is_default ? " selected" : ""}>${esc(a.name)}</option>`).join("")}</select></label>` : ""}
      <label class="field"><span>Potongan biaya <em class="faint">(bila ada)</em></span>
        <div class="money-input"><span>${o.currency === "USD" ? "USD" : "Rp"}</span><input type="text" inputmode="decimal" name="fee" placeholder="0"></div>
        <div class="help">${o.currency === "USD" ? "Biaya PayPal. Angkanya ada di rincian transaksi PayPal." : "Biaya QRIS atau transfer, bila dipotong."}</div></label>
    </div>`;
  }

  async function approveOrder(id, btn) {
    const card = btn.closest("[data-order]");
    const o = (await db.get("order_list", `id=eq.${id}`))[0];
    if (!o) return toast("Order tidak ditemukan.", true);
    const price = parseMoney(o.currency, card.querySelector("[name=price]").value);
    if (price === null || price < 0) return toast("Isi harga yang dibayar dengan angka.", true);
    const noProof = price > 0 && !(o.proof_paths || []).length;
    const paidDate = card.querySelector("[name=paid_date]")?.value || null;
    const accSel = card.querySelector("[name=account]");
    const fee = parseMoney(o.currency, card.querySelector("[name=fee]")?.value) || 0;
    if (fee < 0 || (price > 0 && fee >= price)) return toast("Potongan biaya harus lebih kecil dari harga yang dibayar.", true);
    const accName = accSel ? accSel.selectedOptions[0].textContent : (S.finAccounts || []).find((a) => a.currency === o.currency && a.is_default)?.name;
    const dupes = (S.orderDupes || {})[id] || [];
    const oddCard = oddMoney(card);
    const r = await modal({
      title: "Setujui order?",
      body: `<p><b>${esc(o.name || o.email)}</b> · ${esc(o.product_name)}<br>Harga dibayar: <b>${money(o.currency, price)}</b>` +
        (price > 0 ? `<br><span class="muted">Masuk ke ${esc(accName || "akun bawaan")}${paidDate ? `, ${fmtDay(paidDate)}` : ""}${fee ? `. Potongan ${money(o.currency, fee)}, bersih <b>${money(o.currency, price - fee)}</b>` : ""}.</span>` : "") + `</p>` +
        (oddCard.length ? `<div class="note warn mb"><b>Periksa lagi angkanya.</b> ${oddCard.map(([, t]) => esc(t)).join(" ")}</div>` : "") +
        (noProof ? `<div class="note warn mb">Order ini <b>belum ada bukti bayar</b>. Setujui hanya bila uangnya sudah kamu cek masuk ke rekening/PayPal.</div>` : "") +
        (dupes.length ? `<div class="note danger mb"><b>Kemungkinan order dobel.</b> Mirip ${dupes.map((x) => `<b>${esc(x.code || "#" + x.id)}</b> (${esc(ORDER_STATUS[x.status]?.[0] || x.status)})`).join(", ")}.
            Bila disetujui, masa aktifnya ikut menyambung dan pemasukannya ikut terhitung.</div>
          <label class="choice"><input type="checkbox" name="dupe_ok" value="1"><span>Sudah saya bandingkan bukti bayarnya. <b>Ini pembayaran yang berbeda.</b></span></label>` : ""),
      buttons: [{ label: "Batal", value: null }, { label: "Setujui", value: true, cls: "primary", submit: true,
        validate: (d) => (dupes.length && !d.dupe_ok ? "Centang dulu bahwa bukti bayarnya sudah dibandingkan, atau tolak sebagai order dobel." : "") }],
    });
    if (!r) return;
    const res = await busy(btn, () => db.rpc("approve_order_fin", {
      p_order: id, p_price: price, p_paid_date: price > 0 ? paidDate : null, p_account: accSel ? Number(accSel.value) : null, p_fee: fee || null,
      p_dupe_checked: dupes.length > 0,
    }));
    if (!res) return;
    changed();
    card.remove();
    const toolkit = o.product_kind === "toolkit";
    const until = res.ends_at ? `Berlaku sampai <b>${fmtDate(new Date(new Date(res.ends_at).getTime() - 1000).toISOString())}</b>.` : toolkit ? "Berlaku selamanya." : "Berlaku tanpa batas.";
    const m = (await loadMembers(true)).find((x) => x.id === res.customer_id);
    if (m && !m.account_sent_at) await askSendAccount(res.customer_id, `Order disetujui. ${until}`);
    else {
      const prod = S.products.find((p) => p.code === o.product_code);
      const dl = toolkit ? downloadUrl(prod) : "";
      const lang = langOf(o.currency);
      const text = tpl("kabari", { nama: m?.name || o.name || "", produk: o.product_name, berlaku_sampai: dayText(m?.last_day, lang), link_unduh: dl, kode_order: o.code || "" },
        lang, o.product_code);
      const r = await modal({
        title: "Order disetujui", body: `<div class="note ok">${until}</div><p class="mt muted">${esc(m?.name || o.name || "Orang ini")} sudah pernah menerima data login, jadi tidak perlu dikirim lagi.</p>
          ${toolkit && !dl ? `<div class="note warn">Link unduh ${esc(o.product_name)} belum diisi di Produk &amp; Harga, jadi pesannya tidak berisi link unduh.</div>` : ""}`,
        buttons: [{ label: "Tutup", value: null }, ...(m?.whatsapp ? [{ label: "Kabari lewat WhatsApp", value: "wa", cls: "wa" }] : [])],
      });
      if (r?.value === "wa") openWa(m.whatsapp, text);
    }
    if (current.name === "order") rerender();
  }

  // Pasang (code) atau lepas (null) kupon pada order yang masih menunggu. Harga daftar dihitung ulang di server.
  async function setOrderCoupon(id, code, btn) {
    const r = await modal({
      title: code ? "Pasang kupon?" : "Lepas kupon?",
      body: code ? `<p>Kupon <b class="mono">${esc(code)}</b> dipasang ke order ini, jadi harga daftarnya dipotong. Kupon terpakai saat order disetujui.</p>`
        : `<p>Harga daftar kembali ke harga penuh. Kuponnya bisa dipakai lagi selama masih berlaku.</p>`,
      buttons: [{ label: "Batal", value: null }, { label: code ? "Pasang kupon" : "Lepas kupon", value: true, cls: code ? "primary" : "danger" }],
    });
    if (!r) return;
    if (!await busy(btn, () => db.rpc("order_set_coupon", { p_order: id, p_code: code }))) return;
    toast(code ? "Kupon dipasang." : "Kupon dilepas.");
    changed();
    rerender();
  }

  async function rejectOrder(id, btn) {
    const reasons = ["Bukti pembayaran tidak valid", "Pembayaran belum diterima", "Order ganda", "Pembeli membatalkan"];
    const r = await modal({
      title: "Tolak order?",
      body: `<p class="muted">Pilih alasan. Pembeli tidak menerima email otomatis; kabari lewat WhatsApp bila perlu.</p>
        ${reasons.map((x, i) => `<label class="choice"><input type="radio" name="reason" value="${esc(x)}"${i === 0 ? " checked" : ""}><span>${esc(x)}</span></label>`).join("")}
        <label class="choice"><input type="radio" name="reason" value="__lain"><span>Lainnya</span></label>
        <label class="field"><span>Alasan lainnya</span><input type="text" name="other" placeholder="Tulis alasannya"></label>`,
      buttons: [{ label: "Batal", value: null }, {
        label: "Tolak order", value: true, cls: "danger solid", submit: true,
        validate: (d) => (d.reason === "__lain" && !String(d.other || "").trim() ? "Tulis alasan lainnya." : ""),
      }],
    });
    if (!r) return;
    const reason = r.data.reason === "__lain" ? r.data.other.trim() : r.data.reason;
    const ok = await busy(btn, () => db.rpc("reject_order", { p_order: id, p_reason: reason }).then(() => true));
    if (ok) { toast("Order ditolak."); changed(); rerender(); }
  }

  // ── Member ──────────────────────────────────────────────
  const DAY_MS = 86_400_000;
  const daysSince = (iso) => (iso ? Math.floor((Date.now() - new Date(iso).getTime()) / DAY_MS) : null);
  const lastSeen = (m) => m.last_seen_at || m.last_login_at;
  const IDLE_DAYS = 14;
  const MANY_PC = 3;
  // Filter status. Yang bertanda `true` selalu tampil walau 0; sisanya hanya tampil bila ada isinya.
  // Member dengan kupon yang masih berlaku (atau sedang dipakai order menunggu), diisi saat halaman Membership dibuka.
  let couponMap = {};
  const MEMBER_FILTERS = [
    ["semua", "Semua", () => true, true],
    ["aktif", "Aktif", (m) => m.status === "aktif" || m.status === "segera", true],
    ["segera", "Segera habis", (m) => m.status === "segera", true],
    ["habis", "Habis", (m) => m.status === "habis", true],
    ["jarang", "Jarang main", (m) => m.has_access && !m.banned && !m.is_team && !!m.last_seen_at && daysSince(m.last_seen_at) >= IDLE_DAYS],
    ["belum-login", "Belum pernah login", (m) => m.has_access && !m.banned && !!m.account_sent_at && !lastSeen(m)],
    ["belum-kirim", "Belum kirim akun", (m) => m.has_access && !m.banned && !m.account_sent_at],
    ["banyak-pc", "Banyak PC", (m) => Number(m.devices_30d) > MANY_PC],
    ["juga-klien", "Juga klien toolkit", (m) => m.is_client],
    ["kupon", "Punya kupon", (m) => !!couponMap[m.id]],
    ["tim", "Tester Team", (m) => m.is_team],
    ["blokir", "Diblokir", (m) => m.banned],
  ];
  const REGIONS = [
    ["semua", "Semua", () => true],
    ["nasional", "Nasional", (m) => m.region === "nasional"],
    ["internasional", "Internasional", (m) => m.region === "internasional"],
    ["lainnya", "Lainnya", (m) => !m.region],
  ];
  const regionBadge = (r) => (r === "nasional" ? `<span class="badge rg nas">Nasional</span>` : r === "internasional" ? `<span class="badge rg int">Internasional</span>` : "");
  const MEMBER_SORT = {
    nama: (m) => (m.name || m.email || "").toLowerCase(),
    sampai: (m) => (m.status === "tanpa-batas" ? "9999-12-31" : m.last_day || ""),
    login: (m) => lastSeen(m) || "",
    aktif: (m) => Number(m.active_days_30d || 0) * 10000 + Number(m.logins_30d || 0),
  };
  // Pilihan urutan untuk HP (judul kolom tabel tidak tampil di HP).
  const SORT_CHOICES = [["nama:1", "Urutkan: Nama A-Z"], ["aktif:-1", "Urutkan: Paling aktif"], ["login:-1", "Urutkan: Login terbaru"],
    ["login:1", "Urutkan: Paling lama tidak login"], ["sampai:1", "Urutkan: Paling cepat habis"]];
  let memberQuery = "";
  let memberRegion = "semua";
  let memberSort = { key: "nama", dir: 1 };

  const memberViews = (active) => `<div class="view-switch seg">
      <button type="button" class="${active === "daftar" ? "on" : ""}" data-go="member/semua">${ic("users")}Daftar member</button>
      <button type="button" class="${active === "juara" ? "on" : ""}" data-go="member/juara">${ic("star")}Juara teraktif</button></div>`;

  pages.member = async (filter = "semua") => {
    if (filter === "juara") return memberChampions();
    // Menu Membership: member, Tester Team, dan yang pernah berlangganan. Klien yang hanya membeli toolkit ada di menu Toolkit.
    const [all, coupons] = await Promise.all([loadMembers(true), db.get("coupon_list", "select=customer_id,state&state=in.(berlaku,dipesan)").catch(() => [])]);
    couponMap = Object.fromEntries(coupons.map((c) => [c.customer_id, c.state]));
    const list = all.filter((m) => !clientOnly(m));
    const f = MEMBER_FILTERS.find((x) => x[0] === filter) || MEMBER_FILTERS[0];
    const reg = REGIONS.find((x) => x[0] === memberRegion) || REGIONS[0];
    const inRegion = list.filter(reg[2]);
    const paying = list.filter((m) => !m.is_team);
    const active = paying.filter((m) => m.status === "aktif" || m.status === "segera");
    const count = (key) => paying.filter(MEMBER_FILTERS.find((x) => x[0] === key)[2]).length;
    const nIdle = count("jarang"), nNever = count("belum-login");
    const stat = (go, label, value, hint, alert) =>
      `<div class="card stat link${alert ? " alert" : ""}" data-go="member/${go}"><div class="label">${label}</div><div class="value">${value}</div><div class="hint">${hint}</div></div>`;

    page().innerHTML = head("Membership", "Member Dzerofour Patch Exclusive Member dan Tester Team. Klik nama untuk melihat detail.",
      `<button class="btn" id="member-csv">${ic("download")}Unduh</button>`) + memberViews("daftar") + `
      <div class="grid stats">
        ${stat("aktif", "Member aktif", active.length, `Nasional ${active.filter((m) => m.region === "nasional").length} · Internasional ${active.filter((m) => m.region === "internasional").length}`)}
        ${stat("segera", "Segera habis", count("segera"), "berakhir dalam 30 hari", false)}
        ${stat("jarang", "Jarang main", nIdle, `tidak login ${IDLE_DAYS} hari atau lebih`, nIdle > 0)}
        ${stat("belum-login", "Belum pernah login", nNever, "akun sudah dikirim", nNever > 0)}
      </div>
      <div class="toolbar">
        <div class="search">${ic("search")}<input type="text" id="member-search" inputmode="search" enterkeyhint="search" placeholder="Cari nama, email, atau nomor WA" value="${esc(memberQuery)}"></div>
        <div class="seg region" role="group" aria-label="Wilayah">${REGIONS.filter(([k, , fn]) => k !== "lainnya" || list.some(fn)).map(([k, l, fn]) =>
          `<button type="button" class="${k === reg[0] ? "on" : ""}" data-region="${k}">${l}<span class="n">${list.filter(fn).length}</span></button>`).join("")}</div>
        <select id="member-sort" class="sort-pick" aria-label="Urutkan">${SORT_CHOICES.map(([v, l]) => `<option value="${v}"${v === `${memberSort.key}:${memberSort.dir}` ? " selected" : ""}>${l}</option>`).join("")}</select>
      </div>
      <div class="tabs">${MEMBER_FILTERS.map(([k, l, fn, always]) => { const n = inRegion.filter(fn).length;
        return always || n || k === f[0] ? `<button class="tab${k === f[0] ? " active" : ""}" data-go="member/${k}">${l}<span class="n">${n}</span></button>` : ""; }).join("")}</div>
      ${f[0] === "kupon" ? `<div class="note mb">Member yang punya kupon pribadi yang masih berlaku. Ingatkan lewat WhatsApp (template Info kupon) di detail member atau Pengingat → Kupon.</div>` : ""}
      ${f[0] === "jarang" ? `<div class="note mb">Masih punya akses tapi tidak membuka launcher ${IDLE_DAYS} hari atau lebih. Sapa lewat WhatsApp, tanyakan apakah ada kendala.</div>` : ""}
      ${f[0] === "belum-login" ? `<div class="note mb">Data login sudah dikirim, tapi belum pernah berhasil masuk ke launcher. Pastikan pesannya sampai dan cara masuknya dipahami.</div>` : ""}
      ${f[0] === "banyak-pc" ? `<div class="note warn mb">Berhasil masuk dari lebih dari ${MANY_PC} PC berbeda dalam 30 hari. Mungkin akunnya dipinjamkan atau dijual. Buka detailnya untuk melihat riwayat login.</div>` : ""}
      <div class="card table-wrap" id="member-table"></div>`;

    let rows = [];
    const draw = () => {
      const q = memberQuery.trim().toLowerCase(), digits = q.replace(/\D/g, "");
      const key = MEMBER_SORT[memberSort.key] || MEMBER_SORT.nama;
      rows = inRegion.filter(f[2]).filter((m) => !q || (m.name || "").toLowerCase().includes(q) || m.email.includes(q)
        || (digits.length >= 4 && waNumber(m.whatsapp).includes(waNumber(digits) || digits)))
        .sort((a, b) => { const x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : 0) * memberSort.dir; });
      const shown = rows.slice(0, 300);
      const th = (k, label, cls = "") => `<th class="sortable${cls}${memberSort.key === k ? ` sorted ${memberSort.dir > 0 ? "asc" : "desc"}` : ""}" data-sort="${k}">${label}</th>`;
      $("#member-table").innerHTML = rows.length ? `<table class="list members"><thead><tr>${th("nama", "Nama")}<th>Status</th>${th("sampai", "Berlaku sampai")}<th>Akun login</th>${th("login", "Login terakhir")}${th("aktif", "Hari aktif (30 hari)")}</tr></thead><tbody>
        ${shown.map((m) => { const d = Number(m.active_days_30d || 0), seen = lastSeen(m), idle = seen && daysSince(seen) >= IDLE_DAYS && m.has_access;
          return `<tr class="click" data-member="${m.id}">
          <td><div class="cell-main">${esc(m.name || "—")}${m.is_team ? ` <span class="badge info">Tester</span>` : ""} ${regionBadge(m.region)}${m.is_client ? ` <span class="badge line-t" title="${esc((m.toolkits || []).join(", "))}">Juga klien</span>` : ""}</div><div class="cell-sub">${esc(m.email)}</div></td>
          <td>${statusBadge(m)}</td>
          <td class="nowrap">${m.last_day ? fmtDay(m.last_day) : m.status === "tanpa-batas" ? "Tanpa batas" : "—"}<div class="cell-sub">${daysText(m.days_left)}</div></td>
          <td>${accountBadge(m)}</td>
          <td class="nowrap"><span class="${idle ? "warn-text" : "cell-sub"}">${seen ? ago(seen) : "Belum pernah"}</span>
            ${Number(m.devices_30d) > MANY_PC ? `<div><span class="badge warn">${m.devices_30d} PC</span></div>` : ""}</td>
          <td class="nowrap"><div class="meter" title="${d} dari 30 hari, ${m.logins_30d || 0} login"><span style="width:${Math.round(Math.min(d, 30) / 30 * 100)}%"></span></div>
            <div class="cell-sub">${d ? `${d} hari · ${m.logins_30d} login` : "—"}</div></td></tr>`; }).join("")}
        </tbody></table>${rows.length > shown.length ? `<p class="faint" style="padding:10px 14px">Menampilkan 300 dari ${rows.length}. Pakai kolom cari untuk mempersempit.</p>` : ""}`
        : empty(q ? "Tidak ada yang cocok" : "Tidak ada member di sini", q ? "Coba kata kunci lain." : reg[0] !== "semua" ? "Coba pilih wilayah Semua." : "");
      $$("#member-table th[data-sort]").forEach((h) => h.onclick = () => {
        const k = h.dataset.sort;
        memberSort = memberSort.key === k ? { key: k, dir: -memberSort.dir } : { key: k, dir: k === "nama" ? 1 : -1 };
        draw();
      });
    };
    draw();
    $("#member-search").addEventListener("input", debounce((e) => { memberQuery = e.target.value; draw(); }, 120));
    $$("[data-region]").forEach((b) => b.onclick = () => { memberRegion = b.dataset.region; rerender(true); });
    $("#member-sort").onchange = (e) => { const [k, d] = e.target.value.split(":"); memberSort = { key: k, dir: Number(d) }; draw(); };
    $("#member-csv").onclick = () => downloadMembers(rows, `${f[0]}${reg[0] !== "semua" ? "-" + reg[0] : ""}`);
    if (canHover) $("#member-search").focus();
  };

  // Daftar member (sesuai filter yang tampil) sebagai CSV untuk Excel: pemisah titik koma, UTF-8 dengan BOM.
  function downloadMembers(rows, tag) {
    const cell = (v) => { const s = String(v ?? ""); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const head = ["Nama", "Email", "WhatsApp", "Wilayah", "Status", "Berlaku sampai", "Sisa hari", "Akun login", "Login terakhir",
      "Hari aktif 30 hari", "Login 30 hari", "PC 30 hari", "Toolkit", "Tester Team", "Catatan"];
    // Nomor WA ditulis sebagai teks (="0812…") supaya Excel tidak membuang angka 0 di depan.
    const body = rows.map((m) => [m.name, m.email, m.whatsapp ? `="${String(m.whatsapp).replace(/"/g, "")}"` : "",m.region === "nasional" ? "Nasional" : m.region === "internasional" ? "Internasional" : "",
      (MEMBER_STATUS[m.status] || [m.status])[0], m.status === "tanpa-batas" ? "Tanpa batas" : m.last_day || "", m.days_left ?? "",
      m.account_sent_at ? `Terkirim via ${m.account_sent_via === "email" ? "Email" : "WhatsApp"}` : m.has_account ? "Ada, belum dikirim" : "Belum ada",
      lastSeen(m) ? fmtDateTime(lastSeen(m)) : "", m.active_days_30d ?? 0, m.logins_30d ?? 0, m.devices_30d ?? 0,
      (m.toolkits || []).join(", "), m.is_team ? "Ya" : "", m.note]);
    const text = "\ufeff" + [head, ...body].map((r) => r.map(cell).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    a.download = `member-${tag}-${todayWib()}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
    toast(`${rows.length} member diunduh.`);
  }

  // ── Toolkit ─────────────────────────────────────────────
  // Alamat: #toolkit/<kode produk atau semua>/<filter>. Satu baris per klien per toolkit (view toolkit_clients).
  const TK_FILTERS = [
    ["aktif", "Aktif", (t) => t.status === "aktif"],
    // Member (yang juga klien) dikirimi data login dari menu Membership.
    ["belum-kirim", "Belum kirim akun", (t) => t.status === "aktif" && !t.account_sent_at && !t.is_member],
    ["semua", "Semua", () => true],
  ];
  const TK_STATUS = { aktif: ["Aktif", "ok"], habis: ["Habis", ""], dicabut: ["Dicabut", "danger"], blokir: ["Diblokir", "danger"] };
  const tkStatusBadge = (t) => { const [l, c] = TK_STATUS[t.status] || [t.status, ""]; return `<span class="badge ${c}">${l}</span>`; };
  let tkQuery = "";
  let tkRegion = "semua";

  pages.toolkit = async (arg = "semua") => {
    const [prodArg = "semua", fArg = "aktif"] = String(arg).split("/");
    const [rows, products] = await Promise.all([db.get("toolkit_clients", "select=*&order=bought_at.desc"), db.get("products", "select=*&order=sort")]);
    S.products = products;
    const kits = toolkitProducts();
    const kit = kits.find((p) => p.code === prodArg);
    const f = TK_FILTERS.find((x) => x[0] === fArg) || TK_FILTERS[0];
    const base = `toolkit/${kit ? kit.code : "semua"}`;
    const ofKit = (code) => rows.filter((t) => !code || t.product_code === code);
    const sales = (list) => {
      const idr = list.filter((t) => t.currency === "IDR").reduce((a, t) => a + Number(t.price || 0), 0);
      const usd = list.filter((t) => t.currency === "USD").reduce((a, t) => a + Number(t.price || 0), 0);
      return usd ? `${money("IDR", idr)} · ${money("USD", usd)}` : money("IDR", idr);
    };
    const nClients = (list) => new Set(list.filter((t) => t.status === "aktif").map((t) => t.customer_id)).size;
    const inKit = ofKit(kit?.code);
    const reg = REGIONS.find((x) => x[0] === tkRegion) || REGIONS[0];
    const inRegion = inKit.filter(reg[2]);

    page().innerHTML = head("Toolkit", "Klien yang membeli toolkit. Sekali beli, berlaku selamanya. Klik nama untuk melihat detail.",
      `<button class="btn" id="tk-csv">${ic("download")}Unduh</button>`) + `
      <div class="grid stats tk-sum">
        <div class="card stat link${!kit ? " on" : ""}" data-go="toolkit/semua/${f[0]}"><div class="label">Semua toolkit</div><div class="value">${nClients(rows)}</div>
          <div class="hint">klien aktif · ${sales(rows)}</div></div>
        ${kits.map((p) => { const mine = ofKit(p.code); return `<div class="card stat link${kit?.code === p.code ? " on" : ""}" data-go="toolkit/${p.code}/${f[0]}">
          <div class="label">${esc(p.name)}${p.on_sale ? "" : ` <span class="badge">Tidak dijual</span>`}</div><div class="value">${nClients(mine)}</div>
          <div class="hint">klien aktif · ${sales(mine)}</div></div>`; }).join("")}
      </div>
      <div class="toolbar">
        <div class="search">${ic("search")}<input type="text" id="tk-search" inputmode="search" enterkeyhint="search" placeholder="Cari nama, email, atau nomor WA" value="${esc(tkQuery)}"></div>
        <div class="seg region" role="group" aria-label="Wilayah">${REGIONS.filter(([k, , fn]) => k !== "lainnya" || inKit.some(fn)).map(([k, l, fn]) =>
          `<button type="button" class="${k === reg[0] ? "on" : ""}" data-tk-region="${k}">${l}<span class="n">${inKit.filter(fn).length}</span></button>`).join("")}</div>
      </div>
      <div class="tabs">${TK_FILTERS.map(([k, l, fn]) => { const n = inRegion.filter(fn).length;
        return k !== "belum-kirim" || n || k === f[0] ? `<button class="tab${k === f[0] ? " active" : ""}" data-go="${base}/${k}">${l}<span class="n">${n}</span></button>` : ""; }).join("")}</div>
      ${f[0] === "belum-kirim" ? `<div class="note mb">Klien yang belum menerima data login. Buka namanya, lalu kirim lewat WhatsApp.</div>` : ""}
      <div class="card table-wrap" id="tk-table"></div>
      <p class="help">Harga dan kode order dari order yang disetujui. Akses yang diberikan admin (misalnya untuk uji Tester Team) tidak punya order.</p>`;

    let shown = [];
    const draw = () => {
      const q = tkQuery.trim().toLowerCase(), digits = q.replace(/\D/g, "");
      shown = inRegion.filter(f[2]).filter((t) => !q || (t.name || "").toLowerCase().includes(q) || t.email.includes(q)
        || (digits.length >= 4 && waNumber(t.whatsapp).includes(waNumber(digits) || digits)));
      $("#tk-table").innerHTML = shown.length ? `<table class="list"><thead><tr><th>Nama</th>${kit ? "" : "<th>Toolkit</th>"}<th>Tanggal beli</th>
        <th class="num">Harga</th><th>Akun login</th><th>Status</th></tr></thead><tbody>
        ${shown.map((t) => `<tr class="click" data-member="${t.customer_id}">
          <td><div class="cell-main">${esc(t.name || "—")} ${regionBadge(t.region)}${t.is_member ? ` <span class="badge line-m">Juga member</span>` : ""}</div>
            <div class="cell-sub">${esc(t.email)}${t.whatsapp ? " · " + esc(t.whatsapp) : ""}</div></td>
          ${kit ? "" : `<td>${esc(t.product_name)}</td>`}
          <td class="nowrap">${fmtDate(t.bought_at)}${t.order_code ? `<div class="cell-sub mono">${esc(t.order_code)}</div>` : `<div class="cell-sub">${esc(SOURCE[t.source] || t.source || "")}</div>`}</td>
          <td class="num nowrap">${t.price != null ? money(t.currency, t.price) : `<span class="faint">—</span>`}</td>
          <td>${t.account_sent_at ? `<span class="badge ok">Terkirim via ${t.account_sent_via === "email" ? "Email" : "WhatsApp"}</span>`
            : t.status === "aktif" ? `<span class="badge warn">Belum dikirim</span>` : `<span class="faint">—</span>`}</td>
          <td>${tkStatusBadge(t)}</td></tr>`).join("")}</tbody></table>`
        : rows.length ? empty(q ? "Tidak ada yang cocok" : "Tidak ada klien di sini", q ? "Coba kata kunci lain." : reg[0] !== "semua" ? "Coba pilih wilayah Semua." : "")
        : empty("Belum ada klien toolkit", "Klien muncul di sini setelah order toolkit disetujui, atau setelah akses toolkit diberikan dari detail orangnya.");
    };
    draw();
    $("#tk-search").addEventListener("input", debounce((e) => { tkQuery = e.target.value; draw(); }, 120));
    $$("[data-tk-region]").forEach((b) => b.onclick = () => { tkRegion = b.dataset.tkRegion; rerender(true); });
    $("#tk-csv").onclick = () => downloadCsv(`toolkit-${kit ? kit.code : "semua"}-${f[0]}`,
      ["Nama", "Email", "WhatsApp", "Wilayah", "Toolkit", "Tanggal beli", "Kode order", "Mata uang", "Harga", "Akun login", "Status", "Juga member"],
      shown.map((t) => [t.name, t.email, t.whatsapp ? `="${String(t.whatsapp).replace(/"/g, "")}"` : "",
        t.region === "nasional" ? "Nasional" : t.region === "internasional" ? "Internasional" : "", t.product_name,
        t.bought_at ? todayWibOf(t.bought_at) : "", t.order_code, t.currency, t.price ?? "",
        t.account_sent_at ? `Terkirim via ${t.account_sent_via === "email" ? "Email" : "WhatsApp"}` : "Belum dikirim",
        (TK_STATUS[t.status] || [t.status])[0], t.is_member ? "Ya" : ""]), "klien");
    if (canHover) $("#tk-search").focus();
  };
  const todayWibOf = (iso) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(iso));

  // CSV untuk Excel: pemisah titik koma, UTF-8 dengan BOM.
  function downloadCsv(name, head, body, what) {
    const cell = (v) => { const s = String(v ?? ""); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const text = "﻿" + [head, ...body].map((r) => r.map(cell).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    a.download = `${name}-${todayWib()}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
    toast(`${body.length} ${what} diunduh.`);
  }

  // ── Juara member teraktif ───────────────────────────────
  const CHAMP_PERIODS = [["month", "Bulan ini"], ["30d", "30 hari"], ["all", "Sepanjang waktu"]];
  let champPeriod = "month";
  let champRegion = "semua";
  const champPeriodText = (p) => (p === "month" ? `bulan ${BULAN_PANJANG[Number(todayWib().slice(5, 7)) - 1]} ${todayWib().slice(0, 4)}` : p === "30d" ? "30 hari terakhir" : "sepanjang waktu");

  async function memberChampions() {
    const d = await db.rpc("member_leaderboard", { p_period: champPeriod, p_region: champRegion === "semua" ? null : champRegion, p_limit: 10 });
    const rank = d.ranking || [];
    const top = rank.slice(0, 3), rest = rank.slice(3);
    const MEDAL = ["gold", "silver", "bronze"];
    const champPeriodEn = (p) => (p === "month" ? `in ${new Date().toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: TZ })}` : p === "30d" ? "in the last 30 days" : "of all time");
    const waText = (r) => { const lang = langOf(r.region);
      return tpl("juara", { nama: r.name || "", peringkat: r.rank, periode: lang === "en" ? champPeriodEn(champPeriod) : champPeriodText(champPeriod), hari_aktif: r.days }, lang); };
    const podium = (r, i) => `<div class="podium-card ${MEDAL[i]} click" data-member="${r.id}">
        <div class="medal">${r.rank}</div>
        <div class="p-name">${esc(r.name || r.email)}</div>
        <div class="p-meta">${regionBadge(r.region)}</div>
        <div class="p-days"><b>${r.days}</b> hari aktif</div>
        <div class="cell-sub">${r.logins} login · terakhir ${ago(r.last_at)}</div>
        <div class="flex" style="justify-content:center">${r.whatsapp ? `<button type="button" class="btn wa sm" data-congrats="${r.rank}">Ucapkan selamat</button>` : ""}
          <button type="button" class="btn sm" data-champ-cert="${r.rank}">Beri sertifikat</button></div>
      </div>`;
    page().innerHTML = head("Membership", "Member yang paling rajin membuka Dzerofour Launcher.") + memberViews("juara") + `
      <div class="toolbar">
        <div class="seg" role="group" aria-label="Periode">${CHAMP_PERIODS.map(([k, l]) => `<button type="button" class="${k === champPeriod ? "on" : ""}" data-champ-period="${k}">${l}</button>`).join("")}</div>
        <div class="seg" role="group" aria-label="Wilayah">${REGIONS.filter(([k]) => k !== "lainnya").map(([k, l]) => `<button type="button" class="${k === champRegion ? "on" : ""}" data-champ-region="${k}">${l}</button>`).join("")}</div>
      </div>
      ${top.length ? `<div class="podium">${top.map(podium).join("")}</div>` : `<div class="card">${empty("Belum ada yang login di periode ini", "Coba pilih periode lain.")}</div>`}
      ${rest.length ? `<div class="card table-wrap mt"><table class="list"><thead><tr><th>Peringkat</th><th>Nama</th><th>Hari aktif</th><th>Login</th><th>Login terakhir</th><th></th></tr></thead><tbody>
        ${rest.map((r) => `<tr class="click" data-member="${r.id}"><td class="rank-no">${r.rank}</td>
          <td><div class="cell-main">${esc(r.name || "—")} ${regionBadge(r.region)}</div><div class="cell-sub">${esc(r.email)}</div></td>
          <td class="nowrap"><b>${r.days}</b> hari</td><td>${r.logins}</td><td class="nowrap cell-sub">${ago(r.last_at)}</td>
          <td class="right"><button type="button" class="btn sm" data-champ-cert="${r.rank}">Sertifikat</button></td></tr>`).join("")}</tbody></table></div>` : ""}
      ${(d.excluded || []).length ? `<div class="note warn mt"><b>Tidak ikut dihitung</b> karena berhasil masuk dari lebih dari ${MANY_PC} PC dalam 30 hari (kemungkinan akunnya dipinjamkan):
        ${d.excluded.map((x) => `<a href="#" data-member="${x.id}">${esc(x.name || x.email)}</a> (${x.devices_30d} PC)`).join(", ")}.</div>` : ""}
      <p class="help mt">Peringkat dihitung dari <b>jumlah hari aktif</b>, yaitu hari dengan minimal satu kali berhasil masuk ke launcher. Membuka launcher berkali-kali dalam sehari tetap dihitung satu hari.
        Bila sama, yang lebih banyak login lalu yang paling baru login di depan. Anggota tim, member diblokir, dan member tanpa akses tidak ikut. ${d.players ? `${d.players} member ikut dihitung.` : ""}</p>`;
    $$("[data-champ-period]").forEach((b) => b.onclick = () => { champPeriod = b.dataset.champPeriod; rerender(true); });
    $$("[data-champ-region]").forEach((b) => b.onclick = () => { champRegion = b.dataset.champRegion; rerender(true); });
    $$("[data-congrats]").forEach((b) => b.onclick = (e) => { e.stopPropagation(); const r = rank.find((x) => String(x.rank) === b.dataset.congrats); openWa(r.whatsapp, waText(r)); });
    // Sertifikat Member Teraktif: periode, peringkat, dan hari aktif langsung terisi.
    const certPeriod = champPeriod === "month" ? `${BULAN_PANJANG[Number(todayWib().slice(5, 7)) - 1]} ${todayWib().slice(0, 4)}` : champPeriod === "30d" ? "30 hari terakhir" : "sepanjang waktu";
    $$("[data-champ-cert]").forEach((b) => b.onclick = (e) => {
      e.stopPropagation();
      const r = rank.find((x) => String(x.rank) === b.dataset.champCert);
      certIssue({ tpl: "MT", customerId: r.id, vars: { periode: certPeriod, peringkat: String(r.rank), hari_aktif: String(r.days) } });
    });
    $$(".note a[data-member]").forEach((a) => a.onclick = (e) => { e.preventDefault(); openMember(a.dataset.member); });
  }

  // ── Detail member (panel samping) ───────────────────────
  // Detail member dicatat di riwayat browser, supaya tombol Kembali di HP menutup detail, bukan keluar dari panel.
  function removeDrawer() { $("#layer").querySelectorAll(".drawer, .drawer-back").forEach((el) => el.remove()); }
  function closeDrawer() {
    if (!$(".drawer")) return;
    if (history.state?.d04drawer) history.back(); else removeDrawer();
  }
  window.addEventListener("popstate", () => { if (!history.state?.d04drawer) { removeDrawer(); closeSheet(); } });

  async function openMember(id) {
    removeDrawer();
    const back = document.createElement("div"); back.className = "drawer-back";
    const dr = document.createElement("aside"); dr.className = "drawer"; dr.dataset.id = id;
    dr.innerHTML = `<div class="loading">Memuat…</div>`;
    back.addEventListener("click", closeDrawer);
    $("#layer").append(back, dr);
    if (!history.state?.d04drawer) history.pushState({ d04drawer: 1 }, "");
    try { await drawMember(dr, id); } catch (e) { dr.innerHTML = `<div class="drawer-body"><div class="note danger">${esc(e.message)}</div></div>`; }
  }

  async function drawMember(dr, id) {
    const [d, coupons] = await Promise.all([db.rpc("customer_detail", { p_customer: id }),
      db.get("coupon_list", `customer_id=eq.${id}&order=id.desc`).catch(() => [])]);
    const m = d.customer;
    // Login aplikasi toolkit (toolkit-activate) dicatat terpisah dari login launcher.
    const uid = m.has_account ? (await db.get("customers", `id=eq.${id}&select=user_id`).catch(() => []))[0]?.user_id : null;
    const tkLogins = uid ? await db.get("toolkit_login_log", `user_id=eq.${uid}&order=at.desc&limit=10`).catch(() => []) : [];
    const periods = d.periods || [];
    const memberPeriods = periods.filter((p) => (p.product_kind || productKind(p.product_code)) === "member");
    const toolkitPeriods = periods.filter((p) => (p.product_kind || productKind(p.product_code)) === "toolkit");
    const kits = d.toolkits || [];
    const client = clientOnly(m);
    const now = Date.now();
    const periodState = (p) => p.revoked_at ? ["Dicabut", "danger"] : new Date(p.starts_at).getTime() > now ? ["Belum mulai", ""]
      : !p.ends_at || new Date(p.ends_at).getTime() > now ? ["Berjalan", "ok"] : ["Selesai", ""];
    let main;
    if (m.status === "tanpa-batas") main = `<div class="big-date">Tanpa batas</div><div class="muted">Akses Dzerofour Patch tidak berakhir${m.is_team ? " (anggota tim)" : ""}.</div>`;
    else if (m.last_day) main = `<div class="muted">${m.days_left < 0 ? "Berakhir pada" : "Berlaku sampai"}</div><div class="big-date">${fmtDay(m.last_day, true)}</div><div>${statusBadge(m)} <span class="muted">${daysText(m.days_left)}</span></div>`;
    else main = `<div class="muted">Belum berlangganan Exclusive Member.</div>`;
    const many = d.devices_30d > 3;
    const periodTable = (list) => list.length ? `<div class="table-wrap mt"><table class="list"><thead><tr><th>Produk</th><th>Periode</th><th>Asal</th><th></th></tr></thead><tbody>
      ${list.map((p) => { const [l, c] = periodState(p); return `<tr>
        <td>${esc(p.product_name)}<div><span class="badge ${c}">${l}</span></div></td>
        <td class="nowrap">${fmtDate(p.starts_at)} – ${p.last_day ? fmtDay(p.last_day) : p.product_kind === "toolkit" ? "selamanya" : "tanpa batas"}${p.revoke_reason ? `<div class="cell-sub">${esc(p.revoke_reason)}</div>` : ""}</td>
        <td>${esc(SOURCE[p.source] || p.source)}${p.order_code ? `<div class="cell-sub mono">${esc(p.order_code)}</div>` : ""}</td>
        <td class="right">${p.revoked_at ? "" : `<button class="btn ghost sm" data-revoke="${p.id}">Cabut</button>`}</td></tr>`; }).join("")}
      </tbody></table></div>` : "";
    const couponRows = coupons.map((c) => `<div class="tk-item"><div><span class="mono"><b>${esc(c.code)}</b></span> ${couponBadge(c)}</div>
        <div class="cell-sub">${esc(c.campaign_name)} · diskon ${esc(c.percent)}%${c.state === "belum-dikirim" ? " · belum dikirim"
          : c.used_order_code ? ` · dipakai di order <span class="mono">${esc(c.used_order_code)}</span>`
          : c.pending_order_code ? ` · dipakai order menunggu <span class="mono">${esc(c.pending_order_code)}</span>`
          : c.valid_until ? ` · ${c.state === "berakhir" ? "berakhir" : "berlaku sampai"} ${fmtDateTime(c.valid_until)}` : ""}${c.note ? `<br>${esc(c.note)}` : ""}</div>
        ${c.state === "berlaku" && m.whatsapp ? `<button class="btn wa sm mt" data-coupon-wa-m="${c.id}">Info kupon lewat WhatsApp</button>` : ""}</div>`).join("");
    const memberCard = `<div class="card pad"><h3 class="line-head lm">Membership</h3>${main}
          <div class="mt"><button class="btn sm" data-grant="member">${client ? "Beri akses Exclusive Member" : "Tambah masa aktif"}</button></div>
          ${periodTable(memberPeriods)}
          ${client ? "" : `<h4 class="mt" style="margin-bottom:6px">Kupon</h4>${couponRows || `<p class="muted" style="margin:0">Belum ada kupon.</p>`}`}
        </div>`;
    const toolkitCard = `<div class="card pad"><h3 class="line-head lt">Toolkit</h3>
          ${kits.length ? `<div class="tk-own">${kits.map((t) => `<div class="tk-item"><div><b>${esc(t.product_name)}</b> ${tkStatusBadge(t)}</div>
            <div class="cell-sub">Sejak ${fmtDate(t.bought_at)}${t.order_code ? ` · <span class="mono">${esc(t.order_code)}</span>` : ""}${t.price != null ? ` · ${money(t.currency, t.price)}` : ""}${t.last_day ? ` · sampai ${fmtDay(t.last_day)}` : t.status === "aktif" ? " · selamanya" : ""}</div></div>`).join("")}</div>`
            : `<p class="muted" style="margin:0">Belum punya toolkit.</p>`}
          <div class="mt"><button class="btn sm" data-grant="toolkit">Beri akses toolkit</button></div>
          ${periodTable(toolkitPeriods)}
        </div>`;

    dr.innerHTML = `
      <div class="drawer-head"><button class="icon-btn back" data-close title="Kembali">${ic("back")}</button>
        <div class="grow"><h2>${esc(m.name || m.email)}</h2><div class="muted">${esc(m.email)}</div><div class="flex" style="margin-top:6px">${statusBadge(m)}${m.is_team ? `<span class="badge info">Tester Team</span>` : ""}
          ${!client && m.is_client ? `<span class="badge line-t">Juga klien toolkit</span>` : ""}</div></div>
        <button class="icon-btn close" data-close title="Tutup">${ic("close")}</button></div>
      <div class="drawer-body">
        ${m.banned ? `<div class="note danger"><b>Diblokir.</b> ${esc(m.ban_reason || "")}<br>Member ini tidak bisa masuk ke Dzerofour Launcher.</div>` : ""}

        ${client ? toolkitCard + memberCard : memberCard + toolkitCard}

        <div class="card pad"><h3>Akun login</h3>
          ${!m.has_access ? `<p class="muted" style="margin:0">Belum ada akses aktif, jadi data login belum bisa dikirim.</p>`
            : m.banned ? `<p class="muted" style="margin:0">Diblokir.</p>`
            : `<p style="margin:0 0 10px">${m.account_sent_at ? `Terakhir dikirim lewat <b>${m.account_sent_via === "email" ? "Email" : "WhatsApp"}</b>, ${fmtDateTime(m.account_sent_at)}.` : `<span class="badge warn">Belum dikirim</span>`}</p>
              ${m.whatsapp ? linkNote(m) : ""}
              <div class="flex"><button class="btn primary" data-send="email">${m.account_sent_at ? "Kirim ulang lewat Email" : "Kirim lewat Email"}</button>
              ${m.whatsapp ? `<button class="btn wa" data-send="whatsapp">${m.account_sent_at ? "Kirim ulang lewat WhatsApp" : "Kirim lewat WhatsApp"}</button>` : ""}</div>
              ${client && !m.whatsapp ? `<p class="muted">Nomor WhatsApp belum diisi. Isi dulu di Data &amp; kontak.</p>` : ""}
              <p class="help">Setiap pengiriman membuat password baru. Password lama otomatis tidak berlaku.${client ? " Email untuk klien toolkit berisi link unduh setiap toolkit yang dimiliki." : ""}</p>`}
        </div>

        <div class="card pad"><h3>Data &amp; kontak</h3>
          <form id="member-form">
            <label class="field"><span>Nama</span><input type="text" name="name" value="${esc(m.name || "")}"></label>
            <div class="row2"><label class="field"><span>WhatsApp</span><input type="text" name="whatsapp" value="${esc(m.whatsapp || "")}"></label>
            <label class="field"><span>Media sosial</span><input type="text" name="social" value="${esc(m.social || "")}"></label></div>
            <label class="field"><span>Catatan</span><textarea name="note" rows="2">${esc(m.note || "")}</textarea></label>
            <div class="flex"><button class="btn" type="submit">Simpan</button>${m.whatsapp ? `<button class="btn ghost" type="button" data-wa="${esc(m.whatsapp)}">Chat WhatsApp</button>` : ""}
              <button class="btn ghost" type="button" data-give-cert>${ic("award")}Beri sertifikat</button></div>
          </form>
        </div>

        <div class="card pad"><h3>Riwayat login</h3>
          ${many ? `<div class="note warn mb">Akun ini dipakai di <b>${d.devices_30d} PC berbeda</b> dalam 30 hari terakhir. Mungkin dipinjamkan ke orang lain.</div>` : ""}
          ${(d.logins || []).length ? `<table class="list"><tbody>${d.logins.map((l) => { const [t, c] = LOGIN_RESULT[l.result] || [l.result, ""]; return `<tr>
            <td class="nowrap">${fmtDateTime(l.at)}</td><td><span class="badge ${c}">${esc(t)}</span></td><td class="cell-sub mono">PC ${esc(l.device)}</td></tr>`; }).join("")}</tbody></table>`
            : `<p class="muted" style="margin:0">Belum pernah masuk ke Dzerofour Launcher.</p>`}
          ${tkLogins.length ? `<h4 class="mt" style="margin-bottom:6px">Aplikasi toolkit</h4><table class="list"><tbody>${tkLogins.map((l) => { const [t, c] = LOGIN_RESULT[l.result] || [l.result, ""]; return `<tr>
            <td class="nowrap">${fmtDateTime(l.at)}</td><td>${esc(productName(l.product_code))} <span class="cell-sub">v${esc(l.version)}</span></td><td><span class="badge ${c}">${esc(t)}</span></td><td class="cell-sub mono">PC ${esc(String(l.device).slice(0, 8))}</td></tr>`; }).join("")}</tbody></table>` : ""}
        </div>

        ${(d.orders || []).length ? `<div class="card pad"><h3>Order</h3><div class="table-wrap"><table class="list"><tbody>${d.orders.map((o) => `<tr>
          <td class="nowrap">${fmtDate(o.submitted_at)}<div class="cell-sub mono">${esc(o.code || "")}</div></td>
          <td>${esc(o.product_name)}<div>${lineBadge(o.product_kind)} ${typeBadge(o.order_type, o.product_kind)}</div></td>
          <td class="num nowrap">${o.status === "approved" ? money(o.currency, o.agreed_price) : money(o.currency, o.list_price)}</td>
          <td>${orderStatusBadge(o.status, !!o.cancelled_at)}${o.status === "rejected" && o.reject_reason ? `<div class="cell-sub">${esc(o.reject_reason)}</div>` : ""}</td>
          <td class="right">${o.status === "approved" ? `<button class="btn ghost sm" data-cancel-order="${o.id}">Batalkan</button>` : ""}</td></tr>`).join("")}</tbody></table></div>
          ${d.orders.some((o) => o.status === "approved") ? `<p class="help">Order dobel atau salah setujui? Klik <b>Batalkan</b>: aksesnya dicabut dan pemasukannya dicoret sekaligus.</p>` : ""}</div>` : ""}

        ${(d.reminders || []).length ? `<div class="card pad"><h3>Pengingat terkirim</h3><table class="list"><tbody>${d.reminders.map((r) => `<tr>
          <td class="nowrap">${fmtDateTime(r.sent_at)}</td><td>${r.days_before ? `${r.days_before} hari sebelum habis` : "Saat habis"}</td>
          <td>${r.channel === "email" ? "Email otomatis" : "WhatsApp"}</td></tr>`).join("")}</tbody></table></div>` : ""}

        <div class="card pad"><h3>Blokir</h3>
          ${m.banned ? `<button class="btn" data-ban="0">Buka blokir</button>`
            : `<p class="muted" style="margin:0 0 10px">Untuk pelanggaran seperti menjual atau meminjamkan akun. Member yang diblokir tidak bisa masuk ke launcher.</p><button class="btn danger" data-ban="1">Blokir member ini</button>`}
        </div>

        <div class="card pad danger-zone"><h3>Hapus member</h3>
          <p class="muted" style="margin:0 0 10px">Menghapus member ini beserta <b>semua datanya</b>: akses, akun login launcher, order, bukti bayar, dan riwayatnya. Tidak bisa dibatalkan.</p>
          <button class="btn danger" data-delete-member>Hapus member ini</button>
        </div>
      </div>`;

    $$("[data-close]", dr).forEach((b) => b.onclick = closeDrawer);
    const giveCert = $("[data-give-cert]", dr);
    if (giveCert) giveCert.onclick = () => certIssue({ customerId: id });
    $$("[data-coupon-wa-m]", dr).forEach((b) => b.onclick = () => {
      const c = coupons.find((x) => x.id === Number(b.dataset.couponWaM));
      openWa(m.whatsapp, couponWaText({ ...c, whatsapp: m.whatsapp }, "info_kupon"));
    });
    $$("[data-send]", dr).forEach((b) => b.onclick = async () => {
      if (m.account_sent_at && !(await confirmBox("Kirim ulang data login?", "Password baru akan dibuat. Password yang lama tidak bisa dipakai lagi.", "Kirim ulang"))) return;
      if (await sendAccount(m.id, b.dataset.send, b)) drawMember(dr, id);
    });
    dr.querySelector("#member-form").onsubmit = async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target).entries());
      const ok = await busy(e.submitter, () => db.rpc("update_customer", { p_customer: m.id, p_name: f.name, p_whatsapp: f.whatsapp, p_social: f.social, p_note: f.note }).then(() => true));
      if (ok) { toast("Data disimpan."); changed(); }
    };
    $$("[data-revoke]", dr).forEach((b) => b.onclick = async () => {
      const per = periods.find((x) => String(x.id) === b.dataset.revoke) || {};
      const left = Number(per.paid || 0) - Number(per.refunded || 0);
      const accs = per.order_id && left > 0
        ? (await db.get("fin_accounts", `select=id,name,is_default&active=is.true&currency=eq.${per.currency}&order=sort,id`).catch(() => [])) : [];
      const canRefund = accs.length > 0;
      const fromOrder = per.order_id && per.order_status === "approved";
      const r = await modal({
        title: "Cabut periode ini?",
        body: `${fromOrder ? `<div class="note warn mb">Periode ini dari order <b>${esc(per.order_code || "#" + per.order_id)}</b>.
            Kalau ordernya <b>dobel atau salah setujui</b>, pakai <b>Batalkan order</b> saja: akses dicabut dan pemasukannya dicoret sekaligus.
            Mencabut di sini hanya menghentikan akses; uangnya tetap terhitung di Keuangan.</div>` : ""}
          <p class="muted">Akses dari periode ini berhenti saat itu juga. Gunakan untuk refund atau anggota tim yang keluar.</p>
          <label class="field"><span>Alasan</span><input type="text" name="reason" placeholder="Contoh: refund, keluar dari tim"></label>
          ${canRefund ? `<label class="choice"><input type="checkbox" name="refund" value="1"><span><b>Catat refund ke Keuangan</b><br>
              <span class="muted">Dibayar ${money(per.currency, per.paid)}${Number(per.refunded) ? `, sudah direfund ${money(per.currency, per.refunded)}` : ""}.</span></span></label>
            <div class="refund-fields" hidden>
              <div class="row2"><label class="field"><span>Jumlah dikembalikan</span><div class="money-input"><span>${per.currency === "USD" ? "USD" : "Rp"}</span>
                <input type="text" inputmode="decimal" name="refund_amount" value="${esc(left)}"></div></label>
              <label class="field"><span>Tanggal uang dikembalikan</span><input type="date" name="refund_date" value="${todayWib()}" max="${todayWib()}"></label></div>
              ${accs.length > 1 ? `<label class="field"><span>Dari akun</span><select name="refund_account">${accs.map((a) => `<option value="${a.id}"${a.is_default ? " selected" : ""}>${esc(a.name)}</option>`).join("")}</select></label>`
                : `<input type="hidden" name="refund_account" value="${accs[0].id}">`}
            </div>` : ""}`,
        onOpen: (f) => { const c = f.querySelector("[name=refund]"); if (c) c.onchange = () => { f.querySelector(".refund-fields").hidden = !c.checked; }; },
        buttons: [{ label: "Batal", value: null }, ...(fromOrder ? [{ label: "Batalkan order", value: "cancel" }] : []),
          { label: "Cabut", value: true, cls: "danger solid", submit: true, validate: (x) => {
          if (!x.reason.trim()) return "Tulis alasannya.";
          if (x.refund) { const v = parseMoney(per.currency, x.refund_amount); if (!v || v <= 0 || v > left) return `Jumlah refund antara 0 dan ${money(per.currency, left)}.`; }
          return "";
        } }],
      });
      if (!r) return;
      if (r.value === "cancel") return cancelOrder(per.order_id, b);
      if (await busy(b, () => db.rpc("revoke_entitlement", { p_id: Number(b.dataset.revoke), p_reason: r.data.reason.trim() }).then(() => true))) {
        let msg = "Periode dicabut.";
        if (r.data.refund) {
          const done = await busy(null, () => db.rpc("fin_add_entry", { p: {
            kind: "refund", date: r.data.refund_date, account_id: Number(r.data.refund_account), amount: parseMoney(per.currency, r.data.refund_amount),
            order_id: per.order_id, description: `Refund ${per.order_code || ""}: ${r.data.reason.trim()}`.trim() } }).then(() => true));
          if (done) msg = "Periode dicabut dan refund dicatat di Keuangan.";
        }
        toast(msg); changed(); drawMember(dr, id);
      }
    });
    $$("[data-ban]", dr).forEach((b) => b.onclick = async () => {
      if (b.dataset.ban === "0") {
        if (!(await confirmBox("Buka blokir?", "Member bisa masuk ke launcher lagi selama masih punya masa aktif.", "Buka blokir"))) return;
        if (await busy(b, () => db.rpc("set_ban", { p_customer: m.id, p_banned: false }).then(() => true))) { toast("Blokir dibuka."); changed(); drawMember(dr, id); }
        return;
      }
      const r = await modal({
        title: "Blokir member ini?",
        body: `<p>Member tidak bisa masuk ke Dzerofour Launcher dan order barunya tidak bisa disetujui.</p>
          <label class="field"><span>Alasan</span><input type="text" name="reason" placeholder="Contoh: akun dijual ke orang lain"></label>`,
        buttons: [{ label: "Batal", value: null }, { label: "Blokir", value: true, cls: "danger solid", submit: true, validate: (x) => (!x.reason.trim() ? "Tulis alasannya." : "") }],
      });
      if (!r) return;
      if (await busy(b, () => db.rpc("set_ban", { p_customer: m.id, p_banned: true, p_reason: r.data.reason.trim() }).then(() => true))) {
        toast("Member diblokir."); changed(); drawMember(dr, id);
      }
    });
    $$("[data-grant]", dr).forEach((b) => b.onclick = async () => { if (await grantDialog(m.email, m.name, false, b.dataset.grant)) drawMember(dr, id); });
    $$("[data-delete-member]", dr).forEach((b) => b.onclick = () => deleteMember(m, b));
  }

  // Hapus member: semua data di database dan akun login (lewat delete_customer), lalu file bukti bayarnya.
  async function deleteMember(m, btn) {
    const r = await modal({
      title: "Hapus member ini?",
      body: `<p><b>${esc(m.name || m.email)}</b><br><span class="muted">${esc(m.email)}</span></p>
        <div class="note danger mb">Yang dihapus permanen:<ul style="margin:6px 0 0;padding-left:18px">
          <li>Semua akses (Exclusive Member dan toolkit). Member langsung tidak bisa masuk ke Dzerofour Launcher.</li>
          <li>Akun login launcher, sesi, dan riwayat login.</li>
          <li>Semua order dan file bukti bayarnya. Catatan uangnya di Keuangan tetap disimpan.</li>
          <li>Catatan pengingat dan data kontak.</li></ul></div>
        <p class="muted">Bila dia member lama, data lamanya tetap ada sehingga dia bisa daftar ulang lagi. Catatan di menu Aktivitas tetap disimpan.</p>
        <label class="field"><span>Ketik email member untuk konfirmasi</span><input type="text" name="confirm" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${esc(m.email)}"></label>`,
      buttons: [{ label: "Batal", value: null }, {
        label: "Hapus permanen", value: true, cls: "danger solid", submit: true,
        validate: (x) => (String(x.confirm || "").trim().toLowerCase() !== m.email ? "Email yang diketik tidak sama." : ""),
      }],
    });
    if (!r) return;
    const res = await busy(btn, () => db.rpc("delete_customer", { p_customer: m.id, p_confirm_email: r.data.confirm.trim() }));
    if (!res) return;
    let filesNote = "";
    if ((res.paths || []).length) {
      try { await removeProofFiles(res.paths); }
      catch { filesNote = " File bukti bayar belum terhapus dari penyimpanan; beri tahu pemilik."; }
    }
    toast(`${res.email} dihapus: ${res.orders} order, ${res.periods} periode akses${res.login_deleted ? ", akun login" : ""}.${filesNote}`, !!filesNote);
    closeDrawer();
    changed();
    rerender();
  }

  // kind: "member" (Exclusive Member) atau "toolkit" (pilihan toolkit, bawaan selamanya).
  async function grantDialog(email, name, team = false, kind = "member") {
    const tk = kind === "toolkit";
    const opts = S.products.filter((p) => p.kind === kind).map((p) => `<option value="${esc(p.code)}">${esc(p.name)}</option>`).join("");
    const r = await modal({
      title: team ? "Tambah anggota Tester Team" : tk ? "Beri akses toolkit" : "Tambah masa aktif",
      body: `${team ? `<label class="field"><span>Email (akun Google anggota)</span><input type="email" name="email" placeholder="nama@gmail.com"></label>
          <label class="field"><span>Nama</span><input type="text" name="name"></label>`
          : tk ? `<p class="muted">Untuk uji Tester Team, hadiah, atau koreksi. Tidak masuk Keuangan. Pembelian toolkit biasa cukup lewat order.</p>`
          : `<p class="muted">Untuk hadiah, kompensasi, atau koreksi. Tidak masuk Keuangan. Bila masih ada masa aktif, tambahan ini disambung di akhirnya.</p>`}
        ${team ? `<input type="hidden" name="product" value="${MEMBER_PRODUCT}"><input type="hidden" name="months" value="">`
          : `<label class="field"><span>${tk ? "Toolkit" : "Produk"}</span><select name="product">${opts}</select></label>
          <label class="field"><span>Lama</span><select name="months"><option value="1">1 bulan</option><option value="3">3 bulan</option><option value="6">6 bulan</option><option value="12"${tk ? "" : " selected"}>12 bulan</option><option value=""${tk ? " selected" : ""}>${tk ? "Selamanya" : "Tanpa batas"}</option></select></label>
          <label class="field"><span>Alasan</span><input type="text" name="note" placeholder="${tk ? "Contoh: uji Tester Team" : "Contoh: kompensasi server down"}"></label>`}`,
      buttons: [{ label: "Batal", value: null }, {
        label: team ? "Tambahkan" : "Tambah", value: true, cls: "primary", submit: true,
        validate: (x) => team ? (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(x.email || "").trim()) ? "Isi email yang benar." : "")
          : (!String(x.note || "").trim() ? "Tulis alasannya." : ""),
      }],
    });
    if (!r) return false;
    const res = await busy(null, () => db.rpc("grant_access", {
      p_email: team ? r.data.email.trim() : email, p_product: r.data.product, p_months: r.data.months ? Number(r.data.months) : null,
      p_team: team, p_name: team ? r.data.name : name, p_note: team ? "Anggota tim" : r.data.note,
    }));
    if (!res) return false;
    toast(team ? "Anggota Tester Team ditambahkan." : tk ? "Akses toolkit diberikan." : "Masa aktif ditambahkan.");
    changed();
    if (team) await askSendAccount(res.customer_id, "Anggota Tester Team ditambahkan dengan akses tanpa batas.");
    return true;
  }

  // ── Pengingat ───────────────────────────────────────────
  pages.pengingat = async (tab = "perlu") => {
    if (tab === "kupon") return couponPage();
    const all = await db.get("reminder_status", "order=days_left.asc,name.asc");
    const need = all.filter((r) => r.due_kind !== null && !r.whatsapp_sent);
    const rows = tab === "semua" ? all : need;
    page().innerHTML = head("Pengingat", "Member yang masa aktifnya akan atau baru saja habis.") + `
      <div class="note mb">Email pengingat dikirim <b>otomatis setiap pagi pukul 08.00</b>: 30 hari, 7 hari, dan 1 hari sebelum habis, lalu saat habis.
        Kirim juga lewat WhatsApp supaya lebih pasti terbaca. Pesan sudah terisi otomatis.</div>
      <div class="tabs"><button class="tab${tab !== "semua" ? " active" : ""}" data-go="pengingat/perlu">Perlu WhatsApp<span class="n">${need.length}</span></button>
        <button class="tab${tab === "semua" ? " active" : ""}" data-go="pengingat/semua">Semua (±30 hari)<span class="n">${all.length}</span></button>
        <button class="tab" data-go="pengingat/kupon">Kupon</button></div>
      <div class="card table-wrap">${rows.length ? `<table class="list"><thead><tr><th>Nama</th><th>Produk</th><th>Berakhir</th><th>Email otomatis</th><th>WhatsApp</th></tr></thead><tbody>
        ${rows.map((r, i) => `<tr>
          <td class="click" data-member="${r.customer_id}"><div class="cell-main">${esc(r.name || "—")}</div><div class="cell-sub">${esc(r.email)}</div></td>
          <td>${esc(r.product_name)}</td>
          <td class="nowrap">${fmtDay(r.last_day)}<div><span class="badge ${r.days_left < 0 ? "danger" : r.days_left <= 7 ? "warn" : ""}">${daysText(r.days_left)}</span></div></td>
          <td>${r.due_kind === null ? `<span class="faint">Belum waktunya</span>` : r.email_sent ? `<span class="badge ok">Terkirim</span>` : `<span class="faint">Menunggu jam 08.00</span>`}</td>
          <td>${r.whatsapp_sent ? `<span class="badge ok">Sudah</span>` : r.due_kind === null ? `<span class="faint">—</span>`
            : r.whatsapp ? `<button class="btn wa sm" data-remind="${i}">Kirim WhatsApp</button>` : `<span class="faint">Nomor kosong</span>`}</td></tr>`).join("")}
        </tbody></table>` : empty(tab === "semua" ? "Tidak ada member yang mendekati masa habis" : "Semua pengingat WhatsApp sudah dikirim")}</div>`;
    $$("[data-remind]").forEach((b) => b.onclick = async () => {
      const r = rows[Number(b.dataset.remind)];
      if (!openWa(r.whatsapp, waReminderText(r))) return;
      const ok = await busy(b, () => db.rpc("log_whatsapp_reminder", { p_customer: r.customer_id, p_product: r.product_code, p_ends_at: r.ends_at, p_kind: r.due_kind }).then(() => true));
      if (ok) { b.outerHTML = `<span class="badge ok">Sudah</span>`; loadDash().catch(() => {}); }
    });
  };

  // ── Kupon (Pengingat → Kupon) ────────────────────────────
  const COUPON_STATE = { "belum-dikirim": ["Belum dikirim", ""], berlaku: ["Berlaku", "ok"], dipesan: ["Dipakai order menunggu", "info"],
    dipakai: ["Dipakai", "info"], berakhir: ["Berakhir", "warn"] };
  const couponBadge = (c) => { const [l, k] = COUPON_STATE[c.state] || [c.state, ""]; return `<span class="badge ${k}">${esc(l)}</span>`; };
  // Isian template Info kupon / Kupon sudah berakhir untuk satu kupon.
  function couponWaText(c, key) {
    const lang = langOf(regionOfCustomer(c.customer_id));
    const p = S.products.find((x) => x.code === c.product_code) || {};
    const cut = (cur, v) => Math.round(Number(v) * (100 - c.percent)) / 100;
    return tpl(key, {
      nama: c.name || "", kode_kupon: c.code, diskon: `${c.percent}%`,
      harga_kupon: lang === "en" ? money("USD", cut("USD", p.price_usd)) : money("IDR", Math.round(Number(p.price_idr) * (100 - c.percent) / 100)),
      kupon_sampai: c.valid_until ? (lang === "en" ? new Date(c.valid_until).toLocaleString("en-GB", { timeZone: TZ, day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }) + " WIB" : fmtDateTime(c.valid_until) + " WIB") : "",
      link_order: formUrl(p),
    }, lang, c.product_code);
  }
  async function couponPage() {
    const [camps, list] = await Promise.all([db.rpc("coupon_overview"), db.get("coupon_list", "order=valid_until.asc.nullslast,name.asc")]);
    const owner = S.me?.role === "owner";
    const card = (k) => {
      const rows = list.filter((c) => c.campaign_id === k.id && c.state !== "belum-dikirim");
      const n = k.counts || {};
      return `<div class="card pad mb coupon-camp">
        <div class="flex"><h2 style="margin:0">${esc(k.name)}</h2><span class="badge ${k.active ? "ok" : ""}">${k.active ? "Aktif" : "Selesai"}</span>
          <span class="spacer"></span>${owner ? `<button class="btn sm ghost" data-camp-edit="${k.id}">Ubah</button>` : ""}</div>
        <p class="muted" style="margin:6px 0 10px">Diskon <b>${k.percent}%</b> untuk ${esc(k.product_name)} · berlaku <b>${k.valid_days} hari</b> sejak email dikirim ·
          penerima: member aktif dengan sisa masa ≥ <b>${k.min_days_left} hari</b> saat dikirim (bukan Tester Team, tidak diblokir, tidak tanpa batas).</p>
        <div class="chips">${[["Terkirim", n.sent], ["Berlaku", n.valid], ["Dipakai order menunggu", n.held], ["Dipakai", n.used], ["Berakhir", n.expired]]
          .map(([l, v]) => `<span class="chip-stat">${l} <b>${Number(v) || 0}</b></span>`).join("")}</div>
        ${k.active && k.candidates.length ? `<div class="note mt flex"><span class="grow"><b>${k.candidates.length} member</b> memenuhi syarat dan belum dikirimi kupon.</span>
            <button class="btn primary sm" data-coupon-send="${k.id}" data-kind="coupon">Kirim kupon ke ${k.candidates.length} member</button></div>
          <details class="mt"><summary class="muted">Lihat calon penerima</summary><div class="table-wrap"><table class="list"><tbody>
            ${k.candidates.map((x) => `<tr class="click" data-member="${x.customer_id}"><td><div class="cell-main">${esc(x.name || "—")}</div><div class="cell-sub">${esc(x.email)}</div></td>
              <td class="nowrap">Sisa ${x.days_left} hari</td></tr>`).join("")}</tbody></table></div></details>` : ""}
        ${n.expired_due ? `<div class="note warn mt flex"><span class="grow"><b>${n.expired_due} kupon</b> sudah berakhir tanpa dipakai. Kirim email pemberitahuan "kupon sudah berakhir".</span>
            <button class="btn sm" data-coupon-send="${k.id}" data-kind="expired">Kirim email kupon berakhir (${n.expired_due})</button></div>` : ""}
        ${rows.length ? `<div class="table-wrap mt"><table class="list"><thead><tr><th>Member</th><th>Kode</th><th>Status</th><th>Berlaku sampai</th><th></th></tr></thead><tbody>
          ${rows.map((c) => `<tr><td class="click" data-member="${c.customer_id}"><div class="cell-main">${esc(c.name || "—")}</div><div class="cell-sub">${esc(c.email)}</div></td>
            <td class="mono nowrap">${esc(c.code)}</td>
            <td>${couponBadge(c)}${c.used_order_code ? `<div class="cell-sub mono">${esc(c.used_order_code)}</div>` : c.pending_order_code ? `<div class="cell-sub mono">${esc(c.pending_order_code)}</div>` : ""}
              ${c.state === "berakhir" ? `<div class="cell-sub">${c.expired_notice_at ? `Email berakhir ${ago(c.expired_notice_at)}` : "Email berakhir belum dikirim"}</div>` : ""}</td>
            <td class="nowrap">${c.valid_until ? fmtDateTime(c.valid_until) : "—"}</td>
            <td class="right">${c.whatsapp && (c.state === "berlaku" || c.state === "berakhir") ? `<button class="btn wa sm" data-coupon-wa="${c.id}">${c.state === "berlaku" ? "Info kupon" : "Kabari"}</button>` : ""}</td></tr>`).join("")}
          </tbody></table></div>` : `<p class="faint" style="margin-bottom:0">Belum ada kupon yang dikirim.</p>`}
      </div>`;
    };
    page().innerHTML = head("Pengingat", "Member yang masa aktifnya akan atau baru saja habis.", owner ? `<button class="btn" id="camp-new">Event kupon baru</button>` : "") + `
      <div class="tabs"><button class="tab" data-go="pengingat/perlu">Perlu WhatsApp</button><button class="tab" data-go="pengingat/semua">Semua (±30 hari)</button>
        <button class="tab active" data-go="pengingat/kupon">Kupon</button></div>
      <div class="note mb">Kupon dikirim <b>lewat email</b> dari Gmail (Apps Script), paling banyak ±100 email per hari. Setiap kupon pribadi: hanya untuk email penerimanya, sekali pakai,
        untuk Membership saja. Member mengisi kodenya di Form Membership; harga di kartu order otomatis terpotong. Kupon terpakai saat order disetujui.</div>
      ${camps.length ? camps.map(card).join("") : `<div class="card">${empty("Belum ada event kupon", owner ? "Buat event baru dengan tombol di atas." : "Pemilik bisa membuat event kupon.")}</div>`}`;
    $$("[data-coupon-send]").forEach((b) => b.onclick = () => sendCoupons(camps.find((k) => k.id === Number(b.dataset.couponSend)), b.dataset.kind, b));
    $$("[data-coupon-wa]").forEach((b) => b.onclick = (e) => {
      e.stopPropagation();
      const c = list.find((x) => x.id === Number(b.dataset.couponWa));
      openWa(c.whatsapp, couponWaText(c, c.state === "berlaku" ? "info_kupon" : "kupon_berakhir"));
    });
    $$("[data-camp-edit]").forEach((b) => b.onclick = () => campaignDialog(camps.find((k) => k.id === Number(b.dataset.campEdit))));
    if ($("#camp-new")) $("#camp-new").onclick = () => campaignDialog(null);
  }
  // Kirim email kupon / kupon berakhir per 40 sampai habis (atau kuota Gmail hari ini habis).
  async function sendCoupons(k, kind, btn) {
    const n = kind === "coupon" ? k.candidates.length : k.counts.expired_due;
    const ok = await confirmBox(kind === "coupon" ? `Kirim kupon ke ${n} member?` : `Kirim email kupon berakhir ke ${n} member?`,
      kind === "coupon" ? `Setiap member menerima kode pribadi diskon <b>${k.percent}%</b> lewat email. Kupon berlaku <b>${k.valid_days} hari</b> sejak emailnya terkirim.
        Pengiriman bisa memakan waktu sekitar 1 menit per 40 email; jangan tutup halaman ini.`
        : `Member yang kuponnya sudah berakhir tanpa dipakai menerima email pemberitahuan. Setiap member hanya dikirimi sekali.`,
      kind === "coupon" ? "Kirim kupon" : "Kirim email");
    if (!ok) return;
    let sent = 0, failed = [], res, quotaOut = false;
    btn.disabled = true;
    try {
      do {
        btn.innerHTML = `Mengirim… ${sent}/${n}`;
        res = await db.fn("admin-account", { action: "coupon_send", campaignId: k.id, kind });
        sent += res.sent || 0;
        failed = failed.concat(res.failed || []);
        quotaOut = !!res.quotaOut;
      } while (res.more);
    } catch (e) {
      toast(e.message || String(e), true);
    } finally {
      btn.disabled = false;
    }
    changed();
    await modal({ title: sent ? "Email terkirim" : "Belum ada email terkirim",
      body: `<p><b>${sent}</b> email terkirim.</p>` +
        (quotaOut ? `<div class="note warn">Kuota email Gmail hari ini habis. Sisanya kirim lagi besok dengan tombol yang sama.</div>` : "") +
        (failed.length ? `<div class="note danger mt">Gagal: ${failed.map((f) => `${esc(f.email)} (${esc(f.message)})`).join(", ")}</div>` : "") });
    rerender(true);
  }
  // Pemilik: event kupon baru atau ubah. Kode kupon baru dibuat saat dikirim.
  async function campaignDialog(k) {
    const v = (x) => (x == null ? "" : esc(x));
    const r = await modal({
      title: k ? `Ubah ${k.name}` : "Event kupon baru",
      body: `<label class="field"><span>Nama event</span><input type="text" name="name" maxlength="80" value="${v(k?.name)}" placeholder="Contoh: Diskon Lebaran 30% Maret 2027"></label>
        <div class="row2"><label class="field"><span>Diskon (%)</span><input type="text" inputmode="numeric" name="percent" value="${v(k?.percent ?? 50)}"></label>
        <label class="field"><span>Berlaku (hari sejak dikirim)</span><input type="text" inputmode="numeric" name="valid_days" value="${v(k?.valid_days ?? 15)}"></label></div>
        <label class="field"><span>Syarat sisa masa aktif (hari)</span><input type="text" inputmode="numeric" name="min_days_left" value="${v(k?.min_days_left ?? 0)}">
          <div class="help">Hanya member aktif dengan sisa masa paling sedikit sekian hari saat kupon dikirim. 0 = semua member aktif.</div></label>
        <label class="field"><span>Catatan <em class="faint">(opsional)</em></span><input type="text" name="note" maxlength="200" value="${v(k?.note)}"></label>
        ${k ? `<label class="choice"><input type="checkbox" name="active" value="1"${k.active ? " checked" : ""}><span>Aktif (kupon baru masih bisa dikirim)</span></label>` : ""}`,
      buttons: [{ label: "Batal", value: null }, { label: "Simpan", value: true, cls: "primary", submit: true,
        validate: (d) => (!d.name || d.name.trim().length < 3 ? "Isi nama event." : !(Number(d.percent) >= 1 && Number(d.percent) <= 100) ? "Diskon 1 sampai 100 persen."
          : !(Number(d.valid_days) >= 1) ? "Masa berlaku minimal 1 hari." : "") }],
    });
    if (!r) return;
    const d = r.data || r;
    const ok = await busy(null, () => db.rpc("coupon_campaign_save", { p: { id: k?.id ?? null, name: d.name, percent: Number(d.percent), valid_days: Number(d.valid_days),
      min_days_left: Number(d.min_days_left) || 0, note: d.note || null, active: k ? !!d.active : true } }));
    if (ok === undefined) return;
    toast("Event kupon disimpan.");
    rerender(true);
  }

  // Menu lama "Pemasukan" sekarang ada di Keuangan (keuangan.js).
  pages.pemasukan = async () => { location.replace("#keuangan"); };

  // ── Produk & Harga ──────────────────────────────────────
  pages.produk = async () => {
    const [prods, versions] = await Promise.all([db.get("products", "select=*&order=sort"),
      db.get("toolkit_version_list", "order=product_code,created_at.desc").catch(() => [])]);
    S.products = prods;
    const owner = S.me?.role === "owner";
    const versionCard = `<h2 class="line-head lt">Login aplikasi toolkit</h2>
      <div class="card pad mb"><p class="muted" style="margin-top:0">Aplikasi toolkit login dengan <b>akun yang sama</b> seperti launcher (email + password dari panel) dan hanya terbuka
        bila orangnya punya toolkit itu. Setiap versi aplikasi didaftarkan pemilik saat rilis. Matikan versi lama setelah pembeli sempat memperbarui.</p>
        ${versions.length ? `<div class="table-wrap"><table class="list"><thead><tr><th>Toolkit</th><th>Versi</th><th>Login 30 hari</th><th>Status</th><th></th></tr></thead><tbody>
          ${versions.map((v, i) => `<tr><td>${esc(v.product_name)}</td><td class="mono">${esc(v.version)}</td><td>${Number(v.logins_30d) || 0}</td>
            <td><span class="badge ${v.enabled ? "ok" : ""}">${v.enabled ? "Aktif" : "Dimatikan"}</span></td>
            <td class="right">${owner ? `<button class="btn sm ghost" data-ver="${i}">${v.enabled ? "Matikan" : "Nyalakan"}</button>` : ""}</td></tr>`).join("")}
          </tbody></table></div>` : `<p class="faint" style="margin:0">Belum ada versi aplikasi toolkit yang terdaftar. Lihat SISTEM D04 ADMIN.md bagian Login aplikasi toolkit.</p>`}
      </div>`;
    const today = todayWib().replace(/-/g, "");
    const formCell = (p) => {
      const u = formUrl(p), open = p.kind === "member" ? true : p.form_open;
      if (!u || (p.kind === "toolkit" && !p.form_url)) return `<span class="badge warn">Belum dibuat</span>`;
      return `<span class="badge ${open === false ? "" : "ok"}">${open === false ? "Ditutup" : "Terbuka"}</span>
        <div class="cell-sub"><a href="${esc(u)}" target="_blank" rel="noopener">Buka</a> · <a href="#" data-copy="${esc(u)}">Salin</a></div>`;
    };
    const table = (kind) => { const list = S.products.map((p, i) => [p, i]).filter(([p]) => p.kind === kind); return `
      <h2 class="line-head ${kind === "member" ? "lm" : "lt"}">${kind === "member" ? "Membership" : "Toolkit"}</h2>
      <div class="card table-wrap mb">${list.length ? `<table class="list"><thead><tr><th>Produk</th><th class="num">Harga</th>${kind === "member" ? `<th class="num">Perpanjangan</th>` : ""}<th>Lama akses</th>
        <th>Kode order</th><th>Link unduh</th><th>Form order</th><th>Status</th><th></th></tr></thead><tbody>
        ${list.map(([p, i]) => `<tr><td><div class="cell-main">${esc(p.name)}</div><div class="cell-sub mono">${esc(p.code)}</div></td>
          <td class="num nowrap">${money("IDR", p.price_idr)}<div class="cell-sub">${money("USD", p.price_usd)}</div></td>
          ${kind === "member" ? `<td class="num nowrap">${p.renew_idr == null ? `<span class="faint">Harga penuh</span>` : `${money("IDR", p.renew_idr)}<div class="cell-sub">${money("USD", p.renew_usd)}</div>`}</td>` : ""}
          <td>${p.duration_months ? `${p.duration_months} bulan` : "Selamanya"}</td>
          <td class="nowrap"><span class="badge mono">${esc(p.order_prefix || "D04")}</span><div class="cell-sub mono">${esc(p.order_prefix || "D04")}-${today}-001</div></td>
          <td>${downloadUrl(p) ? `<span class="badge ok">Ada</span>` : `<span class="badge warn">Belum diisi</span>`}</td>
          <td class="nowrap">${formCell(p)}</td>
          <td>${p.on_sale ? `<span class="badge ok">Dijual</span>` : `<span class="badge">Tidak dijual</span>`}</td>
          <td class="right"><button class="btn sm" data-product="${i}">Ubah</button></td></tr>`).join("")}
      </tbody></table>` : empty("Belum ada produk")}</div>`; };
    page().innerHTML = head("Produk & Harga", "Harga baru berlaku untuk order berikutnya. Order lama tidak berubah.",
      `<button class="btn" id="sync-forms">Perbarui form</button><button class="btn primary" id="new-toolkit">Tambah toolkit</button>`) + `
      <div class="note mb"><b>Form order dibuat otomatis.</b> Setiap kali produk disimpan, sistem membuat atau memperbarui Google Form produk itu
        (judul, harga, deskripsi). Toolkit <b>Dijual</b> = form menerima order; tidak dijual = form ditutup. Link form langsung muncul di Beranda dan di pesan Kirim link order.
        Setiap produk punya <b>kode order</b> sendiri; kode order lama tidak berubah.</div>
      ${table("member")}${table("toolkit")}${versionCard}`;
    $$("[data-product]").forEach((b) => b.onclick = () => productDialog(S.products[Number(b.dataset.product)]));
    $$("[data-ver]").forEach((b) => b.onclick = async () => {
      const v = versions[Number(b.dataset.ver)];
      if (v.enabled && !await confirmBox(`Matikan ${v.product_name} ${v.version}?`, "Pemakai versi ini tidak bisa login sampai memperbarui aplikasinya.", "Matikan", true)) return;
      if (await busy(b, () => db.rpc("toolkit_version_set", { p_product: v.product_code, p_version: v.version, p_enabled: !v.enabled }).then(() => true))) rerender(true);
    });
    $("#new-toolkit").onclick = () => productDialog(null);
    $("#sync-forms").onclick = (e) => syncFormsNow(e.currentTarget);
  };

  // Meminta Apps Script membuat/memperbarui semua Google Form sekarang juga (10–60 detik).
  let syncingForms = false;
  async function syncFormsNow(btn) {
    if (syncingForms) return toast("Google Form sedang diperbarui. Tunggu sebentar.");
    syncingForms = true;
    toast("Memperbarui Google Form… biasanya 10–60 detik.");
    try {
      const res = await busy(btn, () => db.fn("admin-account", { action: "sync_forms" }));
      if (!res) return false;
      const [products, settings] = await Promise.all([db.get("products", "select=*&order=sort"), db.get("settings", "select=key,value")]);
      S.products = products;
      S.settings = Object.fromEntries(settings.map((r) => [r.key, r.value]));
      const made = (res.forms || []).filter((f) => f.created);
      toast(made.length ? `Google Form diperbarui. ${made.length} form baru dibuat.` : "Google Form sudah diperbarui.");
      // Form baru adalah salinan Form Membership; Google meminta folder upload bukti bayarnya dipulihkan sekali.
      if (made.length) modal({
        title: "Satu langkah lagi untuk form baru",
        body: `<p style="margin-top:0">Form baru belum bisa menerima bukti bayar sampai folder upload-nya dipulihkan. Lakukan sekali untuk setiap form, dengan akun Google pemilik:</p>
          <ol><li>Buka link di bawah.</li><li>Klik <b>Dipublikasikan</b> di kanan atas.</li><li>Di kotak <b>Folder Upload File tidak ada</b>, klik <b>Pulihkan</b>.</li></ol>
          ${made.map((f) => `<p><b>${esc(f.name || f.code)}</b><br>${f.edit ? `<a href="${esc(f.edit)}" target="_blank" rel="noopener">Buka form untuk diedit</a>` : "Buka dari Google Drive pemilik."}</p>`).join("")}`,
      });
      if (["produk", "beranda", "laporan", "pengaturan"].includes(current.name)) rerender(true);
      return true;
    } finally { syncingForms = false; }
  }

  async function productDialog(p) {
    const isNew = !p;
    p = p || { kind: "toolkit", price_idr: 0, price_usd: 0, on_sale: false, sort: (S.products.length + 1) * 10 };
    const v = (x) => (x == null ? "" : esc(x));
    const r = await modal({
      title: isNew ? "Tambah toolkit" : `Ubah ${p.name}`,
      body: `<label class="field"><span>Nama produk</span><input type="text" name="name" value="${v(p.name)}"></label>
        <div class="row2"><label class="field"><span>Harga Nasional</span><div class="money-input"><span>Rp</span><input type="text" inputmode="numeric" name="price_idr" value="${v(p.price_idr)}"></div></label>
        <label class="field"><span>Harga Internasional</span><div class="money-input"><span>USD</span><input type="text" inputmode="decimal" name="price_usd" value="${v(p.price_usd)}"></div></label></div>
        ${p.kind === "member" ? `<div class="row2"><label class="field"><span>Perpanjangan Nasional</span><div class="money-input"><span>Rp</span><input type="text" inputmode="numeric" name="renew_idr" value="${v(p.renew_idr)}"></div></label>
        <label class="field"><span>Perpanjangan Internasional</span><div class="money-input"><span>USD</span><input type="text" inputmode="decimal" name="renew_usd" value="${v(p.renew_usd)}"></div></label></div>
        <div class="help" style="margin:-6px 0 12px">Biarkan kosong: perpanjangan memakai harga penuh. Diskon untuk member lama sekarang lewat <b>kupon pribadi</b> (Pengingat → Kupon).</div>` : ""}
        <label class="field"><span>Lama akses (bulan)</span><input type="text" inputmode="numeric" name="duration_months" value="${v(p.duration_months)}" placeholder="Kosong = selamanya"></label>
        <label class="field"><span>Deskripsi singkat <em class="faint">(opsional)</em></span><textarea name="blurb" rows="3" maxlength="600" placeholder="Contoh: Ubah wajah pemain PES dengan sekali klik.">${v(p.blurb)}</textarea>
          <div class="help">Tampil di Google Form produk ini dan di pesan Kirim link order.</div></label>
        <div class="row2"><label class="field"><span>Awalan kode order</span><input type="text" name="order_prefix" value="${v(p.order_prefix || (isNew ? "" : "D04"))}" maxlength="8" autocapitalize="characters" placeholder="Contoh: FACE">
          <div class="help">Huruf besar dan angka, paling banyak 8. Contoh kode: <span class="mono">${esc(p.order_prefix || "FACE")}-${todayWib().replace(/-/g, "")}-001</span>. Kode order lama tidak berubah.</div></label>
        <label class="field"><span>Link unduh</span><input type="url" name="download_url" value="${v(p.download_url || (p.kind === "member" ? setting("download_url") : ""))}" placeholder="https://…">
          <div class="help">Dicantumkan di pesan dan email data login${p.kind === "toolkit" ? " untuk klien toolkit ini" : ""}.</div></label></div>
        ${formUrl(p) && !isNew ? `<div class="field"><span>Form order</span><div class="flex"><input type="text" readonly value="${esc(formUrl(p))}" style="flex:1"><button class="btn" type="button" data-copy="${esc(formUrl(p))}">Salin</button></div>
          <div class="help">Dibuat dan diperbarui otomatis setiap produk disimpan.</div></div>` : ""}
        <label class="choice"><input type="checkbox" name="on_sale" value="1"${p.on_sale ? " checked" : ""}><span><b>Dijual</b><br><span class="muted">${p.kind === "member" ? "Tampil di Link order." : "Form order menerima order. Bila tidak dijual, form ditutup dengan pesan \"sedang tidak dijual\"."}</span></span></label>`,
      buttons: [{ label: "Batal", value: null }, {
        label: "Simpan", value: true, cls: "primary", submit: true,
        validate: (x) => !String(x.name || "").trim() ? "Isi nama produk." : parseMoney("IDR", x.price_idr) === null ? "Isi harga Rupiah." : parseMoney("USD", x.price_usd) === null ? "Isi harga USD."
          : String(x.order_prefix || "").trim() && !/^[A-Za-z0-9]{1,8}$/.test(String(x.order_prefix).trim()) ? "Awalan kode order hanya huruf dan angka, paling banyak 8."
          : String(x.download_url || "").trim() && !/^https?:\/\//i.test(String(x.download_url).trim()) ? "Link harus diawali https://" : "",
      }],
    });
    if (!r) return;
    const x = r.data;
    const code = isNew ? x.name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) : p.code;
    if (isNew && (code.length < 2 || S.products.some((q) => q.code === code))) return toast("Nama itu sudah dipakai produk lain.", true);
    const months = String(x.duration_months || "").replace(/\D/g, "");
    const ok = await busy(null, () => db.rpc("save_product", { p: {
      code, name: x.name.trim(), kind: p.kind,
      price_idr: parseMoney("IDR", x.price_idr), price_usd: parseMoney("USD", x.price_usd),
      renew_idr: parseMoney("IDR", x.renew_idr), renew_usd: parseMoney("USD", x.renew_usd),
      duration_months: months ? Number(months) : null, on_sale: !!x.on_sale, sort: p.sort,
      order_prefix: String(x.order_prefix || "").trim().toUpperCase(), download_url: String(x.download_url || "").trim(), blurb: String(x.blurb || "").trim(),
    } }).then(() => true));
    if (ok) {
      toast("Produk disimpan.");
      db.get("settings", "select=key,value").then((rows) => { S.settings = Object.fromEntries(rows.map((r) => [r.key, r.value])); }).catch(() => {});
      await rerender(true);
      syncFormsNow($("#sync-forms"));
    }
  }

  // ── Laporan bug ─────────────────────────────────────────
  const REPORT_STATUS = { baru: ["Baru", "warn"], bug: ["Bug", "danger"], fixed: ["Fixed", "ok"], dihapus: ["Dihapus", ""] };
  const REPORT_TABS = [["baru", "Baru"], ["bug", "Bug"], ["fixed", "Fixed"], ["dihapus", "Dihapus"], ["semua", "Semua"]];
  const INFO_LABELS = [["produk", "Produk (di file)"], ["versi_launcher", "Versi launcher"], ["versi_patch", "Versi patch"], ["versi_game", "Versi game"],
    ["perangkat", "Perangkat"], ["tanggal", "Tanggal kejadian"], ["langkah", "Langkah kejadian"], ["terjadi", "Yang terjadi"], ["seharusnya", "Yang seharusnya"], ["catatan", "Catatan lain"]];
  const REPORT_KEEP_DAYS = 30;
  let reportQuery = "";
  const fileSize = (n) => (n >= 1048576 ? `${(n / 1048576).toLocaleString("id-ID", { maximumFractionDigits: 1 })} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${Number(n) || 0} B`);
  const adminName = (id) => S.admins[id]?.name || "Admin";

  pages.laporan = async (tab = "baru") => {
    const rows = await db.get("bug_reports", "select=*&order=submitted_at.desc&limit=300");
    const inTab = (r) => (tab === "semua" ? r.status !== "dihapus" : r.status === tab);
    const count = (k) => rows.filter((r) => (k === "semua" ? r.status !== "dihapus" : r.status === k)).length;
    const urls = await db.sign(rows.filter(inTab).flatMap((r) => r.image_paths || [])).catch(() => ({}));
    const kit = setting("report_kit_url"), form = setting("report_form_url");
    page().innerHTML = head("Laporan Bug", "Laporan dari Form Lapor Bug. Periksa isinya, konfirmasi bila memang bug, lalu tandai Fixed setelah diperbaiki.",
      `${form && kit ? `<button class="btn wa" id="send-report-how">Kirim cara lapor</button>` : ""}${form ? `<button class="btn" data-copy="${esc(form)}">Salin link form</button>` : ""}`)
      + (form ? "" : `<div class="note warn mb">Form Lapor Bug belum dibuat. Buka <b>Produk &amp; Harga</b>, lalu klik <b>Perbarui form</b>.</div>`)
      + `<div class="toolbar"><div class="search">${ic("search")}<input type="text" id="report-search" inputmode="search" enterkeyhint="search" placeholder="Cari kode, judul, nama, atau isi laporan" value="${esc(reportQuery)}"></div></div>
      <div class="tabs">${REPORT_TABS.map(([k, l]) => `<button class="tab${k === tab ? " active" : ""}" data-go="laporan/${k}">${l}<span class="n">${count(k)}</span></button>`).join("")}</div>
      ${tab === "dihapus" ? `<div class="note mb">Laporan yang dihapus bisa dipulihkan selama ${REPORT_KEEP_DAYS} hari. Sesudah itu laporan dan screenshot-nya terhapus permanen; file ZIP-nya di Sampah Google Drive juga terhapus otomatis.</div>` : ""}
      <div id="report-list"></div>`;
    const draw = () => {
      const q = reportQuery.trim().toLowerCase();
      const list = rows.filter(inTab).filter((r) => !q || [r.code, r.title, r.name, r.email, r.product_label, r.info_text].join(" ").toLowerCase().includes(q));
      $("#report-list").innerHTML = list.length ? `<div class="orders">${list.map((r) => reportCard(r, urls)).join("")}</div>`
        : `<div class="card">${empty(q ? "Tidak ada yang cocok" : tab === "baru" ? "Tidak ada laporan baru" : "Belum ada laporan di sini", q ? "Coba kata kunci lain." : tab === "baru" ? "Laporan dari Form Lapor Bug muncul di sini." : "")}</div>`;
    };
    draw();
    $("#report-search").addEventListener("input", debounce((e) => { reportQuery = e.target.value; draw(); }, 150));
    const how = $("#send-report-how");
    if (how) how.onclick = () => sendReportHow();
  };

  function reportCard(r, urls) {
    const [sl, sc] = REPORT_STATUS[r.status] || [r.status, ""];
    const prod = r.product_code ? S.products.find((p) => p.code === r.product_code) : null;
    const info = r.info || {};
    const fields = INFO_LABELS.filter(([k]) => info[k]).map(([k, l]) => `<dt>${l}</dt><dd class="pre">${esc(info[k])}</dd>`).join("");
    const shots = (r.image_paths || []).map((p) => `<button type="button" class="proof" data-report-image="${esc(p)}" title="Lihat screenshot"${urls[p] ? ` style="background-image:url('${esc(urls[p])}')"` : ""}>${urls[p] ? "" : "Gambar"}</button>`).join("");
    const files = (r.files || []).filter((f) => !f.image);
    const notified = r.notified || {};
    const purgeDay = r.removed_at ? addDays(dayKey(r.removed_at), REPORT_KEEP_DAYS) : null;
    const timeline = [
      r.confirmed_at && `Dikonfirmasi bug oleh ${esc(adminName(r.confirmed_by))}, ${fmtDateTime(r.confirmed_at)}`,
      r.fixed_at && `Fixed oleh ${esc(adminName(r.fixed_by))}, ${fmtDateTime(r.fixed_at)}`,
      notified.bug && `Pelapor dikabari (bug) ${fmtDateTime(notified.bug)}`,
      notified.fixed && `Pelapor dikabari (fixed) ${fmtDateTime(notified.fixed)}`,
      r.removed_at && `Dihapus oleh ${esc(adminName(r.removed_by))}, ${fmtDateTime(r.removed_at)}`,
    ].filter(Boolean);
    const act = (k, l, cls = "") => `<button class="btn ${cls}" data-report-act="${k}" data-id="${r.id}">${l}</button>`;
    const wa = !!r.whatsapp;
    const actions = r.status === "baru" ? act("bug", "Ini bug", "primary") + act("fixed", "Fixed") + act("hapus", "Remove", "danger")
      : r.status === "bug" ? act("fixed", "Fixed", "primary") + (wa ? act("kabari-bug", notified.bug ? "Kabari lagi" : "Kabari pelapor", "wa") : "") + act("baru", "Bukan bug", "ghost") + act("hapus", "Remove", "danger")
      : r.status === "fixed" ? (wa ? act("kabari-fixed", notified.fixed ? "Kabari lagi" : "Kabari sudah diperbaiki", "wa") : "") + act("bug", "Buka lagi") + act("hapus", "Remove", "danger")
      : act("pulihkan", "Pulihkan", "primary");
    return `<div class="card order report" data-report="${r.id}">
      <div class="body">
        <div class="top"><span class="badge mono">${esc(r.code)}</span><span class="badge ${sc}">${sl}</span>${prod ? lineBadge(prod.kind) : ""}<span class="faint">${ago(r.submitted_at)}</span></div>
        <div class="who">${esc(r.title)}</div>
        <dl>
          <dt>Pelapor</dt><dd>${r.customer_id ? `<a href="#" data-member="${r.customer_id}">${esc(r.name || r.email)}</a>` : esc(r.name || r.email)}
            ${r.customer_id ? "" : ` <span class="badge">Bukan pelanggan</span>`}<div class="cell-sub">${esc(r.email)}</div></dd>
          <dt>WhatsApp</dt><dd>${wa ? `${esc(r.whatsapp)} <button class="btn ghost sm" data-wa="${esc(r.whatsapp)}">Chat</button>` : "—"}</dd>
          <dt>Produk</dt><dd>${esc(prod?.name || r.product_label || "—")}</dd>
          ${fields}
          ${r.fix_note && r.status === "fixed" ? `<dt>Catatan perbaikan</dt><dd>${esc(r.fix_note)}</dd>` : ""}
        </dl>
        ${shots ? `<div class="proofs">${shots}</div>` : ""}
        ${files.length ? `<div class="report-files"><span class="muted">Lampiran:</span> ${files.map((f) => `<span class="badge" title="${esc(f.name)}">${esc(String(f.name).split("/").pop())} · ${fileSize(f.size)}</span>`).join(" ")}</div>` : ""}
        ${r.note ? `<div class="note warn mt">${esc(r.note)}</div>` : ""}
        ${r.info_text ? `<details class="mt"><summary>Isi INFO BUG.txt</summary><pre class="info-text">${esc(r.info_text)}</pre></details>` : ""}
      </div>
      <div class="decide">
        ${r.drive_url ? `<a class="btn" href="${esc(r.drive_url)}" target="_blank" rel="noopener">${ic("download")}Buka ZIP di Drive</a>
          <div class="help">${esc(r.zip_name || "")}${r.zip_size ? ` · ${fileSize(r.zip_size)}` : ""}. Terbuka untuk akun Google pemilik dan yang diberi akses folder.</div>` : ""}
        ${actions}
        ${r.status === "dihapus" && purgeDay ? `<div class="help">Terhapus permanen ${fmtDay(purgeDay, true)}.</div>` : ""}
        ${timeline.length ? `<div class="help">${timeline.join("<br>")}</div>` : ""}
      </div>
    </div>`;
  }

  const reportLang = (r) => langOf(regionOfCustomer(r.customer_id));
  const reportWaText = (r, kind) => tpl(kind === "bug" ? "laporan_diterima" : "laporan_fixed",
    { nama: r.name || "", kode_laporan: r.code, judul_laporan: r.title, catatan: r.fix_note || "" }, reportLang(r), r.product_code);
  // ZIP di Google Drive ikut dibuang/dikembalikan. Bila gagal, Apps Script menyamakannya besok pagi.
  const reportDrive = (id) => db.fn("admin-account", { action: "report_drive", reportId: id })
    .catch((e) => toast(e.message || String(e), true));

  async function kabariReport(r, kind, btn) {
    if (!openWa(r.whatsapp, reportWaText(r, kind))) return false;
    await busy(btn, () => db.rpc("report_mark_notified", { p_id: r.id, p_kind: kind }));
    return true;
  }

  async function reportAct(id, act, btn) {
    const r = (await db.get("bug_reports", `id=eq.${id}`))[0];
    if (!r) return toast("Laporan tidak ditemukan.", true);
    const setStatus = (status, note) => busy(btn, () => db.rpc("report_set_status", { p_id: id, p_status: status, p_note: note ?? null }));
    if (act === "bug") {
      const res = await setStatus("bug");
      if (!res) return;
      toast(`${r.code} dikonfirmasi sebagai bug.`);
      if (res.whatsapp && !(res.notified || {}).bug) {
        const k = await modal({ title: "Kabari pelapor?", body: `<p>Beri tahu <b>${esc(res.name || res.email)}</b> bahwa laporannya memang bug dan sedang diperbaiki.</p>`,
          buttons: [{ label: "Nanti saja", value: null }, { label: "Kabari lewat WhatsApp", value: true, cls: "wa", submit: true }] });
        if (k) await kabariReport(res, "bug");
      }
    } else if (act === "fixed") {
      const f = await modal({ title: `Tandai ${r.code} sudah diperbaiki?`,
        body: `<p class="muted" style="margin-top:0">${esc(r.title)}</p>
          <label class="field"><span>Catatan perbaikan <em class="faint">(opsional)</em></span><input type="text" name="note" maxlength="300" placeholder="Contoh: Diperbaiki di Dzerofour Launcher 1.0.2">
            <div class="help">Ikut dikirim di pesan WhatsApp ke pelapor.</div></label>`,
        buttons: [{ label: "Batal", value: null }, { label: "Fixed", value: true, cls: "primary", submit: true }] });
      if (!f) return;
      const res = await setStatus("fixed", f.data.note);
      if (!res) return;
      toast(`${r.code} ditandai Fixed.`);
      if (res.whatsapp) {
        const k = await modal({ title: "Kabari pelapor?", body: `<p>Beri tahu <b>${esc(res.name || res.email)}</b> bahwa bug yang dilaporkannya sudah diperbaiki.</p>`,
          buttons: [{ label: "Nanti saja", value: null }, { label: "Kabari lewat WhatsApp", value: true, cls: "wa", submit: true }] });
        if (k) await kabariReport(res, "fixed");
      }
    } else if (act === "hapus") {
      if (!(await confirmBox(`Hapus ${r.code}?`, `Laporan pindah ke <b>Dihapus</b> dan bisa dipulihkan selama ${REPORT_KEEP_DAYS} hari. File ZIP-nya di Google Drive ikut dibuang ke Sampah.`, "Remove", true))) return;
      if (!(await setStatus("dihapus"))) return;
      toast(`${r.code} dihapus.`);
      reportDrive(id);
    } else if (act === "pulihkan") {
      if (!(await setStatus("pulihkan"))) return;
      toast(`${r.code} dipulihkan.`);
      reportDrive(id);
    } else if (act === "baru") {
      if (!(await setStatus("baru"))) return;
      toast(`${r.code} kembali ke Baru.`);
    } else if (act === "kabari-bug" || act === "kabari-fixed") {
      await kabariReport(r, act.slice(7), btn);
    }
    changed();
    if (current.name === "laporan") rerender(true);
  }

  async function sendReportHow() {
    const r = await modal({
      title: "Kirim cara lapor bug", wide: true,
      body: `<div class="row2"><label class="field"><span>Bahasa</span><select name="lang"><option value="id">Indonesia</option><option value="en">English</option></select></label>
        <label class="field"><span>Nomor WhatsApp <em class="faint">(untuk Buka WhatsApp)</em></span><input type="tel" name="wa" inputmode="tel" placeholder="0812… atau +kode negara"></label></div>
        <label class="field"><span>Pesan</span><textarea name="text" rows="9"></textarea></label>`,
      buttons: [{ label: "Tutup", value: null }, { label: "Salin pesan", value: "copy" },
        { label: "Buka WhatsApp", value: "wa", cls: "wa", submit: true, validate: (d) => (waNumber(d.wa) ? "" : "Isi nomor WhatsApp, atau pakai Salin pesan.") }],
      onOpen: (form) => {
        const el = form.elements;
        const draw = () => { el.text.value = tpl("link_lapor", { link_paket: setting("report_kit_url") || "", link_form_laporan: setting("report_form_url") || "" }, el.lang.value); };
        el.lang.onchange = draw; draw();
        bindWaHint(el.wa);
      },
    });
    if (!r) return;
    if (r.value === "copy") copy(r.data.text); else openWa(r.data.wa, r.data.text);
  }

  // ── Template WhatsApp ───────────────────────────────────
  const tplBuiltin = (key, lang, product) => {
    const t = TPL[key], kind = product ? S.products.find((p) => p.code === product)?.kind : null;
    return (kind && t[kind]?.[lang]) || t[lang] || (t.member || {})[lang] || "";
  };
  const tplSplit = (key) => !!(TPL[key].member || TPL[key].toolkit);
  const tplProducts = (key) => (tplSplit(key) || TPL[key].perProduct ? S.products : []);
  const tplOwn = (key, lang, product) => (S.templates || []).find((x) => x.key === key && x.lang === lang && x.product_code === (product || ""));
  function tplSample(product, lang) {
    const p = S.products.find((x) => x.code === product) || S.products.find((x) => x.kind === "toolkit") || S.products[0] || {};
    const en = lang === "en";
    return {
      nama: "Budi", produk: p.name || "Dzerofour Patch Exclusive Member", deskripsi: p.blurb || "", harga: p.code ? priceText(p, lang) : "",
      masa_berlaku: p.code ? accessText(p, lang) : "", link_order: formUrl(p) || "https://forms.gle/…", link_info: setting("info_url") || "",
      link_unduh: downloadUrl(p) || "https://…", email: "budi@gmail.com", password: "Ab3dEf6hJk9m", berlaku_sampai: dayText("2027-12-08", lang),
      daftar_toolkit: "Toolkit: PES Face Toolkit", daftar_unduh: `${en ? "Download" : "Unduh"} PES Face Toolkit: https://…\n`, kode_order: `${p.order_prefix || "D04"}-20261209-001`,
      sisa_hari: 7, batas_perpanjang: dayText("2028-01-07", lang), peringkat: 1, periode: en ? "in December 2026" : "bulan Desember 2026", hari_aktif: 25,
      link_paket: setting("report_kit_url") || "https://drive.google.com/…", link_form_laporan: setting("report_form_url") || "https://forms.gle/…",
      kode_laporan: "BUG-20261209-001", judul_laporan: en ? "Launcher closes when pressing Play" : "Launcher keluar saat menekan Play", catatan: en ? "Fixed in version 1.0.2" : "Diperbaiki di versi 1.0.2",
    };
  }

  pages.template = async () => {
    S.templates = await db.get("wa_templates", "select=key,lang,product_code,body,updated_at").catch(() => []);
    const owner = S.me?.role === "owner";
    page().innerHTML = head("Template WhatsApp", "Pesan yang terisi otomatis saat admin menekan tombol WhatsApp. Template berlaku untuk semua produk, jadi toolkit baru langsung ikut.",
      `<button class="btn" data-go="pengaturan">${ic("back")}Pengaturan</button>`)
      + (owner ? "" : `<div class="note mb">Hanya pemilik yang bisa mengubah template. Admin bisa melihat isinya.</div>`)
      + `<div class="card table-wrap"><table class="list"><thead><tr><th>Template</th><th>Dipakai di</th><th>Isi</th><th></th></tr></thead><tbody>
        ${Object.entries(TPL).map(([k, t]) => { const own = (S.templates || []).filter((x) => x.key === k);
          return `<tr><td><div class="cell-main">${esc(t.label)}</div></td><td class="cell-sub">${esc(t.use)}</td>
            <td>${own.length ? `<span class="badge info">Diubah (${own.length})</span>` : `<span class="badge">Bawaan</span>`}</td>
            <td class="right"><button class="btn sm" data-tpl="${k}">${owner ? "Ubah" : "Lihat"}</button></td></tr>`; }).join("")}
        </tbody></table></div>
        <p class="help">Isian seperti <span class="mono">{nama}</span> diganti otomatis. Baris yang isiannya kosong (misalnya link unduh yang belum diisi) dibuang.
          Tanda <span class="mono">*teks*</span> menjadi tebal di WhatsApp. Setiap template punya versi Indonesia dan English; bahasanya dipilih dari wilayah orangnya
          (Internasional = English).</p>`;
    $$("[data-tpl]").forEach((b) => b.onclick = () => templateDialog(b.dataset.tpl, owner));
  };

  async function templateDialog(key, owner) {
    const t = TPL[key], prods = tplProducts(key), split = tplSplit(key);
    const drafts = {};
    const first = split ? (prods.find((p) => p.kind === "member") || prods[0])?.code || "" : "";
    const r = await modal({
      title: t.label, wide: true,
      body: `<p class="muted" style="margin-top:0">${esc(t.use)}</p>
        <div class="row2"><label class="field"><span>Bahasa</span><select name="lang"><option value="id">Indonesia</option><option value="en">English</option></select></label>
        ${prods.length ? `<label class="field"><span>Berlaku untuk</span><select name="product">${split ? "" : `<option value="">Semua produk</option>`}
          ${prods.map((p) => `<option value="${esc(p.code)}"${p.code === first ? " selected" : ""}>${split ? "" : "Khusus "}${esc(p.name)}</option>`).join("")}</select>
          <div class="help">${split ? "Membership dan toolkit punya isi bawaan sendiri." : "Versi khusus menggantikan versi umum untuk satu produk."}</div></label>` : `<input type="hidden" name="product" value="">`}</div>
        <label class="field"><span>Isi pesan <em class="faint" data-tpl-state></em></span><textarea name="body" rows="12"${owner ? "" : " readonly"}></textarea></label>
        <div class="tpl-vars">${t.vars.map((v) => `<button type="button" class="chip" data-var="${v}" title="${esc(TPL_VARS[v] || "")}"${owner ? "" : " disabled"}>{${v}}</button>`).join("")}</div>
        <div class="field"><span class="muted" style="font-size:13px">Contoh hasil</span><pre class="tpl-preview"></pre></div>`,
      buttons: owner ? [{ label: "Tutup", value: null }, { label: "Kembalikan bawaan", value: "reset" }, { label: "Simpan", value: "save", cls: "primary", submit: true }]
        : [{ label: "Tutup", value: null }],
      onOpen: (form) => {
        const el = form.elements, state = form.querySelector("[data-tpl-state]"), prev = form.querySelector(".tpl-preview");
        const combo = () => `${el.lang.value}|${el.product.value}`;
        const show = () => {
          const lang = el.lang.value, product = el.product.value, own = tplOwn(key, lang, product);
          el.body.value = drafts[combo()] ?? (own ? own.body : tplText(key, lang, product || null));
          state.textContent = drafts[combo()] !== undefined ? "(belum disimpan)" : own ? "(diubah pemilik)" : "(bawaan)";
          preview();
        };
        const preview = () => { prev.textContent = fillTpl(el.body.value, tplSample(el.product.value, el.lang.value)); };
        el.lang.onchange = show;
        if (el.product.tagName === "SELECT") el.product.onchange = show;
        el.body.addEventListener("input", () => { drafts[combo()] = el.body.value; state.textContent = "(belum disimpan)"; preview(); });
        form.querySelectorAll("[data-var]").forEach((b) => b.onclick = () => {
          const ta = el.body, ins = `{${b.dataset.var}}`, a = ta.selectionStart ?? ta.value.length, z = ta.selectionEnd ?? a;
          ta.value = ta.value.slice(0, a) + ins + ta.value.slice(z); ta.focus(); ta.setSelectionRange(a + ins.length, a + ins.length);
          ta.dispatchEvent(new Event("input"));
        });
        form._combo = combo;
        show();
      },
    });
    if (!r || !owner) return;
    const save = r.value === "reset" ? { [`${r.data.lang}|${r.data.product}`]: "" } : { ...drafts, [`${r.data.lang}|${r.data.product}`]: r.data.body };
    const work = Object.entries(save).map(([c, body]) => {
      const [lang, product] = c.split("|");
      // Sama persis dengan bawaan = tidak perlu disimpan sebagai ubahan.
      const same = String(body).trim() === tplBuiltin(key, lang, product || null).trim() && !product;
      return { lang, product, body: same ? "" : body };
    }).filter((w) => w.body !== "" || tplOwn(key, w.lang, w.product));
    if (!work.length) return toast("Tidak ada yang berubah.");
    const ok = await busy(null, async () => {
      for (const w of work) await db.rpc("save_wa_template", { p_key: key, p_lang: w.lang, p_product: w.product, p_body: w.body });
      return true;
    });
    if (ok) { toast(r.value === "reset" ? "Template kembali ke isi bawaan." : "Template disimpan."); rerender(true); }
  }

  // ── Tim ─────────────────────────────────────────────────
  pages.tim = async () => {
    const [all, certs] = await Promise.all([loadMembers(true), db.get("certificate_list", "template_code=eq.TT&revoked_at=is.null&order=id.desc").catch(() => [])]);
    const team = all.filter((m) => m.is_team);
    const certOf = (id) => certs.find((c) => c.customer_id === id);
    page().innerHTML = head("Tester Team", "Anggota Tester Team Dzerofour. Akses Exclusive Member tanpa batas dan tidak dihitung sebagai pemasukan.",
      `<button class="btn primary" id="add-team">Tambah anggota</button>`) + `
      <div class="card table-wrap">${team.length ? `<table class="list"><thead><tr><th>Nama</th><th>Status</th><th>Akun login</th><th>Login terakhir</th><th>Sertifikat</th></tr></thead><tbody>
        ${team.map((m) => { const c = certOf(m.id); return `<tr class="click" data-member="${m.id}"><td><div class="cell-main">${esc(m.name || "—")}</div><div class="cell-sub">${esc(m.email)}</div></td>
          <td>${m.has_access ? statusBadge(m) : `<span class="badge">Tidak aktif</span>`}</td><td>${accountBadge(m)}</td>
          <td class="cell-sub">${m.last_login_at ? ago(m.last_login_at) : "Belum pernah"}</td>
          <td>${c ? `<div class="mono cell-sub">${esc(c.code)}</div>${certSentBadge(c)} <button class="btn sm" data-cert-view="${c.id}">Lihat</button>`
            : `<button class="btn sm" data-cert-new="${m.id}">Buat sertifikat</button>`}</td></tr>`; }).join("")}</tbody></table>`
        : empty("Belum ada anggota Tester Team")}</div>
      <p class="faint">Untuk mengeluarkan anggota: buka namanya, lalu klik <b>Cabut</b> pada periode aksesnya. Sertifikatnya tetap asli; cabut sertifikat hanya bila salah atau melanggar.
        Untuk menguji toolkit: buka namanya, lalu <b>Beri akses toolkit</b>. Semua sertifikat ada di menu <a href="#sertifikat">Sertifikat</a>.</p>`;
    $("#add-team").onclick = async () => { if (await grantDialog("", "", true)) rerender(); };
    $$("[data-cert-view]").forEach((b) => b.onclick = (e) => { e.stopPropagation(); certViewer(certs.find((c) => String(c.id) === b.dataset.certView)); });
    $$("[data-cert-new]").forEach((b) => b.onclick = (e) => {
      e.stopPropagation();
      const m = team.find((x) => x.id === b.dataset.certNew);
      certIssue({ tpl: "TT", customerId: m.id, vars: { tanggal_gabung: m.member_since ? new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(m.member_since)) : "" } });
    });
  };

  // ── Sertifikat ──────────────────────────────────────────
  // Template berisi teks dengan isian {nama}, {tanggal}, dan isian lain yang diketik saat menerbitkan. Teks yang sudah diisi
  // disimpan di sertifikatnya, jadi mengubah template tidak mengubah sertifikat yang sudah terbit.
  const CERT_PAGE = "https://priskojrmod.github.io/d04-admin/sertifikat/";
  const certLink = (code) => `${CERT_PAGE}?k=${encodeURIComponent(code)}`;
  const CERT_THEME = { gold: "Emas", tim: "Navy & peach (Tester Team)" };
  const CERT_LANG = { id: "Indonesia", en: "English" };
  // Isian yang dikenal: label, contoh, dan jenis kolomnya. Isian lain tampil dengan namanya sendiri.
  const CERT_VARS = {
    peran: ["Peran / gelar", "Contoh: Lead Tester, Kreator Konten"], username: ["Username (bila ada)", "Contoh: dickypandu (tanpa @)"],
    tanggal_gabung: ["Bergabung sejak", "", "date"], periode: ["Periode", "Contoh: November 2026"], peringkat: ["Peringkat", "Contoh: 1"],
    hari_aktif: ["Hari aktif", "Contoh: 30"],
  };
  const CERT_FIELDS = ["title", "subtitle", "intro", "chip", "body"];
  const certVarsOf = (t) => [...new Set(CERT_FIELDS.map((k) => t[k] || "").join(" ").match(/\{(\w+)\}/g) || [])].map((x) => x.slice(1, -1)).filter((k) => k !== "nama" && k !== "tanggal");
  const certSentBadge = (c) => (c.revoked_at ? `<span class="badge danger">Dicabut</span>`
    : c.sent_at ? `<span class="badge ok" title="${esc(fmtDateTime(c.sent_at))}">Terkirim · ${c.sent_via === "email" ? "Email" : "WhatsApp"}</span>` : `<span class="badge warn">Belum dikirim</span>`);
  let certJs = null;
  // Pembuat gambar dimuat saat pertama dibutuhkan (sertifikat/render.js, juga dipakai halaman cek keaslian).
  const loadCertJs = () => certJs || (certJs = new Promise((ok, fail) => {
    const sc = document.createElement("script");
    sc.src = `sertifikat/render.js?v=${BUILD}`; sc.onload = ok; sc.onerror = () => { certJs = null; fail(new Error("Pembuat sertifikat gagal dimuat. Periksa koneksi.")); };
    document.head.appendChild(sc);
  }));
  const certFile = (c) => `Sertifikat ${c.code} ${c.full_name}`.replace(/[^\w .-]+/g, "").replace(/\s+/g, " ").trim();
  const saveBlob = (blob, name) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  const blobBase64 = (blob) => new Promise((ok, fail) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] || ""); r.onerror = fail; r.readAsDataURL(blob); });

  let certQuery = "";
  const CERT_TABS = [["semua", "Diterbitkan"], ["belum", "Belum dikirim"], ["dicabut", "Dicabut"], ["template", "Template"]];
  pages.sertifikat = async (tab = "semua") => {
    const [certs, tpls] = await Promise.all([db.get("certificate_list", "order=id.desc"), db.get("certificate_templates", "order=sort.asc,id.asc")]);
    S.certTemplates = tpls;
    const inTab = (c) => (tab === "belum" ? !c.revoked_at && !c.sent_at : tab === "dicabut" ? !!c.revoked_at : !c.revoked_at);
    const count = (k) => (k === "template" ? tpls.length : certs.filter((c) => (k === "belum" ? !c.revoked_at && !c.sent_at : k === "dicabut" ? !!c.revoked_at : !c.revoked_at)).length);
    page().innerHTML = head("Sertifikat", "Sertifikat untuk Tester Team, member, klien toolkit, atau siapa pun. Bisa diunduh (PNG/PDF) dan dikirim lewat email atau WhatsApp.",
      tab === "template" ? `<button class="btn primary" id="tpl-new">${ic("plus")}Template baru</button>` : `<button class="btn primary" id="cert-new">${ic("plus")}Terbitkan sertifikat</button>`)
      + `<div class="tabs">${CERT_TABS.map(([k, l]) => `<button class="tab${k === tab ? " active" : ""}" data-go="sertifikat/${k}">${l}<span class="n">${count(k)}</span></button>`).join("")}</div>`
      + (tab === "template" ? `<div class="cert-tpls">${tpls.map((t) => `<div class="card pad cert-tpl click${t.active ? "" : " off"}" data-tpl="${t.id}">
          <div class="flex"><span class="cert-swatch ${t.theme === "tim" ? "tim" : "gold"}"></span><b>${esc(t.name)}</b><span class="spacer"></span><span class="mono cell-sub">${esc(t.code)}</span></div>
          <div class="cert-tpl-title">${esc([t.title, t.subtitle].filter(Boolean).join(" "))}</div>
          <p class="cell-sub" style="margin:6px 0 0">${esc(t.body || "—")}</p>
          <div class="flex mt"><span class="badge">${esc(CERT_THEME[t.theme] || t.theme)}</span><span class="badge">${esc(CERT_LANG[t.lang] || t.lang)}</span>
            ${t.active ? "" : `<span class="badge warn">Tidak dipakai</span>`}<span class="spacer"></span>
            ${t.active ? `<button type="button" class="btn sm" data-tpl-use="${t.id}">Terbitkan</button>` : ""}</div></div>`).join("")}</div>
          <p class="help mt">Isian yang bisa dipakai di teks: <b>{nama}</b> (nama penerima), <b>{tanggal}</b> (tanggal terbit), dan isian buatan sendiri seperti
            <b>{peran}</b>, <b>{username}</b>, <b>{tanggal_gabung}</b>, <b>{periode}</b>, <b>{peringkat}</b>, <b>{hari_aktif}</b>. Isian selain nama dan tanggal diketik saat menerbitkan.
            Mengubah template tidak mengubah sertifikat yang sudah terbit.</p>`
        : `<div class="toolbar"><div class="search">${ic("search")}<input type="text" id="cert-search" inputmode="search" enterkeyhint="search" placeholder="Cari kode, nama, atau email" value="${esc(certQuery)}"></div></div>
          <div id="cert-list"></div>
          <p class="faint">Cek keaslian: <a href="${CERT_PAGE}" target="_blank" rel="noopener">${CERT_PAGE.replace(/^https:\/\//, "")}</a> (QR di setiap sertifikat menuju halaman ini).</p>`);
    if (tab === "template") {
      $("#tpl-new").onclick = () => certTemplateDialog(null);
      $$("[data-tpl]").forEach((el) => el.onclick = () => certTemplateDialog(tpls.find((t) => String(t.id) === el.dataset.tpl)));
      $$("[data-tpl-use]").forEach((b) => b.onclick = (e) => { e.stopPropagation(); certIssue({ tpl: Number(b.dataset.tplUse) }); });
      return;
    }
    $("#cert-new").onclick = () => certIssue({});
    const draw = () => {
      const q = certQuery.trim().toLowerCase();
      const list = certs.filter(inTab).filter((c) => !q || [c.code, c.full_name, c.email_to, c.customer_name, c.template_name].join(" ").toLowerCase().includes(q));
      $("#cert-list").innerHTML = list.length ? `<div class="card table-wrap"><table class="list"><thead><tr><th>Kode</th><th>Penerima</th><th>Template</th><th>Status</th><th></th></tr></thead><tbody>
        ${list.map((c) => `<tr class="click" data-cert="${c.id}"><td><div class="mono cell-main">${esc(c.code)}</div><div class="cell-sub">${esc(fmtDay(c.issued_on, true))}</div></td>
          <td><div class="cell-main">${esc(c.full_name)}${c.is_team ? ` <span class="badge info">Tim</span>` : ""}</div><div class="cell-sub">${esc(c.email_to || "Tanpa email")}</div></td>
          <td>${esc(c.template_name || "—")}<div class="cell-sub">${esc(CERT_THEME[c.theme] || c.theme)}</div></td>
          <td>${certSentBadge(c)}</td><td class="right"><button type="button" class="btn sm" data-cert-open="${c.id}">Lihat</button></td></tr>`).join("")}</tbody></table></div>`
        : `<div class="card">${empty(q ? "Tidak ada yang cocok" : tab === "belum" ? "Semua sudah dikirim" : tab === "dicabut" ? "Tidak ada sertifikat dicabut" : "Belum ada sertifikat",
          q ? "Coba kata kunci lain." : tab === "semua" ? "Tekan Terbitkan sertifikat untuk membuat yang pertama." : "")}</div>`;
      $$("[data-cert]").forEach((el) => el.onclick = () => certViewer(certs.find((c) => String(c.id) === el.dataset.cert)));
    };
    draw();
    $("#cert-search").addEventListener("input", debounce((e) => { certQuery = e.target.value; draw(); }, 150));
  };

  // Pratinjau sertifikat di dalam dialog (digambar ulang sebentar setelah isian berhenti diketik).
  function certPreview(box) {
    const canvas = document.createElement("canvas");
    let pending = null, running = false;
    const run = async () => {
      if (running) return;
      running = true;
      try {
        await loadCertJs();
        while (pending) { const d = pending; pending = null; await window.D04Cert.draw(canvas, d, { scale: 1 }); }
        if (!canvas.isConnected) { box.innerHTML = ""; box.appendChild(canvas); }
      } catch (e) { box.innerHTML = `<div class="note danger">${esc(e.message || e)}</div>`; }
      finally { running = false; if (pending) run(); }
    };
    return debounce((d) => { pending = d; run(); }, 200);
  }

  async function certTemplateDialog(t) {
    const v = (x) => esc(x ?? "");
    const isNew = !t;
    t = t || { code: "", name: "", theme: "gold", lang: "id", title: "SERTIFIKAT", subtitle: "PENGHARGAAN", intro: "DENGAN BANGGA DIBERIKAN KEPADA", chip: "{peran}", body: "", active: true };
    const r = await modal({
      title: isNew ? "Template sertifikat baru" : `Ubah template ${t.name}`, wide: true,
      body: `<div class="cert-edit"><div>
        <div class="row2"><label class="field"><span>Nama template</span><input type="text" name="name" maxlength="60" value="${v(t.name)}" placeholder="Contoh: Kreator Konten"></label>
          <label class="field"><span>Kode</span><input type="text" name="code" maxlength="4" value="${v(t.code)}" placeholder="Contoh: KK" style="text-transform:uppercase">
            <div class="help">2–4 huruf, dipakai di nomor sertifikat: D04-<b>KK</b>-2026-001.</div></label></div>
        <div class="row2"><label class="field"><span>Warna</span><select name="theme">${Object.entries(CERT_THEME).map(([k, l]) => `<option value="${k}"${t.theme === k ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></label>
          <label class="field"><span>Bahasa</span><select name="lang">${Object.entries(CERT_LANG).map(([k, l]) => `<option value="${k}"${t.lang === k ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>
            <div class="help">Untuk tanggal, label, dan email.</div></label></div>
        ${certTextFields(t)}
        <label class="choice"><input type="checkbox" name="active" value="1"${t.active ? " checked" : ""}><span>Dipakai (muncul saat menerbitkan)</span></label>
      </div><div class="cert-preview"><p class="muted">Menyiapkan pratinjau…</p></div></div>`,
      buttons: [{ label: "Batal", value: null }, { label: isNew ? "Buat template" : "Simpan", value: true, cls: "primary", submit: true,
        validate: (d) => (!/^[A-Za-z]{2,4}$/.test(d.code.trim()) ? "Kode 2–4 huruf." : d.name.trim().length < 2 ? "Isi nama template." : d.title.trim().length < 2 ? "Isi judul." : "") }],
      onOpen: (form) => {
        const show = certPreview(form.querySelector(".cert-preview"));
        const sample = { peran: "Peran", username: "username", tanggal_gabung: "1 Maret 2026", periode: "November 2026", peringkat: "1", hari_aktif: "30" };
        const upd = () => { const d = Object.fromEntries(new FormData(form).entries());
          show({ ...d, code: `D04-${(d.code || "XX").toUpperCase()}-${todayWib().slice(0, 4)}-001`, full_name: "Nama Penerima", issued_on: todayWib(), vars: sample }); };
        form.addEventListener("input", upd); upd();
      },
    });
    if (!r) return;
    const p = { ...r.data, id: t.id, active: r.data.active === "1" };
    const res = await busy(null, () => db.rpc("certificate_template_save", { p }));
    if (res) { toast(isNew ? `Template ${res.name} dibuat.` : "Template disimpan."); rerender(true); }
  }
  const certTextFields = (t) => `
    <label class="field"><span>Judul</span><input type="text" name="title" maxlength="24" value="${esc(t.title || "")}"></label>
    <div class="row2"><label class="field"><span>Subjudul</span><input type="text" name="subtitle" maxlength="40" value="${esc(t.subtitle || "")}"></label>
      <label class="field"><span>Kalimat pengantar</span><input type="text" name="intro" maxlength="80" value="${esc(t.intro || "")}"></label></div>
    <label class="field"><span>Label di bawah nama</span><input type="text" name="chip" maxlength="80" value="${esc(t.chip || "")}"></label>
    <label class="field"><span>Paragraf</span><textarea name="body" rows="4" maxlength="420">${esc(t.body || "")}</textarea></label>`;

  // Terbitkan sertifikat baru, atau ubah yang sudah ada (opt.cert).
  // opt: { tpl: id atau kode template, customerId, vars, cert }
  async function certIssue(opt = {}) {
    const [members, tpls] = await busy(null, () => Promise.all([loadMembers(), S.certTemplates || db.get("certificate_templates", "order=sort.asc,id.asc")])) || [];
    if (!tpls) return;
    S.certTemplates = tpls;
    const c = opt.cert || null;
    const active = tpls.filter((t) => t.active || (c && t.id === c.template_id));
    if (!active.length) return toast("Belum ada template yang dipakai. Buka Sertifikat → Template.", true);
    let tpl = c ? tpls.find((t) => t.id === c.template_id) : active.find((t) => t.id === opt.tpl || t.code === opt.tpl);
    if (!tpl) { const who = members.find((m) => m.id === opt.customerId); tpl = active.find((t) => t.code === (who?.is_team ? "TT" : "PH")) || active[0]; }
    let person = members.find((m) => m.id === (c ? c.customer_id : opt.customerId)) || null;
    const label = (m) => `${m.name || m.email} — ${m.email}`;
    const varsInit = { ...(c?.vars || {}), ...(opt.vars || {}) };
    const varField = (k, lang) => {
      const [l, hint, type] = CERT_VARS[k] || [k.replace(/_/g, " "), ""];
      let val = varsInit[k] ?? "";
      if (k === "peran" && !val && person?.is_team) val = "Beta Tester";
      if (k === "username" && val) val = String(val).replace(/^@/, "");
      if (type === "date") {
        const iso = /^\d{4}-\d{2}-\d{2}$/.test(val) ? val : "";
        return `<label class="field"><span>${esc(l)}</span><input type="date" name="v_${k}" value="${esc(iso)}" max="${todayWib()}" data-lang="${lang}"></label>`;
      }
      return `<label class="field"><span>${esc(l)}</span><input type="text" name="v_${k}" maxlength="60" value="${esc(val)}" placeholder="${esc(hint)}"></label>`;
    };
    const varsBlock = (t) => { const ks = certVarsOf(t); return ks.length ? `<div class="cert-vars">${ks.map((k) => varField(k, t.lang)).join("")}</div>` : ""; };
    const readVars = (form) => {
      const out = {};
      form.querySelectorAll("[name^=v_]").forEach((i) => {
        const k = i.name.slice(2);
        out[k] = i.type === "date" ? (i.value || "") : i.value.trim().replace(k === "username" ? /^@/ : /$^/, "");
      });
      return out;
    };
    // Isian tanggal ditulis sesuai bahasa sertifikat (1 Maret 2026 / 1 March 2026).
    const shown = (vars, lang) => Object.fromEntries(Object.entries(vars).map(([k, x]) => [k, /^\d{4}-\d{2}-\d{2}$/.test(x) ? window.D04Cert.tgl(x, lang) : x]));
    await loadCertJs().catch((e) => toast(e.message, true));
    if (!window.D04Cert) return;

    const r = await modal({
      title: c ? `Ubah sertifikat ${c.code}` : "Terbitkan sertifikat", wide: true,
      body: `<div class="cert-edit"><div>
        <label class="field"><span>Template</span>${c ? `<input type="text" value="${esc(tpl.name)}" disabled>`
          : `<select name="template_id">${active.map((t) => `<option value="${t.id}"${t.id === tpl.id ? " selected" : ""}>${esc(t.name)} (${esc(t.code)})</option>`).join("")}</select>`}</label>
        <label class="field"><span>Penerima</span><input type="text" name="who" list="cert-people" autocomplete="off" value="${esc(person ? label(person) : "")}"
            placeholder="Cari member, klien, atau anggota tim; kosongkan untuk orang lain">
          <datalist id="cert-people">${members.map((m) => `<option value="${esc(label(m))}">`).join("")}</datalist>
          <div class="help" data-who-note></div></label>
        <div class="row2"><label class="field"><span>Nama di sertifikat</span><input type="text" name="full_name" maxlength="60" value="${esc(c?.full_name || person?.name || "")}">
            <div class="help">Tertulis besar. Pastikan ejaannya benar.</div></label>
          <label class="field" data-email-field><span>Email penerima <em class="faint">(untuk dikirimi)</em></span><input type="email" name="email" maxlength="120" value="${esc(c && !c.customer_id ? c.email || "" : "")}"></label></div>
        <div data-vars>${c ? "" : varsBlock(tpl)}</div>
        <label class="field"><span>Tanggal terbit</span><input type="date" name="issued_on" value="${esc(c?.issued_on || todayWib())}" max="${todayWib()}"></label>
        <details class="cert-more"${c ? " open" : ""}><summary>Ubah teks sertifikat ini</summary><div data-texts>${certTextFields(c || tpl)}</div>
          <p class="help">${c ? "Teks yang sudah terisi." : "Isian dalam kurung kurawal diganti otomatis."} Perubahan di sini hanya untuk sertifikat ini.</p></details>
      </div><div class="cert-preview"><p class="muted">Menyiapkan pratinjau…</p></div></div>`,
      buttons: [{ label: "Batal", value: null }, { label: c ? "Simpan" : "Terbitkan", value: true, cls: "primary", submit: true,
        validate: (d) => (d.full_name.trim().length < 2 ? "Isi nama di sertifikat." : d.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email.trim()) ? "Email tidak valid." : d.title.trim().length < 2 ? "Isi judul." : "") }],
      onOpen: (form) => {
        const show = certPreview(form.querySelector(".cert-preview"));
        const note = form.querySelector("[data-who-note]"), emailField = form.querySelector("[data-email-field]");
        const syncWho = () => {
          const val = form.who.value.trim();
          const m = members.find((x) => label(x) === val);
          if (m !== person && m) { if (!form.full_name.value.trim() || form.full_name.value === person?.name) form.full_name.value = m.name || ""; }
          person = m || null;
          emailField.hidden = !!person;
          note.innerHTML = person ? `Terhubung ke ${person.is_team ? "anggota tim" : "member/klien"} <b>${esc(person.email)}</b>${person.whatsapp ? " (punya WhatsApp)" : ""}.`
            : val ? "Tidak cocok dengan siapa pun: dianggap orang lain. Isi nama dan email di bawah." : "Orang lain (bukan member): isi nama dan email di bawah.";
        };
        const upd = () => {
          const d = Object.fromEntries(new FormData(form).entries());
          const t = c || tpls.find((x) => String(x.id) === d.template_id) || tpl;
          show({ ...d, code: c?.code || `D04-${t.code}-${(d.issued_on || todayWib()).slice(0, 4)}-•••`, theme: t.theme, lang: t.lang, vars: shown(readVars(form), t.lang) });
        };
        if (!c) form.template_id.onchange = () => {
          const t = tpls.find((x) => String(x.id) === form.template_id.value);
          Object.assign(varsInit, readVars(form));
          form.querySelector("[data-vars]").innerHTML = varsBlock(t);
          form.querySelector("[data-texts]").innerHTML = certTextFields(t);
          upd();
        };
        form.who.addEventListener("change", () => { syncWho(); upd(); });
        form.who.addEventListener("input", syncWho);
        form.addEventListener("input", upd);
        syncWho(); upd();
      },
    });
    if (!r) return;
    const d = r.data, form = r.form;
    const t = c || tpls.find((x) => String(x.id) === d.template_id) || tpl;
    const vars = readVars(form), filled = shown(vars, t.lang);
    const fillAll = (x) => window.D04Cert.fill(x, { ...filled, nama: d.full_name.trim(), tanggal: window.D04Cert.tgl(d.issued_on || todayWib(), t.lang) });
    const p = { full_name: d.full_name, issued_on: d.issued_on || todayWib(), vars: c ? c.vars : vars };
    CERT_FIELDS.forEach((k) => { p[k] = fillAll(d[k] || ""); });
    if (c) p.id = c.id; else p.template_id = Number(d.template_id);
    if (person) p.customer_id = person.id; else { p.customer_id = null; p.email = d.email.trim(); }
    const res = await busy(null, () => db.rpc("certificate_save", { p }));
    if (!res) return;
    toast(c ? "Sertifikat diperbarui." : `Sertifikat ${res.code} terbit.`);
    const fresh = (await db.get("certificate_list", `id=eq.${res.id}`).catch(() => []))[0];
    if (["sertifikat", "tim"].includes(current.name)) rerender(true);
    if (fresh) certViewer(fresh);
  }

  async function certViewer(c) {
    if (!c) return;
    const canvas = document.createElement("canvas");
    const off = !!c.revoked_at, title = [c.title, c.subtitle].filter(Boolean).join(" ");
    const r = await modal({
      title: `Sertifikat ${c.code}`, wide: true,
      body: `<div class="cert-view"><div class="cert-preview"><p class="muted">Menyiapkan gambar…</p></div><div>
        <div class="cell-main">${esc(c.full_name)}</div>
        <div class="cell-sub">${esc(c.template_name || "")} · ${esc(fmtDay(c.issued_on, true))}</div>
        <div class="cell-sub">${c.customer_id ? `<a href="#" data-cx="member">${esc(c.email_to || "Lihat member")}</a>` : esc(c.email_to || "Tanpa email")}</div>
        <div class="flex mt" data-sent>${certSentBadge(c)}${c.sent_at ? `<span class="cell-sub">${esc(ago(c.sent_at))}</span>` : ""}</div>
        ${off ? `<div class="note danger mt">Dicabut ${esc(fmtDate(c.revoked_at))}${c.revoke_reason ? `: ${esc(c.revoke_reason)}` : ""}. Halaman cek menampilkan <b>Dicabut</b>.</div>` : ""}
        <div class="cert-actions mt">
          <button type="button" class="btn" data-cx="png">${ic("download")}Unduh PNG</button><button type="button" class="btn" data-cx="pdf">${ic("download")}Unduh PDF</button>
          ${off ? "" : `${c.email_to ? `<button type="button" class="btn primary" data-cx="email">Kirim lewat Email</button>` : ""}
          ${c.whatsapp ? `<button type="button" class="btn wa" data-cx="wa">Kirim lewat WhatsApp</button>` : ""}`}
          <button type="button" class="btn ghost" data-cx="copy">Salin link cek</button></div>
        ${off ? "" : `<p class="help">${c.email_to ? "Email berisi PDF sertifikat dan link cek keaslian. " : "Penerima ini belum punya email; tekan Ubah untuk menambahkannya. "}
          ${c.whatsapp ? "WhatsApp berisi link untuk melihat dan mengunduh sertifikatnya; gambarnya boleh dilampirkan juga." : ""}</p>`}
      </div></div>`,
      buttons: [{ label: "Tutup", value: null }].concat(off ? [] : [{ label: "Ubah", value: "edit" }, { label: "Cabut", value: "revoke", cls: "danger" }]),
      onOpen: async (form) => {
        const box = form.querySelector(".cert-preview");
        try { await loadCertJs(); await window.D04Cert.draw(canvas, c, { scale: 1.5 }); box.innerHTML = ""; box.appendChild(canvas); }
        catch (e) { box.innerHTML = `<div class="note danger">${esc(e.message || e)}</div>`; }
        const sent = (via) => {
          Object.assign(c, { sent_at: new Date().toISOString(), sent_via: via });
          form.querySelector("[data-sent]").innerHTML = `${certSentBadge(c)}<span class="cell-sub">baru saja</span>`;
          if (["sertifikat", "tim"].includes(current.name)) rerender(true);
        };
        form.querySelectorAll("[data-cx]").forEach((b) => b.onclick = async (e) => {
          e.preventDefault();
          const act = b.dataset.cx;
          if (act === "png") await busy(b, async () => saveBlob(await window.D04Cert.png(c), `${certFile(c)}.png`));
          else if (act === "pdf") await busy(b, async () => saveBlob(await window.D04Cert.pdf(c), `${certFile(c)}.pdf`));
          else if (act === "copy") copy(certLink(c.code));
          else if (act === "member") { form.querySelector('[data-i="0"]').click(); openMember(c.customer_id); }
          else if (act === "email") {
            if (c.sent_via === "email" && !(await confirmBox("Kirim ulang email?", `Sertifikat ini sudah dikirim lewat email ${esc(ago(c.sent_at))}. Kirim lagi ke <b>${esc(c.email_to)}</b>?`, "Kirim ulang"))) return;
            const res = await busy(b, async () => db.fn("admin-account", { action: "certificate_send", id: c.id, pdf: await blobBase64(await window.D04Cert.pdf(c)) }));
            if (res?.ok) { toast(`Sertifikat terkirim ke ${res.to}.`); sent("email"); }
          } else if (act === "wa") {
            const ok = openWa(c.whatsapp, tpl("kirim_sertifikat", { nama: c.full_name, judul: title, role: window.D04Cert.fill(c.chip, {}), kode_sertifikat: c.code, link_sertifikat: certLink(c.code) }, c.lang === "en" ? "en" : "id"));
            if (ok !== false && await busy(null, () => db.rpc("certificate_mark_sent", { p_id: c.id }).then(() => true))) sent("whatsapp");
          }
        });
      },
    });
    if (r?.value === "edit") return certIssue({ cert: c });
    if (r?.value === "revoke") {
      const x = await modal({ title: `Cabut sertifikat ${c.code}?`,
        body: `<p>Halaman cek keaslian akan menampilkan <b>Dicabut</b> dan gambarnya tidak bisa diunduh lagi. Cabut bila sertifikatnya salah atau penerimanya melanggar.
          Untuk membetulkan salah ketik, lebih baik pakai <b>Ubah</b> (kodenya tetap).</p>
          <label class="field"><span>Alasan</span><input type="text" name="reason" maxlength="200" placeholder="Contoh: salah nama, diganti sertifikat baru"></label>`,
        buttons: [{ label: "Batal", value: null }, { label: "Cabut", value: true, cls: "danger solid", submit: true, validate: (d) => (d.reason.trim() ? "" : "Isi alasannya.") }] });
      if (!x) return;
      if (await busy(null, () => db.rpc("certificate_revoke", { p_id: c.id, p_reason: x.data.reason }).then(() => true))) { toast("Sertifikat dicabut."); rerender(true); }
    }
  }

  // ── Aktivitas ───────────────────────────────────────────
  const ACTION = {
    "order.masuk": "Order baru masuk", "order.setujui": "Menyetujui order", "order.tolak": "Menolak order", "order.buka": "Membuka lagi order",
    "order.batalkan": "Membatalkan order", "order.dobel-dicek": "Menyetujui order mirip (sudah dicek)", "akses.pulihkan": "Memulihkan akses",
    "pelanggan.blokir": "Memblokir member", "pelanggan.buka-blokir": "Membuka blokir", "pelanggan.ubah": "Mengubah data member",
    "akses.cabut": "Mencabut akses", "akses.beri": "Menambah masa aktif", "produk.simpan": "Mengubah produk", "pengaturan.ubah": "Mengubah pengaturan",
    "akun.kirim-email": "Mengirim data login (Email)", "akun.kirim-whatsapp": "Mengirim data login (WhatsApp)", "akun.buat": "Membuat akun",
    "akun.tautkan": "Menautkan akun", "akun.ganti-password": "Mengganti password", "pengingat.whatsapp": "Mengirim pengingat WhatsApp", "data-lama.impor": "Menyalin data lama",
    "pelanggan.hapus": "Menghapus member", "order.tagih-bukti": "Menagih bukti bayar", "order.lampirkan-bukti": "Melampirkan bukti bayar",
    "keuangan.tambah": "Keuangan: mencatat transaksi", "keuangan.ubah": "Keuangan: mengubah transaksi", "keuangan.batal": "Keuangan: membatalkan transaksi",
    "keuangan.pindah": "Keuangan: pindah dana", "keuangan.rekonsiliasi": "Keuangan: rekonsiliasi", "keuangan.tutup-bulan": "Keuangan: Tutup Bulan",
    "keuangan.buka-bulan": "Keuangan: membuka kembali bulan", "keuangan.tutup-buku": "Keuangan: Tutup Buku", "keuangan.buka-buku": "Keuangan: membuka kembali tahun",
    "keuangan.akun": "Keuangan: mengubah akun kas", "keuangan.kategori": "Keuangan: mengubah kategori", "keuangan.rutin": "Keuangan: pengeluaran rutin",
    "keuangan.rutin-lewati": "Keuangan: melewati pengeluaran rutin", "keuangan.impor": "Keuangan: impor transaksi",
    "template.simpan": "Mengubah template WhatsApp", "form.perbarui": "Memperbarui Google Form", "laporan.masuk": "Laporan bug masuk",
    "laporan.bug": "Mengonfirmasi bug", "laporan.fixed": "Menandai bug Fixed", "laporan.hapus": "Menghapus laporan bug", "laporan.pulihkan": "Memulihkan laporan bug",
    "laporan.baru": "Mengembalikan laporan ke Baru", "laporan.kabari": "Mengabari pelapor bug",
    "kupon.kirim": "Mengirim email kupon", "kupon.berakhir-kirim": "Mengirim email kupon berakhir", "kupon.pasang": "Memasang kupon di order",
    "kupon.lepas": "Melepas kupon dari order", "kupon.event-baru": "Membuat event kupon", "kupon.event-ubah": "Mengubah event kupon",
    "sertifikat.terbit": "Menerbitkan sertifikat", "sertifikat.ubah": "Mengubah sertifikat", "sertifikat.cabut": "Mencabut sertifikat",
    "sertifikat.template": "Menyimpan template sertifikat", "sertifikat.kirim-email": "Mengirim sertifikat lewat email", "sertifikat.kirim-whatsapp": "Mengirim sertifikat lewat WhatsApp",
    "toolkit.versi-aktif": "Menyalakan versi aplikasi toolkit", "toolkit.versi-mati": "Mematikan versi aplikasi toolkit",
  };
  // Aktivitas: satu kegiatan dua baris ("Rina menyetujui order …" + jam · rincian), dikelompokkan per hari,
  // dengan filter admin, jenis, dan pencarian. Dimuat 300 per halaman; filter berlaku pada yang sudah dimuat.
  const ACTION_VERB = {
    "order.masuk": "order baru masuk", "laporan.masuk": "laporan bug baru masuk", "keuangan.tutup-bulan": "menutup bulan", "keuangan.buka-bulan": "membuka kembali bulan",
    "keuangan.tutup-buku": "menutup buku tahun", "keuangan.buka-buku": "membuka kembali tahun", "keuangan.rekonsiliasi": "menyimpan rekonsiliasi",
    "keuangan.pindah": "mencatat pindah dana", "keuangan.rutin": "mengubah pengeluaran rutin", "keuangan.rutin-lewati": "melewati pengeluaran rutin",
    "keuangan.impor": "mengimpor transaksi", "keuangan.akun": "mengubah akun kas", "keuangan.kategori": "mengubah kategori",
    "keuangan.tambah": "mencatat transaksi", "keuangan.ubah": "mengubah transaksi", "keuangan.batal": "membatalkan transaksi",
  };
  const ACT_KINDS = [["semua", "Semua"], ["order", "Order"], ["member", "Member"], ["keuangan", "Keuangan"], ["lain", "Lainnya"]];
  const actKind = (a) => (a.startsWith("order.") ? "order" : a.startsWith("keuangan.") ? "keuangan"
    : /^(pelanggan|akses|akun|pengingat)\./.test(a) ? "member" : "lain");
  const actDetail = (r) => {
    const d = r.detail || {};
    return [d.produk && productName(d.produk), d.harga, d.jumlah, d.akun, d.tanggal && fmtDay(d.tanggal), d.keterangan, d.selisih && `selisih ${d.selisih}`,
      d.kurs && `kurs ${Number(d.kurs).toLocaleString("id-ID")}`, d.alasan, d.mirip && `mirip ${[].concat(d.mirip).join(", ")}`, d.dimajukan ? `${d.dimajukan} periode dimajukan` : "", d.jenis && (ORDER_TYPE[d.jenis]?.[0] || d.jenis), d.bulan !== undefined && d.bulan !== null ? `${d.bulan} bulan` : ""]
      .filter(Boolean).join(" · ");
  };
  const actWho = (r) => S.admins[r.actor]?.name || (r.actor ? "Admin" : "Sistem");
  const actVerb = (r) => { const l = ACTION_VERB[r.action] || (ACTION[r.action] || r.action).replace(/^Keuangan: /, ""); return l.charAt(0).toLowerCase() + l.slice(1); };
  const timeFmt = new Intl.DateTimeFormat("id-ID", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
  const dayKey = (iso) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(iso));
  const dayTitle = (k) => (k === todayWib() ? "Hari ini" : k === addDays(todayWib(), -1) ? "Kemarin" : fmtDay(k, true));
  const ACT_PAGE = 300;
  let actRows = [], actMore = false, actWhoSel = "", actKindSel = "semua", actQuery = "";

  pages.aktivitas = async () => {
    actRows = await db.get("audit_log", `order=at.desc&limit=${ACT_PAGE}`);
    actMore = actRows.length === ACT_PAGE;
    const actors = [...new Set(actRows.map((r) => r.actor || ""))];
    page().innerHTML = head("Aktivitas", "Catatan semua perubahan: siapa, kapan, dan apa. Tidak bisa diubah atau dihapus.") + `
      <div class="toolbar">
        <div class="search">${ic("search")}<input type="text" id="act-search" inputmode="search" enterkeyhint="search" placeholder="Cari nama, kode order, atau rincian" value="${esc(actQuery)}"></div>
        <select id="act-who" aria-label="Oleh" class="act-who"><option value="">Semua admin</option>${Object.values(S.admins).map((a) =>
          `<option value="${esc(a.user_id)}"${actWhoSel === a.user_id ? " selected" : ""}>${esc(a.name)}</option>`).join("")}
          ${actors.includes("") ? `<option value="sistem"${actWhoSel === "sistem" ? " selected" : ""}>Sistem (otomatis)</option>` : ""}</select>
      </div>
      <div class="tabs" id="act-kinds"></div>
      <div id="act-list"></div>`;
    const draw = () => {
      const q = actQuery.trim().toLowerCase();
      const rows = actRows.filter((r) => (actKindSel === "semua" || actKind(r.action) === actKindSel)
        && (!actWhoSel || (actWhoSel === "sistem" ? !r.actor : r.actor === actWhoSel))
        && (!q || [actWho(r), ACTION[r.action] || r.action, r.target, actDetail(r)].join(" ").toLowerCase().includes(q)));
      const base = actRows.filter((r) => (!actWhoSel || (actWhoSel === "sistem" ? !r.actor : r.actor === actWhoSel)));
      $("#act-kinds").innerHTML = ACT_KINDS.map(([k, l]) => { const n = k === "semua" ? base.length : base.filter((r) => actKind(r.action) === k).length;
        return n || k === "semua" || k === actKindSel ? `<button class="tab${k === actKindSel ? " active" : ""}" data-act-kind="${k}">${l}<span class="n">${n}</span></button>` : ""; }).join("");
      const groups = [];
      rows.forEach((r) => { const k = dayKey(r.at); if (!groups.length || groups[groups.length - 1][0] !== k) groups.push([k, []]); groups[groups.length - 1][1].push(r); });
      $("#act-list").innerHTML = (rows.length ? groups.map(([k, list]) => `<section class="act-day"><h3>${esc(dayTitle(k))}<span class="n">${list.length}</span></h3>
        <div class="card act-list">${list.map((r) => { const d = actDetail(r);
          return `<div class="act-row"><span class="act-dot ${actKind(r.action)}"></span><div class="grow">
            <div class="act-main"><b>${esc(actWho(r))}</b> ${esc(actVerb(r))}${r.target ? ` <b>${esc(r.target)}</b>` : ""}</div>
            <div class="act-sub">${timeFmt.format(new Date(r.at)).replace(".", ":")}${d ? ` · ${esc(d)}` : ""}</div></div></div>`; }).join("")}</div></section>`).join("")
        : `<div class="card">${empty(q || actKindSel !== "semua" || actWhoSel ? "Tidak ada yang cocok" : "Belum ada aktivitas", q ? "Coba kata kunci lain." : "")}</div>`)
        + `<p class="faint act-foot">${actRows.length} aktivitas terakhir dimuat${q || actKindSel !== "semua" || actWhoSel ? `, ${rows.length} cocok` : ""}.
          ${actMore ? `<button class="btn sm" id="act-more">Muat ${ACT_PAGE} lagi</button>` : ""}</p>`;
      $$("[data-act-kind]").forEach((b) => b.onclick = () => { actKindSel = b.dataset.actKind; draw(); });
      const more = $("#act-more");
      if (more) more.onclick = () => busy(more, async () => {
        const next = await db.get("audit_log", `order=at.desc&limit=${ACT_PAGE}&offset=${actRows.length}`);
        actRows = actRows.concat(next); actMore = next.length === ACT_PAGE; draw();
      });
    };
    draw();
    $("#act-search").addEventListener("input", debounce((e) => { actQuery = e.target.value; draw(); }, 120));
    $("#act-who").onchange = (e) => { actWhoSel = e.target.value; draw(); };
  };

  // ── Pengaturan ──────────────────────────────────────────
  pages.pengaturan = async () => {
    const rows = await db.get("settings", "select=key,value");
    S.settings = Object.fromEntries(rows.map((s) => [s.key, s.value]));
    const d = S.dash || (await loadDash());
    const release = String(setting("release_at") || "").slice(0, 10);
    const freeUntil = release ? addDays(release, Number(setting("legacy_free_min_days") || 150) - 1) : "";
    const opened = setting("reregister_opened_at");
    const days = Number(setting("reregister_deadline_days") || 15);
    const openedDay = opened ? new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(opened)) : "";
    const closeDay = opened ? addDays(openedDay, days) : "";
    const left = opened ? Math.round((new Date(closeDay + "T00:00:00+07:00") - Date.now()) / 86400000) : null;
    page().innerHTML = head("Pengaturan") + `
      <div class="grid" style="grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); align-items:start">
        <div class="card pad"><h2>Link &amp; kontak</h2>
          <form id="links">
            <label class="field"><span>Form order Membership</span><div class="flex"><input type="text" readonly value="${esc(setting("form_url") || "")}" style="flex:1" placeholder="Diisi otomatis oleh Apps Script">
              ${setting("form_url") ? `<button class="btn" type="button" data-copy="${esc(setting("form_url"))}">Salin</button>` : ""}</div>
              <div class="help">Form order toolkit ada di <b>Produk &amp; Harga</b>.</div></label>
            <label class="field"><span>Form Lapor Bug</span><div class="flex"><input type="text" readonly value="${esc(setting("report_form_url") || "")}" style="flex:1" placeholder="Dibuat otomatis">
              ${setting("report_form_url") ? `<button class="btn" type="button" data-copy="${esc(setting("report_form_url"))}">Salin</button>` : ""}</div></label>
            <label class="field"><span>Paket ZIP laporan bug</span><div class="flex"><input type="text" readonly value="${esc(setting("report_kit_url") || "")}" style="flex:1" placeholder="Dibuat otomatis">
              ${setting("report_kit_url") ? `<button class="btn" type="button" data-copy="${esc(setting("report_kit_url"))}">Salin</button>` : ""}</div></label>
            <label class="field"><span>Link unduh</span><div class="flex"><input type="text" readonly value="${esc(downloadUrl(S.products.find((p) => p.code === MEMBER_PRODUCT)))}" style="flex:1" placeholder="Belum diisi">
              <button class="btn" type="button" data-go="produk">Ubah</button></div>
              <div class="help">Link unduh setiap produk (Dzerofour Patch dan toolkit) sekarang diatur di <b>Produk &amp; Harga</b>.</div></label>
            <label class="field"><span>Website informasi</span><input type="url" name="info_url" value="${esc(setting("info_url") || "")}"></label>
            <label class="field"><span>Nomor WhatsApp admin</span><input type="text" name="admin_whatsapp" value="${esc(setting("admin_whatsapp") || "")}" placeholder="081234567890">
              <div class="help">Dicantumkan di email pengingat, supaya member bisa menghubungi admin.</div></label>
            <button class="btn primary" type="submit">Simpan</button>
          </form>
        </div>

        <div class="card pad"><h2>Daftar ulang member lama</h2>
          <p class="muted" style="margin-top:0">${d.legacy_total ? `<b>${d.legacy_done}</b> dari ${d.legacy_total} member lama sudah daftar ulang.` : "Data member lama belum disalin. Pemilik perlu menjalankan importLegacy di Apps Script."}</p>
          ${opened ? `<div class="note ${left > 0 ? "ok" : "warn"}">Dibuka ${fmtDay(openedDay, true)}. ${left > 0 ? `Daftar ulang gratis berakhir ${fmtDay(addDays(closeDay, -1), true)} (sisa ${left} hari).` : `Masa daftar ulang gratis sudah berakhir ${fmtDay(addDays(closeDay, -1), true)}. Member lama sekarang membayar harga penuh (atau memakai kupon bila punya).`}</div>`
            : `<div class="note warn">Belum dibuka. Selama belum dibuka, member lama yang memenuhi syarat tetap bisa daftar ulang gratis tanpa batas waktu.</div>
               <button class="btn primary mt" id="open-rereg">Mulai masa daftar ulang hari ini</button>`}
          <ul class="muted" style="padding-left:18px;margin-bottom:0">
            <li>Gratis bila masa lama berakhir <b>${fmtDay(freeUntil, true)}</b> atau sesudahnya, dan mendaftar dalam ${days} hari sejak dibuka.</li>
            <li>Selain itu membayar harga penuh (kupon pribadi bila punya), dan sisa masa lamanya tetap berjalan.</li>
            <li>Pembeli toolkit lama daftar ulang gratis untuk toolkit yang sama.</li>
          </ul>
        </div>

        <div class="card pad"><h2>Aturan langganan</h2>
          <dl class="kv">
            <dt>Rilis Dzerofour Patch</dt><dd>${fmtDay(release, true)}</dd>
            <dt>Masa langganan</dt><dd>12 bulan sejak disetujui</dd>
            <dt>Perpanjangan</dt><dd>Harga penuh. Masa aktif disambung bila diperpanjang paling lambat ${setting("renewal_grace_days") || 30} hari setelah habis; lewat dari itu dihitung langganan baru.</dd>
            <dt>Diskon</dt><dd>Hanya lewat kupon pribadi (event). Lihat Pengingat → Kupon.</dd>
            <dt>Perpanjang lebih awal</dt><dd>Disambung dari tanggal habis, sisa hari tidak hilang.</dd>
            <dt>Pengingat email</dt><dd>${(setting("reminder_days") || []).map((x) => (x ? `${x} hari sebelum` : "saat habis")).join(", ")}</dd>
            <dt>Satu akun</dt><dd>Hanya aktif di satu PC pada satu waktu.</dd>
          </dl>
          <p class="faint" style="margin-bottom:0">Aturan ini diubah oleh pemilik.</p>
        </div>

        <div class="card pad"><h2>Template WhatsApp</h2>
          <p class="muted" style="margin-top:0">Isi pesan WhatsApp yang terisi otomatis: link order, data login, tagih bukti bayar, pengingat, ucapan juara, laporan bug.
            Versi Indonesia dan English. ${S.me?.role === "owner" ? "Kamu bisa mengubahnya." : "Hanya pemilik yang bisa mengubah."}</p>
          <button class="btn" data-go="template">Buka Template WhatsApp</button>
        </div>

        <div class="card pad"><h2>Tampilan</h2>
          <p class="muted" style="margin-top:0">Otomatis mengikuti setelan terang/gelap di HP atau laptop.</p>
          ${themeSwitch()}
        </div>

        <div class="card pad"><h2>Akun saya</h2>
          <p class="muted" style="margin-top:0">${esc(S.me.name)} · ${esc(session.user.email)}</p>
          <form id="pw">
            <label class="field"><span>Password baru</span><input type="password" name="p1" autocomplete="new-password"></label>
            <label class="field"><span>Ulangi password baru</span><input type="password" name="p2" autocomplete="new-password"></label>
            <button class="btn" type="submit">Ganti password</button>
          </form>
        </div>
      </div>`;

    $("#links").onsubmit = async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target).entries());
      const work = Object.entries(f).filter(([k, v]) => (setting(k) || "") !== v.trim());
      if (!work.length) return toast("Tidak ada yang berubah.");
      const ok = await busy(e.submitter, () => Promise.all(work.map(([k, v]) => db.rpc("set_setting", { p_key: k, p_value: v.trim() }))).then(() => true));
      if (ok) { toast("Pengaturan disimpan."); rerender(); }
    };
    const openBtn = $("#open-rereg");
    if (openBtn) openBtn.onclick = async () => {
      if (!(await confirmBox("Mulai masa daftar ulang?", `Mulai hari ini, member lama punya waktu <b>${days} hari</b> untuk daftar ulang gratis. Kirim link form ke mereka setelah ini.`, "Mulai"))) return;
      if (await busy(openBtn, () => db.rpc("set_setting", { p_key: "reregister_opened_at", p_value: new Date().toISOString() }).then(() => true))) { toast("Masa daftar ulang dimulai."); rerender(); }
    };
    $("#pw").onsubmit = async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target).entries());
      if (f.p1.length < 10) return toast("Password minimal 10 karakter.", true);
      if (f.p1 !== f.p2) return toast("Kedua password tidak sama.", true);
      if (await busy(e.submitter, () => request("/auth/v1/user", { method: "PUT", body: { password: f.p1 } }).then(() => true))) { toast("Password diganti."); e.target.reset(); }
    };
  };

  // ── Bantuan ─────────────────────────────────────────────
  pages.bantuan = async () => {
    const q = (t, a) => `<details><summary>${t}</summary>${a}</details>`;
    page().innerHTML = head("Bantuan", "Panduan singkat pekerjaan sehari-hari.") + `<div class="card pad faq">
      ${q("Alur pembeli baru dari awal sampai selesai", `<ol>
        <li>Pembeli chat WhatsApp. Klik <b>Kirim link order</b> (di Beranda atau Order), pilih produk dan bahasa, ketik nomornya, lalu <b>Buka WhatsApp</b>. Pesannya sudah berisi info produk, harga, dan link form.</li>
        <li>Pembeli mengisi form dan wajib melampirkan bukti bayar berupa gambar (foto atau screenshot). Order muncul di menu <b>Order</b>.</li>
        <li>Periksa bukti bayar (klik gambarnya untuk memperbesar). Cocokkan dengan mutasi rekening.</li>
        <li>Isi <b>Harga yang dibayar</b> bila berbeda dari harga daftar, lalu klik <b>Setujui</b>.</li>
        <li>Pilih <b>Kirim lewat Email</b> atau <b>Kirim lewat WhatsApp</b> untuk mengirim email dan password login.</li></ol>`)}
      ${q("Membership dan Toolkit", `<ul>
        <li><b>Membership</b>: member Dzerofour Patch Exclusive Member dan Tester Team. Berlangganan 12 bulan, ada pengingat masa habis.</li>
        <li><b>Toolkit</b>: <b>klien</b> yang membeli toolkit (PES Face Toolkit, dan lainnya). Sekali beli, berlaku selamanya, tanpa pengingat.</li>
        <li>Satu orang bisa keduanya. Tandanya <b>Juga klien</b> di Membership dan <b>Juga member</b> di Toolkit. Detail orangnya tetap satu, dengan bagian Membership dan Toolkit.</li>
        <li>Di menu <b>Order</b>, pilih <b>Semua</b>, <b>Membership</b>, atau <b>Toolkit</b> di atas tab.</li>
        <li>Setiap produk punya kode order sendiri: <span class="mono">D04-…</span> untuk Membership, <span class="mono">FACE-…</span>, <span class="mono">DB-…</span>, <span class="mono">UNI-…</span>, <span class="mono">HEX-…</span> untuk toolkit.</li></ul>`)}
      ${q("Mengirim data login ke klien toolkit", `<p>Sama seperti member: setelah order disetujui, pilih <b>Kirim lewat WhatsApp</b> atau <b>Kirim lewat Email</b>. Pesan dan emailnya berisi link unduh toolkit yang dibeli. Bila muncul peringatan <b>link unduh belum diisi</b>, minta pemilik mengisinya di <b>Produk &amp; Harga</b>.</p>
        <p>Klien yang sudah punya akun (misalnya member yang membeli toolkit) tidak perlu dikirimi lagi; cukup klik <b>Kabari lewat WhatsApp</b>.</p>`)}
      ${q("Menambah toolkit baru", `<ol>
        <li>Buka <b>Produk &amp; Harga</b> → <b>Tambah toolkit</b>.</li>
        <li>Isi nama, harga Rupiah dan Dolar, deskripsi singkat, awalan kode order, dan link unduh. Centang <b>Dijual</b>.</li>
        <li>Klik <b>Simpan</b>. Sistem membuat Google Form order toolkit itu sendiri (10–60 detik). Linknya muncul di kolom <b>Form order</b>, di Beranda, dan di <b>Kirim link order</b>.</li>
        <li>Sekali saja untuk form baru (dengan akun Google pemilik): buka link edit yang muncul, klik <b>Dipublikasikan</b>, lalu <b>Pulihkan</b> pada kotak <b>Folder Upload File tidak ada</b>. Tanpa ini pembeli belum bisa mengunggah bukti bayar.</li></ol>
        <p>Tidak perlu membuat form atau template pesan baru. Mengubah harga atau nama juga langsung memperbarui form-nya. Bila tidak dijual lagi, form ditutup otomatis.</p>`)}
      ${q("Laporan bug", `<ol>
        <li>Pelapor mengunduh <b>paket laporan</b> (ZIP berisi INFO BUG.txt, folder Screenshot, dan folder Lampiran), mengisinya, lalu mengunggah ZIP-nya di <b>Form Lapor Bug</b>. Tombol <b>Kirim cara lapor</b> di menu Laporan Bug menyiapkan pesan WhatsApp-nya.</li>
        <li>Laporan muncul di <b>Laporan Bug → Baru</b>: isi INFO BUG.txt, screenshot, daftar lampiran, dan tombol untuk membuka ZIP-nya di Google Drive.</li>
        <li>Bila memang bug, klik <b>Ini bug</b>. Setelah diperbaiki, klik <b>Fixed</b> dan tulis catatannya (misalnya versi perbaikan). Keduanya bisa langsung dikabarkan ke pelapor lewat WhatsApp.</li>
        <li>Laporan yang bukan bug atau iseng: klik <b>Remove</b>. Laporan bisa dipulihkan selama 30 hari dari tab <b>Dihapus</b>.</li></ol>`)}
      ${q("Template WhatsApp", `<p>Semua pesan WhatsApp yang terisi otomatis diatur di <b>Pengaturan → Template WhatsApp</b>. Pemilik bisa mengubah isinya; admin tinggal memakai. Pesan untuk member Internasional otomatis memakai versi English.</p>`)}
      ${q("Bukti bayar tidak jelas atau palsu", `<p>Klik <b>Tolak</b>, pilih alasannya. Pembeli tidak menerima pemberitahuan otomatis, jadi kabari lewat WhatsApp (tombol <b>Chat</b> di kartu order).</p>`)}
      ${q("Order tanpa bukti bayar (tagih bukti bayar)", `<ol>
        <li>Buka <b>Order → Tanpa bukti</b>. Di sini ada semua order berbayar yang belum ada bukti bayarnya, termasuk yang sudah disetujui.</li>
        <li>Klik <b>Tagih bukti bayar</b>. WhatsApp terbuka dengan pesan yang sudah terisi; tekan kirim.</li>
        <li>Setelah member membalas dengan foto atau screenshot, simpan gambarnya di HP/laptop, lalu klik <b>Lampirkan bukti</b> dan pilih gambar itu.</li>
        <li>Bukti langsung muncul di kartu order dan order hilang dari daftar Tanpa bukti.</li></ol>`)}
      ${q("Mengetik angka uang", `<ul>
        <li><b>Rupiah</b>: ketik angkanya saja, titik ribuan muncul sendiri. Di bawah kolom tertulis bacaannya, misalnya <b>2,5 juta</b>.</li>
        <li><b>Dolar</b>: sen pakai koma atau titik (10,50). Jangan pakai titik ribuan.</li>
        <li><b>Kurs</b>: desimal pakai koma (16.450,25).</li>
        <li>Di HP ada tombol <b>000</b> di ujung kolom Rupiah untuk menambah tiga nol.</li></ul>
        <p>Angka janggal (misalnya Rp 2, atau harga dibayar jauh dari harga daftar) diberi tulisan oranye dan ditanyakan sekali sebelum disimpan. Bila memang benar, klik tombol simpan sekali lagi.</p>`)}
      ${q("Member Nasional dan Internasional", `<p>Dilihat dari mata uang pembayaran terakhir yang disetujui: Rupiah = <b>Nasional</b>, Dolar = <b>Internasional</b>. Member tanpa order berbayar (misalnya akses manual) masuk <b>Lainnya</b>. Pilih wilayah di samping kolom cari.</p>`)}
      ${q("Jarang main dan Belum pernah login", `<ul>
        <li><b>Jarang main</b>: masih punya akses tapi tidak membuka launcher 14 hari atau lebih. Sapa lewat WhatsApp, tanyakan apakah ada kendala.</li>
        <li><b>Belum pernah login</b>: data login sudah dikirim tapi belum pernah berhasil masuk. Pastikan pesannya sampai; bila perlu kirim ulang.</li>
        <li><b>Banyak PC</b>: berhasil masuk dari lebih dari 3 PC dalam 30 hari. Periksa riwayat login, mungkin akunnya dipinjamkan.</li></ul>
        <p>Klik judul kolom tabel (di HP: pilihan <b>Urutkan</b>) untuk mengurutkan. Tombol <b>Unduh</b> menyimpan daftar yang sedang tampil sebagai file Excel (CSV).</p>`)}
      ${q("Juara member teraktif", `<p>Buka <b>Membership → Juara teraktif</b>. Peringkat dihitung dari jumlah <b>hari aktif</b> (hari dengan minimal satu kali berhasil masuk launcher); membuka berkali-kali dalam sehari tetap satu hari. Bila sama, yang lebih banyak login di depan.</p>
        <p>Tim, member diblokir, member tanpa akses, dan akun yang masuk dari lebih dari 3 PC dalam 30 hari tidak ikut. Klik <b>Ucapkan selamat</b> untuk mengirim ucapan lewat WhatsApp.</p>`)}
      ${q("Menghapus member", `<p>Buka member tersebut, gulir ke bawah, klik <b>Hapus member ini</b>, lalu ketik email member untuk konfirmasi. Semua akses, akun login launcher, order, bukti bayar, dan riwayatnya terhapus permanen dan tidak bisa dikembalikan. Untuk pelanggaran yang mungkin perlu dibuka lagi, pakai <b>Blokir</b> saja.</p>`)}
      ${q("Salah menolak order",`<p>Buka <b>Order → Ditolak</b>, klik <b>Buka lagi</b>. Order kembali ke daftar Menunggu.</p>`)}
      ${q("Ada tanda Kemungkinan dobel di kartu order", `<p>Orang yang sama (email, nomor WA, atau nama sama) sudah mengirim order lain untuk produk ini dalam 7 hari. Klik bukti bayar kedua order dan bandingkan. Bila gambarnya atau transaksinya sama, klik <b>Tolak: dobel dari …</b>. Bila memang dua pembayaran berbeda, klik <b>Setujui</b> lalu centang <b>Sudah saya bandingkan bukti bayarnya</b>.</p>`)}
      ${q("Salah menyetujui order atau order dobel telanjur disetujui", `<p>Buka <b>Order → Disetujui</b> atau bagian <b>Order</b> di detail member, lalu klik <b>Batalkan</b> pada order yang tidak dibayar. Akses dari order itu dicabut, pemasukannya dicoret di Keuangan, dan periode sesudahnya dimajukan sehingga tanggal berakhir member kembali benar. Order pindah ke <b>Ditolak</b> dengan tanda Dibatalkan dan bisa dibuka lagi.</p>`)}
      ${q("Ada refund", `<p>Buka orangnya, di bagian <b>Membership</b> atau <b>Toolkit</b> klik <b>Cabut</b> pada periodenya dan tulis alasannya. Centang <b>Catat refund ke Keuangan</b> dan isi jumlahnya. Pemasukan aslinya tetap di bulan asalnya; refund tercatat di bulan uang dikembalikan.</p>`)}
      ${q("Member lupa password atau tidak menerima email", `<p>Buka member tersebut, klik <b>Kirim ulang lewat Email</b> atau <b>Kirim ulang lewat WhatsApp</b>. Password baru dibuat otomatis. Bila email tidak masuk, minta member memeriksa folder Spam, atau kirim lewat WhatsApp.</p>`)}
      ${q("Member bilang tidak bisa masuk ke launcher", `<p>Buka member tersebut dan lihat <b>Riwayat login</b>:</p><ul>
        <li><b>Dipakai di PC lain</b>: normal. Satu akun hanya aktif di satu PC. Minta member login lagi dengan password.</li>
        <li><b>Langganan habis</b>: tawarkan perpanjangan.</li>
        <li><b>Diblokir</b> atau <b>Akses dicabut</b>: sesuai keputusan sebelumnya.</li>
        <li><b>Versi launcher lama</b>: minta member mengunduh launcher terbaru.</li>
        <li>Tidak ada riwayat sama sekali: periksa email yang dipakai, lalu kirim ulang data login.</li></ul>`)}
      ${q("Perpanjangan", `<p>Member mengisi form order yang sama. Sistem otomatis mengenali perpanjangan dengan <b>harga penuh</b>. Member yang punya kupon mengisi <b>Kode kupon</b> di form, lalu harganya dipotong otomatis. Masa aktif baru disambung dari tanggal habis, jadi sisa hari member tidak hilang. Member yang sudah menerima data login tidak perlu dikirimi lagi.</p>`)}
      ${q("Kupon perpanjangan (diskon 50%)", `<ol>
        <li>Buka <b>Pengingat → Kupon</b>. Kartu kampanye menunjukkan berapa member yang memenuhi syarat (member aktif dengan sisa masa minimal 150 hari, bukan Tester Team, tidak diblokir) dan belum dikirimi kupon.</li>
        <li>Klik <b>Kirim kupon ke … member</b>. Setiap member menerima email berisi kode pribadi, misalnya <span class="mono">D04-50-7KQ2M9</span>. Kupon berlaku <b>15 hari</b> sejak emailnya terkirim, sekali pakai, hanya untuk email penerimanya. Gmail membatasi sekitar 100 email per hari; bila kuota habis, lanjutkan besok dengan tombol yang sama.</li>
        <li>Member mengisi <b>Kode kupon</b> di Form Membership. Di kartu order, harga sudah terpotong dan tertulis <b>Kupon …</b>. Kupon baru dianggap terpakai saat order <b>disetujui</b>; bila order ditolak atau dibatalkan, kuponnya bisa dipakai lagi selama masih berlaku.</li>
        <li>Lupa mengisi kode? Kartu order menampilkan catatan <b>member ini punya kupon</b>; klik <b>Pasang kupon</b>. Salah pasang: klik <b>Lepas kupon</b>.</li>
        <li>Kupon yang berakhir tanpa dipakai: klik <b>Kirim email kupon berakhir</b> (sekali per member). Untuk menyapa lewat WhatsApp, pakai tombol <b>Kabari</b> di baris kuponnya.</li></ol>
        <p>Kupon di detail member ada di kartu <b>Membership</b>; filter <b>Punya kupon</b> ada di daftar Membership. Hanya pemilik yang bisa mengubah atau menyelesaikan kampanye.</p>`)}
      ${q("Member lama (daftar ulang)", `<p>Member lama juga mengisi form order. Bila dulu memakai email lain, mereka mengisi kolom <b>Email lama</b>. Sistem menghitung sendiri apakah gratis atau harga penuh; harga daftar di kartu order sudah menyesuaikan.</p>`)}
      ${q("Pengingat masa habis", `<p>Email dikirim otomatis setiap pagi. Buka menu <b>Pengingat</b> dan klik <b>Kirim WhatsApp</b> untuk setiap member di daftar <b>Perlu WhatsApp</b>. Pesan sudah terisi, tinggal tekan kirim di WhatsApp.</p>`)}
      ${q("Akun dipinjamkan atau dijual", `<p>Tanda-tandanya: di Riwayat login ada peringatan <b>dipakai di banyak PC</b>. Konfirmasi dulu ke member. Bila terbukti melanggar, klik <b>Blokir member ini</b> dan tulis alasannya.</p>`)}
      ${q("Keuangan: mencatat pengeluaran dan pemasukan lain", `<p>Buka <b>Keuangan</b>, tekan <b>Pengeluaran</b> atau <b>Pemasukan</b>. Isi tanggal uang keluar/masuk, akun, kategori, dan jumlah. Foto nota boleh dilampirkan. Pemasukan dari order tercatat sendiri saat order disetujui, jadi tidak perlu dicatat lagi.</p>`)}
      ${q("Keuangan: biaya PayPal dan menarik saldo PayPal", `<p>Saat menyetujui order USD, isi <b>Potongan biaya</b> dengan biaya PayPal yang tertera di rincian transaksi PayPal. Saat saldo PayPal ditarik ke rekening, catat lewat <b>Pindah dana</b>: isi Dolar yang keluar dan Rupiah yang masuk. Pindah dana tidak dihitung sebagai omset atau pengeluaran.</p>`)}
      ${q("Keuangan: mencari selisih (rekonsiliasi)", `<ol>
        <li>Buka <b>Keuangan → Rekonsiliasi</b>, pilih akun dan bulan.</li>
        <li>Ketik <b>saldo nyata</b> pada hari terakhir bulan itu (dari mutasi rekening atau saldo PayPal).</li>
        <li>Bila selisih tidak 0, centang setiap baris yang cocok dengan mutasi. Baris yang belum dicentang dan kotak <b>Petunjuk</b> menunjukkan penyebab yang paling mungkin.</li>
        <li>Tambah transaksi yang terlewat atau betulkan yang salah. Bila sisa selisih tidak bisa dijelaskan, tekan <b>Catat sebagai penyesuaian</b> dan tulis alasannya.</li>
        <li>Tekan <b>Simpan rekonsiliasi</b>.</li></ol>`)}
      ${q("Keuangan: Tutup Bulan dan Rekap Omset", `<p>Mulai tanggal 1, buka <b>Keuangan → Rekap Omset</b> untuk bulan lalu. Pastikan semua akun sudah direkonsiliasi, isi kurs USD ke IDR (misalnya kurs tengah Bank Indonesia hari terakhir bulan itu), lalu tekan <b>Tutup Bulan</b>. Rekap dibekukan dan bisa diunduh sebagai PDF atau Excel. Transaksi bulan itu tidak bisa diubah lagi; kesalahan yang ditemukan kemudian dicatat sebagai koreksi di bulan berjalan.</p>`)}
      ${q("Keuangan: Tutup Buku akhir tahun", `<p>Setelah Desember ditutup, pemilik membuka <b>Keuangan → Tutup Buku</b>, memeriksa Laporan Tahunan, lalu menekan <b>Tutup Buku</b>. Saldo akhir tiap akun otomatis menjadi saldo awal tahun berikutnya.</p>`)}
      ${q("Keuangan: omset per lini (Membership dan Toolkit)", `<p><b>Ringkasan</b>, <b>Rekap Omset</b>, dan <b>Tutup Buku</b> memisahkan omset bersih <b>Membership</b> dan <b>Toolkit</b> (order dikurangi potongan biaya dan refund, menurut produknya). Pemasukan lain seperti sponsor tidak masuk lini mana pun. Tabel <b>Toolkit per produk</b> menunjukkan jumlah terjual tiap toolkit, dan baris <b>Diskon kupon</b> menunjukkan berapa omset yang diberikan sebagai potongan kupon. Semuanya ikut terunduh di PDF dan Excel.</p>`)}
      ${q("Sertifikat: menerbitkan dan mengirim", `<ol>
        <li>Buka <b>Sertifikat</b>, tekan <b>Terbitkan sertifikat</b>. Bisa juga dari <b>Tester Team</b> (Buat sertifikat), <b>Membership → Juara teraktif</b> (Beri sertifikat), atau detail member (Beri sertifikat): isiannya langsung terisi.</li>
        <li>Pilih template dan penerima. Penerima boleh member, klien toolkit, anggota tim, atau orang lain (kosongkan kolom cari, lalu isi nama dan email).</li>
        <li>Periksa nama, isian seperti peran atau periode, dan pratinjaunya. Teks bisa diubah khusus untuk sertifikat ini lewat <b>Ubah teks sertifikat ini</b>. Tekan <b>Terbitkan</b>; kodenya otomatis, misalnya <span class="mono">D04-TT-2026-001</span>.</li>
        <li>Di jendela sertifikat: <b>Kirim lewat Email</b> (PDF terlampir dan link cek), <b>Kirim lewat WhatsApp</b> (link untuk melihat dan mengunduh), atau <b>Unduh PNG/PDF</b>. Status <b>Terkirim</b> tercatat.</li>
        <li>QR di sertifikat membuka halaman cek keaslian. Email dan nomor WA penerima tidak pernah ditampilkan.</li>
        <li>Salah ketik: tekan <b>Ubah</b> (kode tetap). Sertifikat salah orang atau penerimanya melanggar: tekan <b>Cabut</b> dan tulis alasannya; halaman cek menampilkan <b>Dicabut</b>.</li></ol>`)}
      ${q("Sertifikat: mengatur template", `<p>Buka <b>Sertifikat → Template</b>. Setiap template punya kode (huruf di nomor sertifikat), warna (<b>Emas</b> untuk member, klien, dan umum; <b>Navy &amp; peach</b> untuk Tester Team), bahasa, judul, kalimat, dan paragraf.
        Pakai isian <b>{nama}</b>, <b>{tanggal}</b>, atau buat isian sendiri seperti <b>{peran}</b> dan <b>{periode}</b>; isian itu diketik saat menerbitkan. Mengubah template tidak mengubah sertifikat yang sudah terbit. Matikan <b>Dipakai</b> untuk menyembunyikan template lama.</p>`)}
      ${q("Login aplikasi toolkit", `<p>Aplikasi toolkit (misalnya PES Face Toolkit) login dengan email dan password yang sama dengan launcher, dan hanya terbuka bila orangnya punya toolkit itu. Satu akun aktif di satu PC per toolkit. Riwayatnya ada di detail orang, bagian <b>Aplikasi toolkit</b>. Versi aplikasi didaftarkan pemilik; di <b>Produk &amp; Harga → Login aplikasi toolkit</b> pemilik bisa mematikan versi lama.</p>`)}
      ${q("Muncul pesan error", `<p>Coba lagi sekali. Bila tetap muncul, ambil screenshot layarnya (di HP: tombol power + volume bawah; di laptop: <b>Windows + Shift + S</b>) dan kirim ke pemilik beserta waktu kejadiannya.</p>`)}
      ${q("Pasang panel di layar utama HP", `<p>Buka panel di Chrome HP, ketuk menu <b>⋮</b> di kanan atas, lalu pilih <b>Tambahkan ke layar utama</b> (atau <b>Instal aplikasi</b>). Ikon D04 Admin muncul di layar HP dan terbuka seperti aplikasi.</p>`)}
      ${q("Tema terang atau gelap", `<p>Ketuk ikon bulan/matahari di kanan atas, atau buka <b>Pengaturan → Tampilan</b>. Pilihan <b>Otomatis</b> mengikuti setelan HP.</p>`)}
    </div>`;
  };

  // ════════════════════════════════════════════════════════ dipakai keuangan.js
  window.D04 = {
    $, $$, esc, ic, money, parseMoney, fmtDay, fmtDate, fmtDateTime, todayWib, addDays, ago, debounce, BULAN, BULAN_PANJANG, TZ,
    db, toast, modal, confirmBox, moneyLooksOk, busy, head, go, pages, rerender, empty, canHover, S, setting, loadDash, changed,
    uploadImage, signedUrl, viewProof, openMember, productName, typeBadge, ORDER_TYPE, ApiError,
    current: () => current, isOwner: () => S.me?.role === "owner",
  };

  // ════════════════════════════════════════════════════════ klik global
  document.addEventListener("click", (e) => {
    const t = e.target;
    if (t.closest("[data-theme-toggle]")) { setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"); return; }
    const ts = t.closest("[data-theme-set]");
    if (ts) { setTheme(ts.dataset.themeSet); return; }
    if (t.closest("[data-more]")) { openMore(); return; }
    if (t.closest("[data-logout]")) { closeSheet(); signOut(); return; }
    const goEl = t.closest("[data-go]");
    if (goEl) {
      e.preventDefault();
      const to = goEl.dataset.go, i = to.indexOf("/"), n = i < 0 ? to : to.slice(0, i), a = i < 0 ? "" : to.slice(i + 1);
      if (n === "member" && a) memberQuery = "";
      go(n, a);
      return;
    }
    if (t.closest("[data-send-order-link]")) { sendOrderLink(t.closest("[data-send-order-link]").dataset.sendOrderLink); return; }
    const copyEl = t.closest("[data-copy]");
    if (copyEl) { copy(copyEl.dataset.copy); return; }
    const waEl = t.closest("[data-wa]");
    if (waEl) { e.stopPropagation(); openWa(waEl.dataset.wa, ""); return; }
    const pr = t.closest("[data-proof-path]");
    if (pr) { viewProof(pr.dataset.proofPath); return; }
    const ri = t.closest("[data-report-image]");
    if (ri) { viewProof(ri.dataset.reportImage, "Screenshot laporan"); return; }
    const ra = t.closest("[data-report-act]");
    if (ra) { e.preventDefault(); reportAct(Number(ra.dataset.id), ra.dataset.reportAct, ra); return; }
    const ask = t.closest("[data-ask-proof]");
    if (ask) { askProof(Number(ask.dataset.askProof), ask); return; }
    const att = t.closest("[data-attach-proof]");
    if (att) { attachProof(Number(att.dataset.attachProof), att); return; }
    const ap = t.closest("[data-approve]");
    if (ap) { approveOrder(Number(ap.dataset.approve), ap); return; }
    const cpOn = t.closest("[data-coupon-on]");
    if (cpOn) { setOrderCoupon(Number(cpOn.dataset.couponOn), cpOn.dataset.code, cpOn); return; }
    const cpOff = t.closest("[data-coupon-off]");
    if (cpOff) { setOrderCoupon(Number(cpOff.dataset.couponOff), null, cpOff); return; }
    const rj = t.closest("[data-reject]");
    if (rj) { rejectOrder(Number(rj.dataset.reject), rj); return; }
    const rd = t.closest("[data-reject-dupe]");
    if (rd) { rejectDupe(Number(rd.dataset.rejectDupe), rd.dataset.of, rd); return; }
    const co = t.closest("[data-cancel-order]");
    if (co) { e.stopPropagation(); cancelOrder(Number(co.dataset.cancelOrder), co); return; }
    const ro = t.closest("[data-reopen]");
    if (ro) { e.stopPropagation(); busy(ro, () => db.rpc("reopen_order", { p_order: Number(ro.dataset.reopen) })).then(() => { toast("Order dikembalikan ke Menunggu."); changed(); rerender(); }); return; }
    const mem = t.closest("[data-member]");
    if (mem && mem.tagName === "A" && mem.closest(".report")) { e.preventDefault(); openMember(mem.dataset.member); return; }
    if (mem && mem.dataset.member && mem.dataset.member !== "null" && !t.closest("button, a, input")) { openMember(mem.dataset.member); }
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$(".modal-back")) closeDrawer(); else if (e.key === "Escape") closeSheet(); });

  // ════════════════════════════════════════════════════════ masuk / keluar
  function signOut(message) {
    const token = session?.access_token;
    session = null; localStorage.removeItem(SKEY);
    if (token) fetch(`${BASE}/auth/v1/logout`, { method: "POST", headers: { apikey: KEY, Authorization: "Bearer " + token } }).catch(() => {});
    showLogin(message);
  }

  function showLogin(message) {
    $("#app").hidden = true; $("#login").hidden = false;
    $("#layer").innerHTML = "";
    const err = $("#login-error");
    err.hidden = !message; err.textContent = message || ""; err.classList.remove("ok");
    $("#pass-form").hidden = true; $("#login-form").hidden = false;
    $("#login-form [name=email]").focus();
  }

  // ════════════════════════════════════════════════════════ versi baru
  // BUILD sama dengan isi version.json dan ?v= di index.html; ketiganya diganti bersama setiap panel diperbarui.
  // Panel memeriksa version.json (tanpa cache) saat dibuka, saat kembali ke tab, dan tiap 10 menit.
  const BUILD = "2026-12-10a";
  let updateShown = false;
  async function checkVersion() {
    if (updateShown || document.hidden) return;
    try {
      const v = await fetch(`version.json?t=${Date.now()}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null));
      if (!v?.build || v.build === BUILD) return;
      updateShown = true;
      const bar = document.createElement("div");
      bar.className = "update-bar";
      bar.innerHTML = `<span>Versi baru panel tersedia.</span><button type="button" class="btn sm primary">Muat ulang</button>`;
      bar.querySelector("button").onclick = async (e) => {
        e.currentTarget.disabled = true; e.currentTarget.textContent = "Memuat…";
        // Ambil ulang halaman utama tanpa cache, supaya muat ulang memakai berkas versi baru.
        await fetch(location.pathname, { cache: "reload" }).catch(() => {});
        location.reload();
      };
      document.body.appendChild(bar);
    } catch { /* jaringan putus: coba lagi nanti */ }
  }
  setTimeout(checkVersion, 5000);
  setInterval(checkVersion, 10 * 60 * 1000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) checkVersion(); });

  async function start() {
    if (!BASE || !KEY) { showLogin("Panel belum dikonfigurasi (config.js)."); return; }
    if (!session) { showLogin(); return; }
    try {
      const isAdmin = await db.rpc("is_admin");
      if (!isAdmin) { signOut("Akun ini bukan akun admin."); return; }
      await loadBase();
    } catch (e) {
      if (!session) return;
      showLogin(e.message); return;
    }
    $("#login").hidden = true; $("#app").hidden = false;
    $$("[data-me-name]").forEach((el) => el.textContent = S.me.name);
    $$("[data-me-email]").forEach((el) => el.textContent = session.user.email);
    loadDash().catch(() => {});
    route();
  }

  $("#login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target).entries());
    const btn = e.target.querySelector("button");
    btn.disabled = true; btn.textContent = "Memeriksa…";
    try { await authToken("password", { email: f.email.trim(), password: f.password }); await start(); }
    catch (err) { showLogin(err.message); }
    finally { btn.disabled = false; btn.textContent = "Masuk"; }
  });

  // ════════════════════════════════════════════════════════ lupa / buat password
  // Link di email membawa admin kembali ke panel dengan sesi sementara (#...type=recovery),
  // lalu admin mengetik password barunya sendiri.
  const PANEL_URL = location.origin + location.pathname;

  function loginMessage(text, ok) {
    const err = $("#login-error");
    err.hidden = !text; err.textContent = text || ""; err.classList.toggle("ok", !!ok);
  }

  $("#forgot").onclick = async () => {
    const input = $("#login-form [name=email]");
    const email = input.value.trim();
    if (!email || !input.checkValidity()) { loginMessage("Isi email dulu di kolom Email, lalu klik link ini lagi."); input.focus(); return; }
    const btn = $("#forgot");
    btn.disabled = true;
    try {
      const res = await call(`${BASE}/auth/v1/recover?redirect_to=${encodeURIComponent(PANEL_URL)}`, {
        method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email }),
      });
      if (!res.ok) throw new ApiError(friendly(await res.json().catch(() => ({})), res.status));
      loginMessage(`Link untuk membuat password sudah dikirim ke ${email}. Buka email itu (cek juga folder Spam), lalu klik linknya.`, true);
    } catch (e) { loginMessage(e.message); }
    finally { btn.disabled = false; }
  };

  function showPassForm(message) {
    $("#login-form").hidden = true; $("#pass-form").hidden = false;
    $("#pass-email").textContent = session?.user?.email ? `Untuk akun ${session.user.email}` : "";
    const err = $("#pass-error");
    err.hidden = !message; err.textContent = message || "";
    $("#pass-form [name=password]").focus();
  }

  $("#pass-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target).entries());
    if (f.password.length < 10) { showPassForm("Password minimal 10 karakter."); return; }
    if (f.password !== f.password2) { showPassForm("Kedua password tidak sama. Ketik ulang."); return; }
    const btn = e.target.querySelector("button");
    btn.disabled = true; btn.textContent = "Menyimpan…";
    try {
      await request("/auth/v1/user", { method: "PUT", body: { password: f.password } });
      e.target.reset();
      $("#pass-form").hidden = true; $("#login-form").hidden = false;
      toast("Password tersimpan.");
      await start();
    } catch (err) {
      const m = /same|different/i.test(err.message) ? "Password baru tidak boleh sama dengan yang lama."
        : /weak|at least|characters/i.test(err.message) ? "Password terlalu lemah. Pakai minimal 8 karakter, campur huruf dan angka." : err.message;
      showPassForm(m);
    } finally { btn.disabled = false; btn.textContent = "Simpan password"; }
  });

  // Membaca hasil klik link email. Mengembalikan true bila admin harus membuat password dulu.
  async function readEmailLink() {
    const h = location.hash.slice(1);
    if (!/(^|&)(access_token|error)=/.test(h)) return false;
    const p = new URLSearchParams(h);
    history.replaceState(null, "", PANEL_URL);
    if (p.get("error")) {
      const expired = /expired|invalid/i.test(p.get("error_code") + " " + p.get("error_description"));
      $("#login").hidden = false; $("#app").hidden = true;
      loginMessage(expired ? "Link sudah kedaluwarsa atau sudah dipakai. Klik \"Lupa password\" untuk minta link baru." : "Link tidak bisa dipakai. Minta link baru.");
      return true;
    }
    if (p.get("type") !== "recovery" && p.get("type") !== "invite") return false;
    session = {
      access_token: p.get("access_token"), refresh_token: p.get("refresh_token"),
      expires_at: Number(p.get("expires_at")) || Math.floor(Date.now() / 1000) + Number(p.get("expires_in") || 3600),
      user: {},
    };
    try {
      const u = await request("/auth/v1/user");
      session.user = { id: u.id, email: u.email };
      localStorage.setItem(SKEY, JSON.stringify(session));
    } catch (e) { session = null; localStorage.removeItem(SKEY); $("#login").hidden = false; loginMessage(e.message); return true; }
    $("#app").hidden = true; $("#login").hidden = false;
    showPassForm();
    return true;
  }
  window.addEventListener("hashchange", () => { if (session && !$("#app").hidden) route(); });
  // Angka di menu diperbarui tiap 2 menit selama panel terbuka.
  setInterval(() => { if (session && !document.hidden && !$("#app").hidden) loadDash().catch(() => {}); }, 120_000);

  readEmailLink().then((handled) => { if (!handled) start(); });
})();
