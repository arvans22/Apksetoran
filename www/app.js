/* Rekap Setoran 3 Shift — versi tablet/Android (port dari aplikasi_setoran_v6.py) */
(function () {
"use strict";
const {BBM, BBM_COLOR, FIXED, MANUAL_START, EXTRA_DEFAULT_NAME, parse, num, rp, roundSel, labelNama} = Logic;

/* ================================================================ helper DOM */
function h(tag, props) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k === "style") e.style.cssText = v;
    else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), v);
    else if (v === true) e.setAttribute(k, "");
    else e.setAttribute(k, v);
  }
  for (const c of [].slice.call(arguments, 2).flat(Infinity)) {
    if (c == null || c === false) continue;
    e.append(c.nodeType ? c : document.createTextNode(c));
  }
  return e;
}
const btn = (text, cmd, kind, cls) => h("button", {class: "btn " + (kind || "") + " " + (cls || ""), type: "button", onclick: cmd, tabindex: "-1"}, text);
const setText = (el, t) => { if (el.textContent !== t) el.textContent = t; };
const pad2 = (n) => String(n).padStart(2, "0");
const today = () => { const d = new Date(); return pad2(d.getDate()) + "-" + pad2(d.getMonth() + 1) + "-" + d.getFullYear(); };
const nowStamp = () => { const d = new Date(); return pad2(d.getDate()) + "-" + pad2(d.getMonth() + 1) + "-" + d.getFullYear() + " " + pad2(d.getHours()) + ":" + pad2(d.getMinutes()) + ":" + pad2(d.getSeconds()); };
function parseDate(s) {
  const m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(String(s || "").trim());
  if (!m) return null;
  const d = +m[1], mo = +m[2], y = +m[3];
  const dt = new Date(y, mo - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
  return y + "-" + pad2(mo) + "-" + pad2(d);        // ISO
}
const isoToId = (iso) => iso.slice(8, 10) + "-" + iso.slice(5, 7) + "-" + iso.slice(0, 4);

/* isian uang: apa yang diketik tidak diubah; titik ribuan dipasang saat selesai (pindah kolom) */
function moneyInput(onChange, cls) {
  const e = h("input", {type: "text", inputmode: "numeric", autocomplete: "off", enterkeyhint: "next", class: "entry " + (cls || "")});
  e.addEventListener("input", () => {
    if (/[^0-9.]/.test(e.value)) e.value = e.value.replace(/[^0-9.]/g, "");
    onChange();
  });
  e.addEventListener("blur", () => {
    const n = parse(e.value), t = n ? num(n) : "";
    if (t !== e.value) { e.value = t; }
  });
  e.addEventListener("focus", () => keepVisible(e));
  return e;
}
const getMoney = (e) => parse(e.value);
const setMoney = (e, v) => { e.value = v ? num(v) : ""; };
function keepVisible(el) {
  if (!matchMedia("(pointer:coarse)").matches) return;
  setTimeout(() => { try { el.scrollIntoView({block: "center", behavior: "smooth"}); } catch (e) {} }, 350);
}
const toggleHas = (el, on) => el.classList.toggle("has", !!on);

/* ================================================================ penyimpanan (IndexedDB) */
const Store = (() => {
  let p = null;
  const open = () => p || (p = new Promise((res, rej) => {
    const r = indexedDB.open("rekap_setoran", 1);
    r.onupgradeneeded = () => { r.result.createObjectStore("setoran"); r.result.createObjectStore("kv"); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  async function run(store, mode, fn) {
    const d = await open();
    return new Promise((res, rej) => {
      const t = d.transaction(store, mode);
      const out = fn(t.objectStore(store));
      t.oncomplete = () => res(out && "result" in out ? out.result : undefined);
      t.onerror = t.onabort = () => rej(t.error);
    });
  }
  return {
    get: (s, k) => run(s, "readonly", (o) => o.get(k)),
    put: (s, k, v) => run(s, "readwrite", (o) => o.put(v, k)),
    del: (s, k) => run(s, "readwrite", (o) => o.delete(k)),
    async all(s) {
      const d = await open();
      return new Promise((res, rej) => {
        const t = d.transaction(s, "readonly"), o = t.objectStore(s);
        const ks = o.getAllKeys(), vs = o.getAll();
        t.oncomplete = () => res(ks.result.map((k, i) => [k, vs.result[i]]));
        t.onerror = () => rej(t.error);
      });
    },
  };
})();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

/* ================================================================ dialog */
const Dlg = {
  stack: [], skip: 0,
  open(box, cancel) {
    const ov = h("div", {class: "ov"}, box);
    ov.addEventListener("mousedown", (e) => { if (e.target === ov) this.cancelTop(); });
    document.body.append(ov);
    this.stack.push({ov, cancel});
    history.pushState({dlg: 1}, "");
    return ov;
  },
  close(ov, fromPop) {
    const i = this.stack.findIndex((s) => s.ov === ov);
    if (i < 0) return;
    this.stack.splice(i, 1);
    ov.remove();
    if (!fromPop) { this.skip++; history.back(); }
  },
  cancelTop(fromPop) {
    const s = this.stack[this.stack.length - 1];
    if (s) { this.close(s.ov, fromPop); s.cancel && s.cancel(); }
  },
  ask(title, msg, buttons) {            // buttons: [[teks, nilai, jenis]]
    return new Promise((resolve) => {
      let ov;
      const done = (v) => { this.close(ov); resolve(v); };
      const box = h("div", {class: "dlg msg"},
        h("div", {class: "dh"}, title), h("div", {class: "db"}, msg),
        h("div", {class: "df"}, buttons.map(([t, v, k]) => btn(t, () => done(v), k))));
      ov = this.open(box, () => resolve(false));
    });
  },
  confirm(title, msg) { return this.ask(title, msg, [["Tidak", false, "ghost"], ["Ya", true]]); },
  alert(title, msg) { return this.ask(title, msg, [["OK", true]]); },
};
window.addEventListener("popstate", () => {
  if (Dlg.skip > 0) { Dlg.skip--; return; }
  Dlg.cancelTop(true);
});

/* ================================================================ simpan file / bagikan */
async function saveFile(name, text, mime) {
  const Cap = window.Capacitor;
  if (Cap && Cap.isNativePlatform && Cap.isNativePlatform()) {
    try {
      const FS = Cap.registerPlugin("Filesystem"), Share = Cap.registerPlugin("Share");
      const r = await FS.writeFile({path: name, data: text, directory: "CACHE", encoding: "utf8"});
      await Share.share({title: name, url: r.uri, dialogTitle: "Simpan / bagikan " + name});
      return true;
    } catch (e) {
      if (/cancel/i.test(String(e && e.message || e))) return false;
      throw e;
    }
  }
  const a = h("a", {href: URL.createObjectURL(new Blob([text], {type: mime || "text/plain"})), download: name});
  document.body.append(a); a.click(); a.remove();
  return true;
}
function pickFiles(multiple) {
  return new Promise((resolve) => {
    const i = h("input", {type: "file", style: "position:fixed;left:-999px"});
    if (multiple) i.multiple = true;
    i.addEventListener("change", () => { resolve([...i.files]); i.remove(); });
    i.addEventListener("cancel", () => { resolve([]); i.remove(); });
    document.body.append(i); i.click();
  });
}
const readText = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsText(f); });
const readBuf = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsArrayBuffer(f); });

/* ================================================================ jembatan ke Aplikasi Setoran (setoran.db) */
let _sql = null;
const getSQL = () => _sql || (_sql = initSqlJs({wasmBinary: Uint8Array.from(atob(window.SQL_WASM_B64), (c) => c.charCodeAt(0)).buffer}));
const ImportDB = {
  info: null, db: null,
  async load() {
    if (this.info === null) this.info = (await Store.get("kv", "importdb")) || false;
    return this.info;
  },
  async handle() {
    const info = await this.load();
    if (!info) throw new Error("Database Aplikasi Setoran belum dipilih.\n\nKlik “Ganti Database…” lalu pilih file setoran.db.");
    if (!this.db) {
      const SQL = await getSQL();
      this.db = new SQL.Database(new Uint8Array(info.bytes));
    }
    return this.db;
  },
  async set(name, buf) {
    const SQL = await getSQL();
    const db = new SQL.Database(new Uint8Array(buf));
    try { db.exec("SELECT tanggal, shift, data FROM setoran LIMIT 1"); }
    catch (e) { db.close(); throw new Error("File ini bukan database Aplikasi Setoran (tabel “setoran” tidak ditemukan)."); }
    this.info = {name, bytes: buf, loaded: nowStamp()};
    this.db = db;
    await Store.put("kv", "importdb", this.info);
  },
  label() { return this.info ? "Database: " + this.info.name + "  (dimuat " + this.info.loaded + ")" : "Database: (belum dipilih)"; },
  async readRecords(d, shifts) {
    const db = await this.handle();
    const iso = d.iso, out = {};
    for (const sh of shifts) {
      const st = db.prepare("SELECT data, updated FROM setoran WHERE tanggal=? AND shift=?");
      st.bind([iso, sh]);
      out[sh] = st.step() ? (() => { const r = st.get(); return [Logic.normalize(JSON.parse(r[0])), r[1]]; })() : [null, ""];
      st.free();
    }
    return out;
  },
  async availableDates(limit) {
    try {
      const db = await this.handle();
      const r = db.exec("SELECT DISTINCT tanggal FROM setoran ORDER BY tanggal DESC LIMIT " + (limit || 6));
      return r.length ? r[0].values.map((v) => isoToId(v[0])) : [];
    } catch (e) { return []; }
  },
};

/* ================================================================ baris, kelompok, kolom tambahan */
class Line {
  constructor(group, bbm) {
    bbm = bbm || "-";
    this.group = group;
    const shift = group.shift;
    this.bar = h("div", {class: "bar", style: "background:" + BBM_COLOR[bbm]});
    this.sel = h("select", {class: "sel"}, BBM.map((b) => h("option", {value: b}, b)));
    this.sel.value = bbm;
    this.sel.addEventListener("change", () => { this.bar.style.background = BBM_COLOR[this.sel.value]; shift.schedule(); });
    this.entry = moneyInput(() => shift.schedule());
    this.entry.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); shift.focusNext(this.entry); } });
    this.rm = btn("✕", () => this.remove(), "x");
    this.el = h("div", {class: "line"}, this.bar, this.sel, this.entry, this.rm);
    group.linesEl.append(this.el);
  }
  get bbm() { return this.sel.value; }
  value() { return getMoney(this.entry); }
  clear() { this.sel.value = "-"; this.bar.style.background = BBM_COLOR["-"]; this.entry.value = ""; }
  remove() {
    const g = this.group;
    if (g.lines.length > 1) { g.lines.splice(g.lines.indexOf(this), 1); this.el.remove(); }
    else this.clear();
    g.shift.schedule();
  }
}

class Group {
  constructor(shift, host, name, fixed) {
    this.shift = shift; this.fixed = fixed; this.lines = []; this.nameEntry = null;
    this.linesEl = h("div");
    let left;
    if (fixed) {
      this.nameVal = name;
      left = h("div", {class: "left"}, h("div", {class: "gname"}, name));
    } else {
      this.nameEntry = h("input", {type: "text", class: "entry left", autocomplete: "off", autocapitalize: "characters", placeholder: ""});
      this.nameEntry.addEventListener("input", () => shift.schedule());
      this.nameEntry.addEventListener("focus", () => keepVisible(this.nameEntry));
      left = h("div", {class: "left"}, this.nameEntry, btn("Hapus", () => this.destroy(), "x"));
    }
    this.sub = h("div", {class: "sub-t"}, "–");
    this.el = h("div", {class: "group"}, left,
      h("div", {class: "mid"}, this.linesEl, btn("＋ Tambah BBM", () => this.addLine(), "link")), this.sub);
    host.append(this.el);
    this.addLine(false);
  }
  get name() { return this.fixed ? this.nameVal : this.nameEntry.value; }
  set name(v) { if (this.nameEntry) this.nameEntry.value = v; }
  addLine(focus) {
    const ln = new Line(this);
    this.lines.push(ln);
    if (focus !== false) ln.entry.focus();
    return ln;
  }
  total() { return this.lines.reduce((s, l) => s + l.value(), 0); }
  items() {
    const name = this.name.trim().toUpperCase() || "(TANPA NAMA)";
    return this.lines.filter((l) => l.value()).map((l) => [name, l.bbm, l.value()]);
  }
  visual() {
    const t = this.total();
    setText(this.sub, t ? num(t) : "–");
    this.sub.classList.toggle("has", !!t);
    this.el.classList.toggle("has", !!t);
    this.lines.forEach((l) => toggleHas(l.entry, l.value()));
  }
  clear() {
    this.lines.slice(1).forEach((l) => l.el.remove());
    this.lines = this.lines.slice(0, 1);
    this.lines[0].clear();
  }
  setLines(lines) {
    this.clear();
    lines.forEach((ld, i) => {
      const ln = i === 0 ? this.lines[0] : this.addLine(false);
      let b = ld.bbm || "-"; if (!BBM.includes(b)) b = "-";
      ln.sel.value = b; ln.bar.style.background = BBM_COLOR[b];
      setMoney(ln.entry, parse(ld.amt));
    });
  }
  destroy() {
    this.shift.groups.splice(this.shift.groups.indexOf(this), 1);
    this.el.remove();
    this.shift.schedule();
  }
}

class ExtraLine {
  constructor(shift, host) {
    this.shift = shift;
    this.ket = h("input", {type: "text", class: "entry left k", autocomplete: "off", autocapitalize: "characters"});
    this.amt = moneyInput(() => shift.schedule(), "a");
    this.ket.addEventListener("input", () => shift.schedule());
    this.ket.addEventListener("focus", () => keepVisible(this.ket));
    this.el = h("div", {class: "xl"}, this.ket, this.amt, btn("✕", () => this.remove(), "x"));
    host.append(this.el);
  }
  value() { return getMoney(this.amt); }
  remove() {
    if (this.shift.extras.length > 1) { this.shift.extras.splice(this.shift.extras.indexOf(this), 1); this.el.remove(); }
    else { this.ket.value = ""; this.amt.value = ""; }
    this.shift.schedule();
  }
}

/* ================================================================ halaman shift */
class ShiftPage {
  constructor(app, nomor) {
    this.app = app; this.nomor = nomor; this.groups = []; this.extras = []; this._job = null;
    this.badge = h("div", {class: "badge"}, "BELUM DIISI");
    const el = this.el = h("section", {class: "page shift"});
    el.append(
      h("div", {class: "hdr"}, h("div", {class: "title"}, "Shift " + nomor),
        btn("⇩  Ambil dari Aplikasi Setoran", () => app.openImport(nomor), "ghost"), this.badge),
      h("div", {class: "sub"}, "Isi total setoran, uang cash, lalu isi kotak-kotaknya: Point + Cash + Selisih = Setoran."));

    // kartu ringkasan
    this.eSetoran = moneyInput(() => this.schedule());
    this.eCash = moneyInput(() => this.schedule());
    this.lblCash = h("div", {class: "small"}, " ");
    this.lblJumlah = h("div", {class: "big"}, "Rp 0");
    this.lblDetail = h("div", {class: "small"}, " ");
    this.lblSelisih = h("div", {class: "big"}, "Rp 0");
    this.lblInfo = h("div", {class: "small"}, " ");
    const card = (t, ...kids) => h("div", {class: "card"}, h("div", {class: "ct"}, t), kids);
    el.append(h("div", {class: "cards"},
      card("TOTAL SETORAN", h("div", {class: "box"}, h("span", {class: "rp"}, "Rp"), this.eSetoran)),
      card("UANG CASH", h("div", {class: "box s"}, h("span", {class: "rp"}, "Rp"), this.eCash), this.lblCash),
      card("JUMLAH KOTAK + CASH", this.lblJumlah, this.lblDetail),
      card("SELISIH (DIBULATKAN)", this.lblSelisih, this.lblInfo)));
    this.progBar = h("div");
    this.prog = h("div", {class: "prog"}, this.progBar);
    el.append(this.prog);

    el.append(h("div", {class: "colhead"}, h("div", {}, "NAMA"), h("div", {}, "JENIS BBM   ·   NOMINAL (Rp)"), h("div", {}, "SUBTOTAL")));

    // daftar
    this.scroll = h("div", {class: "scroll"});
    el.append(this.scroll);
    FIXED.forEach((n) => this.groups.push(new Group(this, this.scroll, n, true)));
    this.manualHost = h("div");
    this.scroll.append(h("div", {class: "gap"}, "ISI MANUAL (nama bebas)"), this.manualHost,
      h("div", {style: "padding:4px 2px 0"}, btn("＋  Tambah Baris Manual", () => this.addManual())));
    for (let i = 0; i < MANUAL_START; i++) this.addManual(false);

    // kolom opsional
    this.extraHost = h("div", {class: "rows"});
    this.scroll.append(h("div", {class: "extra"},
      h("h3", {}, "KEKURANGAN SETORAN / PENAMBAH  (OPSIONAL)"),
      h("p", {}, "Nominal di sini DITAMBAHKAN (+) ke total setoran: Setoran + Kekurangan = Jumlah Kotak. Kosongkan jika tidak ada."),
      this.extraHost, btn("＋ Tambah Baris", () => this.extras.push(new ExtraLine(this, this.extraHost)), "link")));
    this.extras.push(new ExtraLine(this, this.extraHost));

    el.append(h("div", {class: "bottom"},
      btn("＋ Tambah Kotak Manual", () => this.addManual()),
      btn("Reset Shift Ini", () => this.reset(), "ghost"),
      h("span", {class: "tip"}, "Tip: tombol “Next” / Enter pindah ke nominal berikutnya")));
  }

  addManual(focus) {
    const g = new Group(this, this.manualHost, "", false);
    this.groups.push(g);
    if (focus !== false) { g.nameEntry.focus(); setTimeout(() => g.el.scrollIntoView({block: "nearest"}), 50); }
  }
  focusNext(entry) {
    const ents = this.groups.flatMap((g) => g.lines.map((l) => l.entry));
    const i = ents.indexOf(entry);
    if (i >= 0 && i + 1 < ents.length) ents[i + 1].focus(); else entry.blur();
  }
  schedule() {
    clearTimeout(this._job);
    this._job = setTimeout(() => this.refresh(), 200);
  }

  // --- data
  items() { return this.groups.flatMap((g) => g.items()); }
  totalSetoran() { return getMoney(this.eSetoran); }
  jumlahPoint() { return this.groups.reduce((s, g) => s + g.total(), 0); }
  cashValue() { return getMoney(this.eCash); }
  jumlahKotak() { return this.jumlahPoint() + this.cashValue(); }
  jumlahExtra() { return this.extras.reduce((s, e) => s + e.value(), 0); }
  jumlah() { return this.jumlahKotak() + this.jumlahExtra(); }
  selisih() { return this.totalSetoran() + this.jumlahExtra() - this.jumlahKotak(); }
  selisihAwal() { return this.jumlahKotak() - this.totalSetoran(); }
  selisihBulat() { return this.hasData() ? roundSel(this.selisihAwal()) : 0; }
  isPas() { return this.totalSetoran() > 0 && roundSel(this.selisih()) === 0; }
  hasData() { return this.totalSetoran() > 0 || this.jumlah() > 0; }

  refresh() {
    this._job = null;
    this.groups.forEach((g) => g.visual());
    const tot = this.totalSetoran(), kotak = this.jumlahKotak(), extra = this.jumlahExtra();
    const target = tot + extra, sel = target - kotak;
    setText(this.lblJumlah, rp(kotak));
    const poin = this.jumlahPoint(), cash = this.cashValue();
    setText(this.lblDetail, "Point " + num(poin) + "  +  Cash " + num(cash));
    setText(this.lblCash, extra ? "Setoran " + num(tot) + "  +  Kekurangan " + num(extra) + "  =  " + num(target)
      : "Point + Cash + Selisih = Setoran");
    toggleHas(this.eCash, cash);
    const selR = roundSel(sel), awal = kotak - tot;
    const ket = "Selisih awal " + rp(awal) + "  →  uang " + rp(roundSel(awal));
    let color, text, style, val, info;
    const sc = (t, c) => { setText(this.lblSelisih, t); this.lblSelisih.style.color = c; };
    if (!this.hasData()) {
      color = "var(--muted)"; text = "BELUM DIISI"; style = ""; val = 0; info = " ";
      sc("Rp 0", "var(--text)");
    } else if (selR === 0) {
      color = "var(--green)"; text = "✔  PAS"; style = ""; val = 100;
      info = (sel ? "Sisa " + rp(sel) + " dibulatkan jadi Rp 0\n" : "Jumlah sama dengan setoran\n") + ket;
      sc("Rp 0", "var(--green)");
    } else if (selR > 0) {
      color = "var(--red)"; text = "KURANG " + rp(selR); style = "warn";
      val = target ? Math.min(kotak / target * 100, 100) : 0;
      info = "Setoran (+ kekurangan) lebih besar dari jumlah kotak\n" + ket;
      sc(rp(selR), "var(--red)");
    } else {
      color = "var(--red)"; text = "LEBIH " + rp(-selR); style = "bad"; val = 100;
      info = "Jumlah kotak melebihi setoran (+ kekurangan)\n" + ket;
      sc(rp(-selR), "var(--red)");
    }
    setText(this.lblInfo, info);
    setText(this.badge, text); this.badge.style.background = color;
    this.prog.className = "prog " + style;
    this.progBar.style.width = val + "%";
    this.app.onChange();
  }

  async reset() {
    if (await Dlg.confirm("Reset", "Hapus semua isian Shift " + this.nomor + "?")) this.clearAll();
  }
  clearAll(blankManual, refresh) {
    if (blankManual === undefined) blankManual = true;
    if (refresh === undefined) refresh = true;
    this.eSetoran.value = ""; this.eCash.value = "";
    for (const g of [...this.groups]) {
      if (g.fixed) g.clear();
      else { g.el.remove(); this.groups.splice(this.groups.indexOf(g), 1); }
    }
    if (blankManual) for (let i = 0; i < MANUAL_START; i++) this.addManual(false);
    this.extras.slice(1).forEach((e) => e.el.remove());
    this.extras = this.extras.slice(0, 1);
    this.extras[0].ket.value = ""; this.extras[0].amt.value = "";
    if (refresh) this.refresh();
  }

  // --- simpan / muat
  toDict() {
    const groups = [];
    for (const g of this.groups) {
      const lines = g.lines.filter((l) => l.value()).map((l) => ({bbm: l.bbm, amt: l.value()}));
      if (lines.length || (!g.fixed && g.name.trim())) groups.push({name: g.name, fixed: g.fixed, lines});
    }
    const extras = this.extras.filter((e) => e.value() || e.ket.value.trim())
      .map((e) => ({ket: e.ket.value, amt: e.value()}));
    return {setoran: this.totalSetoran(), cash: this.cashValue(), groups, extras};
  }
  load(d) {
    this.clearAll(false, false);
    setMoney(this.eSetoran, parse(d.setoran)); setMoney(this.eCash, parse(d.cash));
    const fixed = {};
    this.groups.filter((g) => g.fixed).forEach((g) => { fixed[g.name] = g; });
    for (const gd of d.groups || []) {
      let g;
      if (gd.fixed && fixed[gd.name]) g = fixed[gd.name];
      else { this.addManual(false); g = this.groups[this.groups.length - 1]; g.name = gd.name || ""; }
      g.setLines(gd.lines || []);
    }
    const manual = this.groups.filter((g) => !g.fixed).length;
    for (let i = 0; i < Math.max(0, MANUAL_START - manual); i++) this.addManual(false);
    (d.extras || []).forEach((ed, i) => {
      if (i > 0) this.extras.push(new ExtraLine(this, this.extraHost));
      const e = this.extras[i];
      e.ket.value = ed.ket || ""; setMoney(e.amt, parse(ed.amt));
    });
    this.refresh();
  }
}

/* ================================================================ rekap global */
class RekapPage {
  constructor(app) {
    this.app = app;
    const el = this.el = h("section", {class: "page"});
    this.banner = h("div", {class: "banner"}, "");
    el.append(h("div", {class: "hdr"}, h("div", {class: "title"}, "Rekap Global")),
      h("div", {class: "sub"}, "Urutan: D/O → EDC → MY PERTAMINA → PT … → isian manual. Nama + BBM yang sama dijumlahkan dari Shift 1, 2, 3."),
      this.banner);
    this.vals = [];
    const cards = h("div", {class: "cards5"});
    ["TOTAL SETORAN HARIAN · SHIFT 1", "TOTAL SETORAN HARIAN · SHIFT 2", "TOTAL SETORAN HARIAN · SHIFT 3",
      "SELISIH (UANG YANG ADA)", "SETORAN − SEMUA POINT"].forEach((t) => {
      const v = h("div", {class: "v"}, "Rp 0");
      this.vals.push(v);
      cards.append(h("div", {class: "card"}, h("div", {class: "ct"}, t), v));
    });
    el.append(cards);
    this.tbody = h("tbody");
    this.tablewrap = h("div", {class: "tablewrap"},
      h("table", {}, h("thead", {}, h("tr", {}, h("th", {}, "NAMA"), h("th", {class: "e", style: "width:220px"}, "TOTAL"))), this.tbody));
    el.append(this.tablewrap);
    this.pl = {};
    const panel = h("div", {class: "panel"}, h("div", {class: "line2"}));
    [["global", "TOTAL SETORAN − SEMUA POINT", "var(--red)"], ["selisih", "SELISIH (UANG YANG ADA)", "var(--accent)"],
      ["extra", "KEKURANGAN SETORAN DIINPUT", "var(--amber)"]].forEach(([k, t, c]) => {
      const v = h("span", {}, "Rp 0");
      const r = h("div", {class: "pr", style: "color:" + c}, h("span", {}, t), v);
      this.pl[k] = [r, v]; panel.append(r);
    });
    this.pl.extra[0].style.display = "none";
    this.cek = h("div", {class: "cek"}, "");
    panel.append(this.cek);
    el.append(panel, h("div", {class: "bottom", style: "justify-content:flex-end"},
      btn("⬇  Export ke CSV (Excel)", () => this.export())));
  }

  build() {
    const data = new Map(), manual = new Map(), used = new Map();
    this.app.shifts.forEach((sh, i) => {
      for (const [nama, bbm, n] of sh.items()) {
        const k = nama + "\u0000" + bbm;
        data.set(k, (data.get(k) || 0) + n);
        if (!used.has(k)) used.set(k, new Set());
        used.get(k).add(i);
        if (!FIXED.includes(nama) && !manual.has(nama)) manual.set(nama, manual.size);
      }
    });
    const key = (k) => {
      const [nama, bbm] = k.split("\u0000");
      const pos = FIXED.includes(nama) ? FIXED.indexOf(nama) : FIXED.length + manual.get(nama);
      return [pos, BBM.includes(bbm) ? BBM.indexOf(bbm) : 99];
    };
    this._merged = new Set([...used].filter(([, s]) => s.size > 1).map(([k]) => k));
    return [...data].sort((a, b) => { const x = key(a[0]), y = key(b[0]); return (x[0] - y[0]) || (x[1] - y[1]); })
      .map(([k, v]) => { const [nama, bbm] = k.split("\u0000"); return [[nama, bbm], v, k]; });
  }

  figures() {
    const shifts = this.app.shifts;
    const setoranI = shifts.map((s) => s.totalSetoran());
    const uangI = shifts.map((s) => s.cashValue() - s.selisihBulat());
    const totalSetoran = setoranI.reduce((a, b) => a + b, 0);
    const totalPoint = shifts.reduce((a, s) => a + s.jumlahPoint(), 0);
    const hasil = totalSetoran - totalPoint;
    const uang = uangI.reduce((a, b) => a + b, 0);
    const beda = hasil - uang;
    const n = shifts.filter((s) => s.hasData()).length;
    const match = n ? Math.abs(beda) <= 500 * n : false;
    return {setoranI, uangI, setoran: totalSetoran, point: totalPoint, hasil, uang, beda, n, match,
      extra: shifts.reduce((a, s) => a + s.jumlahExtra(), 0)};
  }

  refresh() {
    const rows = this.build(), f = this.figures();
    this.tbody.replaceChildren();
    this.tbody.append(h("tr", {class: "combo"}, h("td", {}, "TOTAL SETORAN HARIAN (SHIFT 1+2+3)"), h("td", {class: "e"}, num(f.setoran))));
    rows.forEach(([[nama, bbm], v, k], n) => {
      const tr = h("tr", {class: (n % 2 ? "odd" : "even") + (this._merged.has(k) ? " merged" : "")},
        h("td", {style: bbm !== "-" ? "color:" + BBM_COLOR[bbm] : ""}, labelNama(nama, bbm)),
        h("td", {class: "e", style: bbm !== "-" ? "color:" + BBM_COLOR[bbm] : ""}, num(v)));
      this.tbody.append(tr);
    });
    setText(this.pl.global[1], rp(Math.abs(f.hasil)));
    setText(this.pl.selisih[1], rp(Math.abs(f.uang)));
    if (f.extra) { setText(this.pl.extra[1], rp(f.extra)); this.pl.extra[0].style.display = ""; }
    else this.pl.extra[0].style.display = "none";
    if (f.n) {
      setText(this.cek, (f.match ? "✔ COCOK" : "✘ TIDAK COCOK") + "  —  SELISIHNYA " + rp(Math.abs(f.beda)));
      this.cek.style.color = f.match ? "var(--green)" : "var(--red)";
    } else { setText(this.cek, ""); }
    this.app.shifts.forEach((s, i) => {
      setText(this.vals[i], rp(f.setoranI[i]));
      this.vals[i].style.color = s.isPas() ? "var(--green)" : "var(--red)";
    });
    setText(this.vals[3], rp(Math.abs(f.uang))); this.vals[3].style.color = "var(--accent)";
    setText(this.vals[4], rp(Math.abs(f.hasil))); this.vals[4].style.color = "var(--red)";
    const belum = this.app.shifts.map((s, i) => [s, i + 1]).filter(([s]) => !s.isPas()).map(([, i]) => i);
    if (belum.length) { setText(this.banner, "✘  Shift " + belum.join(", ") + " belum PAS"); this.banner.style.background = "var(--red)"; }
    else if (f.match) { setText(this.banner, "✔  COCOK — setoran dikurangi semua point sama dengan selisih (uang yang ada)"); this.banner.style.background = "var(--green)"; }
    else { setText(this.banner, "✘  TIDAK COCOK — selisihnya " + rp(Math.abs(f.beda))); this.banner.style.background = "var(--red)"; }
  }

  async export() {
    const q = (x) => { x = String(x); return /[;"\r\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
    const line = (a) => a.map(q).join(";");
    const fg = this.figures(), L = [];
    L.push(line(["Nama", "Total"]));
    L.push(line(["TOTAL SETORAN HARIAN (SHIFT 1+2+3)", fg.setoran]));
    for (const [[nama, bbm], v] of this.build()) L.push(line([labelNama(nama, bbm), v]));
    L.push("");
    L.push(line(["TOTAL SETORAN - SEMUA POINT", Math.abs(fg.hasil)]));
    L.push(line(["SELISIH (UANG YANG ADA)", Math.abs(fg.uang)]));
    L.push(line([fg.match ? "COCOK" : "TIDAK COCOK, SELISIHNYA", Math.abs(fg.beda)]));
    L.push("");
    this.app.shifts.forEach((s, i) => L.push(line(["Shift " + (i + 1), s.totalSetoran(), "Cash", s.cashValue(), "Uang ada", fg.uangI[i], s.isPas() ? "PAS" : "BELUM PAS"])));
    try {
      const ok = await saveFile("rekap_setoran.csv", "\uFEFF" + L.join("\r\n") + "\r\n", "text/csv");
      if (ok) this.app.flash("✔ CSV siap disimpan / dibagikan");
    } catch (e) { Dlg.alert("Export", "Gagal menyimpan:\n" + e); }
  }
}

/* ================================================================ data tersimpan */
class SavedPage {
  constructor(app) {
    this.app = app; this.selected = null;
    const el = this.el = h("section", {class: "page"});
    el.append(h("div", {class: "hdr"}, h("div", {class: "title"}, "Data Tersimpan")),
      h("div", {class: "sub"}, "Klik 2x pada baris (atau tombol Buka) untuk memuat kembali datanya."));
    this.tbody = h("tbody");
    const th = (t, c) => h("th", {class: c || ""}, t);
    this.tablewrap = h("div", {class: "tablewrap"}, h("table", {},
      h("thead", {}, h("tr", {}, th("TANGGAL"), th("SHIFT 1", "e"), th("SHIFT 2", "e"), th("SHIFT 3", "e"),
        th("TOTAL SETORAN", "e"), th("STATUS", "c"), th("DISIMPAN"))), this.tbody));
    this.empty = h("div", {class: "empty"}, "Belum ada data tersimpan.\nKlik “Simpan Data”.");
    el.append(this.tablewrap, this.empty,
      h("div", {class: "bottom"}, btn("📂  Buka Data", () => this.openSelected()),
        btn("Hapus", () => this.deleteSelected(), "ghost"),
        h("span", {style: "flex:1"}),
        btn("⬆  Pulihkan Backup", () => this.restore(), "ghost"), btn("⬇  Backup Semua Data", () => this.backup(), "ghost")));
  }
  async refresh() {
    const rows = (await Store.all("setoran")).sort((a, b) => (a[0] < b[0] ? 1 : -1));
    this.tbody.replaceChildren();
    rows.forEach(([iso, d], n) => {
      const sums = (d.shifts || []).map(Logic.shiftSummary);
      while (sums.length < 3) sums.push([0, false]);
      const pas = sums.slice(0, 3).filter((s) => s[1]).length;
      const tr = h("tr", {class: "clickable " + (n % 2 ? "odd" : "even") + (pas === 3 ? " ok" : " bad") + (iso === this.selected ? " sel" : "")},
        h("td", {}, isoToId(iso)), sums.slice(0, 3).map((s) => h("td", {class: "e"}, rp(s[0]))),
        h("td", {class: "e"}, rp(sums.slice(0, 3).reduce((a, s) => a + s[0], 0))),
        h("td", {class: "c"}, pas === 3 ? "✔ SEMUA PAS" : pas + "/3 PAS"), h("td", {}, d.disimpan || ""));
      tr.addEventListener("click", () => { this.selected = iso; [...this.tbody.children].forEach((x) => x.classList.remove("sel")); tr.classList.add("sel"); });
      tr.addEventListener("dblclick", () => { this.selected = iso; this.openSelected(); });
      this.tbody.append(tr);
    });
    this.empty.style.display = rows.length ? "none" : "";
    if (!rows.some((r) => r[0] === this.selected)) this.selected = null;
  }
  openSelected() {
    if (!this.selected) { Dlg.alert("Buka Data", "Pilih dulu data yang mau dibuka."); return; }
    this.app.loadFile(this.selected);
  }
  async deleteSelected() {
    const iso = this.selected; if (!iso) return;
    if (await Dlg.confirm("Hapus", "Hapus data tanggal " + isoToId(iso) + "? Tidak bisa dikembalikan.")) {
      await Store.del("setoran", iso); this.selected = null; this.refresh();
    }
  }
  async backup() {
    const all = await Store.all("setoran");
    if (!all.length) { Dlg.alert("Backup", "Belum ada data tersimpan untuk dibackup."); return; }
    const pkg = {app: "rekap-setoran", versi: 1, dibuat: nowStamp(), items: all.map(([iso, data]) => ({iso, data}))};
    const name = "backup_rekap_setoran_" + new Date().toISOString().slice(0, 10) + ".json";
    try { if (await saveFile(name, JSON.stringify(pkg), "application/json")) this.app.flash("✔ Backup siap disimpan / dibagikan"); }
    catch (e) { Dlg.alert("Backup", "Gagal:\n" + e); }
  }
  async restore() {
    const files = await pickFiles(true);
    if (!files.length) return;
    const found = [];
    for (const f of files) {
      try {
        const j = JSON.parse(await readText(f));
        if (Array.isArray(j.items)) j.items.forEach((it) => it && it.iso && it.data && found.push([it.iso, it.data]));
        else if (Array.isArray(j.shifts)) {          // file setoran_YYYY-MM-DD.json dari aplikasi desktop
          const m = /(\d{4}-\d{2}-\d{2})/.exec(f.name);
          const iso = (m && m[1]) || parseDate(j.tanggal);
          if (iso) found.push([iso, j]);
        }
      } catch (e) { /* lewati file tak valid */ }
    }
    if (!found.length) { Dlg.alert("Pulihkan", "Tidak ada data yang bisa dibaca dari file yang dipilih."); return; }
    const exist = (await Store.all("setoran")).map((r) => r[0]);
    const timpa = found.filter(([iso]) => exist.includes(iso)).length;
    if (!(await Dlg.confirm("Pulihkan data", found.length + " tanggal akan dipulihkan" +
      (timpa ? " (" + timpa + " menimpa data yang sudah ada)" : "") + ".\nLanjutkan?"))) return;
    for (const [iso, d] of found) await Store.put("setoran", iso, d);
    this.app.flash("✔ " + found.length + " tanggal dipulihkan");
    this.refresh();
  }
}

/* ================================================================ dialog ambil data */
class ImportDialog {
  constructor(app, preselect) {
    this.app = app; this._job = null;
    this.tgl = h("input", {type: "text", inputmode: "numeric", class: "entry datein", value: app.tanggal.value, autocomplete: "off"});
    const chk = (t, on, cb) => { const i = h("input", {type: "checkbox"}); i.checked = on; i.addEventListener("change", cb); return [h("label", {class: "ck"}, i, t), i]; };
    const sched = () => this.schedule();
    this.shiftC = [0, 1, 2].map((i) => chk("Shift " + (i + 1), preselect == null || preselect === i + 1, sched));
    this.pompaC = [0, 1, 2, 3].map((i) => chk("P" + (i + 1), true, sched));
    this.cashC = chk("Masukkan SETORAN CASH ke kotak “UANG CASH” di tiap shift", true, sched);
    this.mode = "none";
    this.lblDb = h("div", {class: "dbl"}, "");
    this.preview = h("div", {class: "pre"}, "");
    const card = (t, ...k) => h("div", {class: "card"}, h("div", {class: "ct"}, t), k);
    const radios = [["none", "Jangan diubah (saya ketik sendiri)"], ["setoran", "Isi dari TOTAL SETORAN  (Cash + Settlement semua P)"],
      ["laporan", "Isi dari LAPORAN HARIAN semua P"]].map(([v, t]) => {
      const i = h("input", {type: "radio", name: "tm", value: v}); i.checked = v === "none";
      i.addEventListener("change", () => { this.mode = v; this.schedule(); });
      return h("label", {class: "ck"}, i, t);
    });
    this.tgl.addEventListener("input", () => { fmtDateInput(this.tgl); this.schedule(); });
    const box = h("div", {class: "dlg"},
      h("div", {class: "dh"}, "Ambil dari Aplikasi Setoran"),
      h("div", {class: "ds"}, "Isian kotak diisi otomatis, dan tetap bisa diubah manual sesudahnya."),
      h("div", {class: "db"},
        card("TANGGAL DATA  (DD-MM-YYYY)", this.tgl, this.lblDb, btn("Ganti Database…", () => this.pickDb(), "link")),
        card("SHIFT YANG DIAMBIL  (Shift 1 → Shift 1, dst.)", h("div", {class: "row"}, this.shiftC.map((c) => c[0])), this.preview),
        card("PILIH POMPA / POINT  (P1 – P4 dijumlahkan)", h("div", {class: "row"}, this.pompaC.map((c) => c[0]))),
        card("OPSI", h("div", {class: "opt"}, this.cashC[0], h("b", {}, "Total Setoran shift:"), radios))),
      h("div", {class: "df"}, btn("Batal", () => this.cancel(), "ghost"), btn("⇩  Ambil Data", () => this.doImport())));
    this.ov = Dlg.open(box, () => {});
    this.refresh();
  }
  cancel() { Dlg.close(this.ov); }
  schedule() { clearTimeout(this._job); this._job = setTimeout(() => this.refresh(), 300); }
  async pickDb() {
    const f = (await pickFiles(false))[0];
    if (!f) return;
    try { await ImportDB.set(f.name, await readBuf(f)); }
    catch (e) { Dlg.alert("Database", String(e.message || e)); }
    this.refresh();
  }
  options() {
    return {shifts: this.shiftC.map((c, i) => c[1].checked ? i + 1 : 0).filter(Boolean),
      pompa: this.pompaC.map((c, i) => c[1].checked ? i : -1).filter((i) => i >= 0)};
  }
  date() { const iso = parseDate(this.tgl.value); return iso ? {iso} : null; }
  async refresh() {
    this._job = null;
    await ImportDB.load();
    setText(this.lblDb, ImportDB.label());
    const set = (t, c) => { setText(this.preview, t); this.preview.style.color = c || "var(--text)"; };
    const d = this.date(), {shifts, pompa} = this.options();
    if (!d) return set("Format tanggal harus DD-MM-YYYY.", "var(--red)");
    if (!shifts.length) return set("Pilih minimal satu shift.", "var(--muted)");
    let recs;
    try { recs = await ImportDB.readRecords(d, shifts); } catch (e) { return set(String(e.message || e), "var(--red)"); }
    const lines = [];
    for (const sh of shifts) {
      const [rec, upd] = recs[sh];
      if (!rec) lines.push("✘ Shift " + sh + ": tidak ada data pada tanggal ini");
      else {
        const [, info] = Logic.convertRecord(rec, pompa, this.cashC[1].checked, this.mode);
        lines.push("✔ Shift " + sh + ": " + info.kotak + " isian · Settlement " + rp(info.settlement) + " · Cash " + rp(info.cash) +
          "\n      Total setoran " + rp(info.total_setoran) + " · Laporan harian " + rp(info.laporan) + "  (disimpan " + upd + ")");
      }
    }
    if (shifts.every((sh) => !recs[sh][0])) {
      const ada = await ImportDB.availableDates();
      if (ada.length) lines.push("Tanggal yang ada di Aplikasi Setoran: " + ada.join(", "));
    }
    set(lines.join("\n"));
  }
  async doImport() {
    const d = this.date();
    if (!d) return Dlg.alert("Tanggal", "Format tanggal harus DD-MM-YYYY.");
    const {shifts, pompa} = this.options();
    if (!shifts.length || !pompa.length) return Dlg.alert("Ambil data", "Pilih minimal satu shift dan satu pompa.");
    if (await this.app.importNow(d, shifts, pompa, this.cashC[1].checked, this.mode)) this.cancel();
  }
}
function fmtDateInput(e) {              // 04122026 -> 04-12-2026 (hanya bila murni angka)
  const v = e.value;
  if (/^\d+$/.test(v) && v.length > 2) {
    const d = v.slice(0, 8);
    e.value = d.slice(0, 2) + "-" + d.slice(2, 4) + (d.length > 4 ? "-" + d.slice(4) : "");
  }
}

/* ================================================================ aplikasi */
class App {
  constructor(root) {
    this.root = root; this.current = "s1"; this._flash = null; this._auto = null;
    this.tanggal = h("input", {type: "text", inputmode: "numeric", class: "entry", value: today(), autocomplete: "off", maxlength: "10"});
    this.tanggal.addEventListener("input", () => { fmtDateInput(this.tanggal); this.queueAutosave(); });

    this.nav = {}; this.dots = [];
    const navs = h("div", {class: "navs"});
    const mkNav = (key, text, dot) => {
      const d = h("span", {class: "dot"}, "●");
      const it = h("div", {class: "nav-item", onclick: () => this.show(key)}, h("span", {class: "lbl"}, text), dot ? d : null);
      if (dot) this.dots.push(d);
      this.nav[key] = it; navs.append(it);
    };
    [1, 2, 3].forEach((i) => mkNav("s" + i, "Shift " + i, true));
    mkNav("rekap", "Rekap Global", false); mkNav("saved", "Data Tersimpan", false);

    this.flashEl = h("div", {class: "flash"});
    this.summary = h("div", {class: "summary"});
    const side = h("aside", {class: "side"},
      h("div", {class: "brand"}, "⛽  REKAP SETORAN"), h("div", {class: "brand-sub"}, "3 Shift · SPBU"),
      navs, h("div", {class: "sep"}), h("div", {class: "datelbl"}, "TANGGAL DATA  (DD-MM-YYYY)"),
      h("div", {class: "tools"}, this.tanggal,
        btn("💾  Simpan Data", () => this.save(), "", "first"),
        btn("＋  Data Baru", () => this.newData(), "ghost"),
        btn("⇩  Ambil Data Setoran", () => this.openImport(null), "ghost")),
      this.flashEl, this.summary);

    this.shifts = [1, 2, 3].map((i) => new ShiftPage(this, i));
    this.rekap = new RekapPage(this);
    this.saved = new SavedPage(this);
    this.pages = {s1: this.shifts[0], s2: this.shifts[1], s3: this.shifts[2], rekap: this.rekap, saved: this.saved};
    const content = h("main", {class: "content"}, Object.values(this.pages).map((p) => p.el));
    root.append(side, content);

    document.addEventListener("visibilitychange", () => { if (document.hidden) this.autosave(); });
    window.addEventListener("pagehide", () => this.autosave());
    this.show("s1"); this.onChange();
    this.restoreAutosave().then(() => setTimeout(() => this.offerAutoImport(), 700));
    setInterval(() => this.autosave(), 30000);
  }

  show(key) {
    this.current = key;
    Object.entries(this.pages).forEach(([k, p]) => p.el.classList.toggle("on", k === key));
    Object.entries(this.nav).forEach(([k, el]) => el.classList.toggle("on", k === key));
    if (key === "rekap") this.rekap.refresh(); else if (key === "saved") this.saved.refresh();
  }
  onChange() {
    this.dots.forEach((d, i) => { const s = this.shifts[i]; d.style.color = s.isPas() ? "var(--green)" : (s.hasData() ? "var(--red)" : "var(--muted)"); });
    const ok = this.shifts.filter((s) => s.isPas()).length, total = this.shifts.reduce((a, s) => a + s.totalSetoran(), 0);
    setText(this.summary, "Shift PAS : " + ok + " / 3\nTotal setoran :\n" + rp(total));
    if (this.current === "rekap") this.rekap.refresh();
    this.queueAutosave();
  }
  flash(text) {
    this.flashEl.textContent = text;
    clearTimeout(this._flash);
    this._flash = setTimeout(() => { this.flashEl.textContent = ""; }, 5000);
  }
  hasData() { return this.shifts.some((s) => s.hasData()); }
  tanggalIso() { return parseDate(this.tanggal.value); }
  snapshot() { return {versi: 4, tanggal: this.tanggal.value.trim(), disimpan: nowStamp(), shifts: this.shifts.map((s) => s.toDict())}; }

  async save() {
    const iso = this.tanggalIso();
    if (!iso) return Dlg.alert("Tanggal", "Format tanggal harus DD-MM-YYYY.\nContoh: 04-12-2026");
    try {
      if (await Store.get("setoran", iso) && !(await Dlg.confirm("Timpa data?",
        "Data tanggal " + this.tanggal.value + " sudah pernah disimpan.\nTimpa dengan data sekarang?"))) return;
      await Store.put("setoran", iso, this.snapshot());
    } catch (e) { return Dlg.alert("Simpan", "Gagal menyimpan:\n" + e); }
    const belum = this.shifts.map((s, i) => [s, i + 1]).filter(([s]) => !s.isPas()).map(([, i]) => i);
    let msg = "✔ Tersimpan " + nowStamp().slice(11);
    if (belum.length) msg += "\n(Shift " + belum.join(", ") + " belum PAS)";
    this.flash(msg);
    if (this.current === "saved") this.saved.refresh();
  }
  async loadFile(iso) {
    if (this.hasData() && !(await Dlg.confirm("Buka data", "Data yang sedang diisi akan diganti.\nLanjutkan?"))) return;
    try { this.apply(await Store.get("setoran", iso)); }
    catch (e) { return Dlg.alert("Buka data", "Gagal membuka:\n" + e); }
    this.show("s1"); this.flash("✔ Data dimuat");
  }
  apply(data) {
    this.tanggal.value = data.tanggal || today();
    const sh = data.shifts || [];
    this.shifts.forEach((s, i) => s.load(sh[i] || {}));
  }
  async newData() {
    if (this.hasData() && !(await Dlg.confirm("Data baru", "Semua isian akan dikosongkan.\nPastikan sudah disimpan. Lanjutkan?"))) return;
    this.shifts.forEach((s) => s.clearAll());
    this.tanggal.value = today();
    this.show("s1");
  }
  queueAutosave() { clearTimeout(this._auto); this._auto = setTimeout(() => this.autosave(), 1000); }
  async autosave() {
    clearTimeout(this._auto);
    try {
      if (this.hasData()) await Store.put("kv", "autosave", this.snapshot());
      else await Store.del("kv", "autosave");
    } catch (e) { /* abaikan */ }
  }
  async restoreAutosave() {
    try {
      const d = await Store.get("kv", "autosave");
      if (d) { this.apply(d); this.flash("↺ Data terakhir dipulihkan otomatis"); }
    } catch (e) { /* abaikan */ }
  }

  // --- hubungan dengan Aplikasi Setoran
  openImport(pre) { new ImportDialog(this, pre); }
  async importNow(d, shifts, pompa, cash, mode) {
    let recs;
    try { recs = await ImportDB.readRecords(d, shifts); }
    catch (e) { await Dlg.alert("Ambil data", String(e.message || e)); return false; }
    const found = shifts.filter((sh) => recs[sh][0]), missing = shifts.filter((sh) => !recs[sh][0]);
    if (!found.length) { await Dlg.alert("Ambil data", "Tidak ada data pada tanggal " + isoToId(d.iso) + " untuk shift yang dipilih."); return false; }
    const ada = found.filter((sh) => this.shifts[sh - 1].hasData());
    if (ada.length && !(await Dlg.confirm("Ganti isian?", "Shift " + ada.join(", ") +
      " sudah ada isiannya.\nIsian lama akan diganti data dari Aplikasi Setoran. Lanjutkan?"))) return false;
    for (const sh of found) {
      const [data] = Logic.convertRecord(recs[sh][0], pompa, cash, mode);
      const page = this.shifts[sh - 1];
      if (mode === "none") data.setoran = page.totalSetoran();
      page.load(data);
    }
    this.tanggal.value = isoToId(d.iso);
    this.show("s" + found[0]);
    let msg = "✔ Data diambil: Shift " + found.join(", ");
    if (missing.length) msg += "\n(Shift " + missing.join(", ") + " tidak ada data)";
    this.flash(msg);
    return true;
  }
  async offerAutoImport() {
    if (this.hasData()) return;
    try { if (!(await ImportDB.load())) return; } catch (e) { return; }
    const iso = parseDate(today());
    let recs;
    try { recs = await ImportDB.readRecords({iso}, [1, 2, 3]); } catch (e) { return; }
    const found = [1, 2, 3].filter((sh) => recs[sh][0]);
    if (found.length && await Dlg.confirm("Aplikasi Setoran", "Ditemukan data hari ini (" + today() + ") untuk Shift " +
      found.join(", ") + " di Aplikasi Setoran.\n\nAmbil otomatis ke kotak-kotak di sini?"))
      this.importNow({iso}, found, [0, 1, 2, 3], true, "none");
  }
}

window.APP = new App(document.getElementById("app"));
window.__test = {Store, ImportDB, Dlg};
})();
