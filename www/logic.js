/* Mesin hitung Rekap Setoran — port langsung dari logic.py + fungsi di aplikasi_setoran_v6.py */
(function (root) {
  "use strict";

  // ---------------- konfigurasi aplikasi Rekap
  const BBM = ["-", "92", "Turbo", "Pertamina Dex", "Dexlite", "Solar"];
  const BBM_COLOR = {"-": "#94a3b8", "92": "#2563eb", "Turbo": "#9333ea",
    "Pertamina Dex": "#d97706", "Dexlite": "#0d9488", "Solar": "#0369a1"};
  const BBM_SHORT = {"-": "", "92": "92", "Turbo": "TURBO", "Pertamina Dex": "P.DEX",
    "Dexlite": "DEX", "Solar": "SOLAR"};
  const FIXED = ["D/O", "EDC BRI", "EDC MANDIRI", "MY PERTAMINA", "PT LEO",
    "PT TRIPATRA", "PT PDSI", "PT TIP", "PT TGI", "PT LERINDO",
    "YAYASAN MUTIARA", "CV ABADI JAYA"];
  const MANUAL_START = 3;
  const EXTRA_DEFAULT_NAME = "KEKURANGAN SETORAN";
  const FUEL_MAP = {"": "-", "92": "92", "TURBO": "Turbo", "DEXLITE": "Dexlite", "SOLAR": "Solar"};
  const CH_RENAME = {"D/0": "D/O", "BRI": "EDC BRI", "MANDIRI": "EDC MANDIRI", "MUTIARA": "YAYASAN MUTIARA"};

  // ---------------- konfigurasi Aplikasi Setoran (logic.py)
  const CHANNELS = ["D/0", "BRI", "MANDIRI", "MY PERTAMINA", "PT LEO", "PT TRIPATRA",
    "PT PDSI", "PT TIP", "PT TGI", "PT LERINDO", "MUTIARA", "CV ABADI JAYA", "LAINNYA"];
  const SUMMARY_ORDER = [[0, "D/0"], [2, "EDC MANDIRI"], [1, "EDC BRI"], [3, "MY PERTAMINA"],
    [4, "PT LEO"], [5, "PT TRIPATRA"], [6, "PT PDSI"], [7, "PT TIP"], [8, "PT TGI"],
    [9, "PT LERINDO"], [10, "MUTIARA"], [11, "CV ABADI"], [12, "LAINNYA"]];
  const N_BLOCKS = 4, N_ROWS = 10, N_COLS = CHANNELS.length;
  const PT_CHANNELS = new Set(["PT LEO", "PT TRIPATRA", "PT PDSI", "PT TIP", "PT TGI", "PT LERINDO"]);
  const NO_FUEL = new Set(["D/0", "BRI", "MANDIRI", "MY PERTAMINA", "LAINNYA"]);
  const FUEL_DEFAULT_PT = {"PT TIP": "TURBO"};
  const FUEL_ORDER = ["", "92", "TURBO", "DEXLITE", "SOLAR"];
  const LAINNYA_COL = CHANNELS.indexOf("LAINNYA");

  // ---------------- helper
  function parse(text) {
    const d = String(text == null ? "" : text).replace(/\D/g, "");
    return d ? parseInt(d, 10) : 0;
  }
  function num(n) { return String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "."); }
  function rp(n) { return (n < 0 ? "-" : "") + "Rp " + num(Math.abs(n)); }
  function roundSel(n, unit) {
    unit = unit || 1000;
    const sign = n < 0 ? -1 : 1;
    return (sign * Math.floor((Math.abs(n) + unit / 2) / unit) * unit) || 0;
  }
  const excelRound1000 = (x) => roundSel(x, 1000);
  function labelNama(nama, bbm) {
    const k = bbm in BBM_SHORT ? BBM_SHORT[bbm] : String(bbm).toUpperCase();
    return k ? nama + " (" + k + ")" : nama;
  }

  // ---------------- jenis BBM (logic.py)
  function fuelOptions(block, col) {
    const name = CHANNELS[col];
    if (NO_FUEL.has(name)) return [];
    if (block === 0) return PT_CHANNELS.has(name) ? ["92", "TURBO"] : [];
    return name === "MUTIARA" ? ["DEXLITE", "SOLAR"] : ["DEXLITE"];
  }
  function defaultFuel(block, col) {
    const opts = fuelOptions(block, col);
    if (!opts.length) return "";
    if (block === 0) {
      const want = FUEL_DEFAULT_PT[CHANNELS[col]];
      if (want && opts.includes(want)) return want;
    }
    return opts[0];
  }
  function effectiveFuel(block, col, stored) {
    return fuelOptions(block, col).includes(stored) ? stored : defaultFuel(block, col);
  }
  function gridGet(grid, r, c, dflt) {
    if (dflt === undefined) dflt = "";
    try { const v = grid[r][c]; return v == null ? dflt : v; } catch (e) { return dflt; }
  }

  // ---------------- data kosong & perhitungan
  function emptyRecord() {
    const mk = (v) => Array.from({length: N_ROWS}, () => Array(N_COLS).fill(v));
    return {total: 0, total_global: 0,
      blocks: Array.from({length: N_BLOCKS}, () => ({laporan: 0, cash: 0, rows: mk(0), fuel: mk(""), note: mk("")}))};
  }

  function collectDetail(bi, b, detail) {
    for (let r = 0; r < N_ROWS; r++) for (let c = 0; c < N_COLS; c++) {
      const v = b.rows[r][c];
      if (!v) continue;
      const f = effectiveFuel(bi, c, gridGet(b.fuel, r, c));
      const n = c === LAINNYA_COL ? String(gridGet(b.note, r, c)).trim() : "";
      const key = c + "|" + f;
      let g = detail.get(key);
      if (!g) { g = {c: c, f: f, amount: 0, items: []}; detail.set(key, g); }
      if (n) { g.items.push({note: n, amount: v}); continue; }
      g.amount += v;
    }
  }
  function orderedDetail(detail) {
    const pos = {};
    SUMMARY_ORDER.forEach(([ci], i) => { pos[ci] = i; });
    const idx = (f) => { const i = FUEL_ORDER.indexOf(f); return i < 0 ? 99 : i; };
    const arr = [...detail.values()].sort((a, b) =>
      ((a.c in pos ? pos[a.c] : 99) - (b.c in pos ? pos[b.c] : 99)) || (idx(a.f) - idx(b.f)));
    return arr.filter((g) => g.amount || g.items.length).map((g) => [g.c, g.f, g.amount, g.items]);
  }
  function calculate(rec) {
    const out = {blocks: []};
    const chSum = Array(N_COLS).fill(0);
    let minusTotal = 0;
    const detail = new Map();
    rec.blocks.forEach((b, bi) => {
      const colTot = Array.from({length: N_COLS}, (_, c) => b.rows.reduce((s, r) => s + r[c], 0));
      const appTotal = colTot.reduce((a, x) => a + x, 0);
      const totalSetoran = appTotal + b.cash;
      const minus = excelRound1000(b.laporan - totalSetoran);
      out.blocks.push({col_totals: colTot, app_total: appTotal, total_setoran: totalSetoran,
        minus: minus, setoran_akhir: totalSetoran + minus});
      for (let c = 0; c < N_COLS; c++) chSum[c] += colTot[c];
      collectDetail(bi, b, detail);
      minusTotal += minus;
    });
    const t20 = excelRound1000(rec.total - chSum.reduce((a, x) => a + x, 0));
    const tera = rec.total_global + minusTotal - t20;
    Object.assign(out, {channel_sums: chSum, channel_detail: orderedDetail(detail),
      cash_total: t20, minus_total: minusTotal, tera: tera,
      global_akhir: rec.total_global - tera, total_akhir: rec.total_global - tera + minusTotal});
    return out;
  }
  function normalize(rec) {
    const base = emptyRecord();
    base.total = parseInt(rec.total || 0, 10) || 0;
    base.total_global = parseInt(rec.total_global || 0, 10) || 0;
    (rec.blocks || []).slice(0, N_BLOCKS).forEach((b, i) => {
      base.blocks[i].laporan = parseInt(b.laporan || 0, 10) || 0;
      base.blocks[i].cash = parseInt(b.cash || 0, 10) || 0;
      (b.rows || []).slice(0, N_ROWS).forEach((row, r) => {
        row.slice(0, N_COLS).forEach((v, c) => { base.blocks[i].rows[r][c] = parseInt(v || 0, 10) || 0; });
      });
      for (let r = 0; r < N_ROWS; r++) for (let c = 0; c < N_COLS; c++) {
        base.blocks[i].fuel[r][c] = String(gridGet(b.fuel, r, c));
        if (c === LAINNYA_COL) base.blocks[i].note[r][c] = String(gridGet(b.note, r, c));
      }
    });
    return base;
  }

  // ---------------- konversi Aplikasi Setoran -> 1 shift Rekap
  function convertRecord(rec, pompa, cash, totalMode) {
    pompa = pompa || [0, 1, 2, 3];
    if (cash === undefined) cash = true;
    totalMode = totalMode || "none";
    const sub = JSON.parse(JSON.stringify(rec));
    const blank = emptyRecord().blocks[0];
    for (let i = 0; i < N_BLOCKS; i++) if (!pompa.includes(i)) sub.blocks[i] = JSON.parse(JSON.stringify(blank));
    const calc = calculate(sub);
    const groups = new Map();
    const add = (name, bbm, amt) => {
      if (amt > 0) {
        if (!groups.has(name)) groups.set(name, new Map());
        const g = groups.get(name);
        g.set(bbm, (g.get(bbm) || 0) + amt);
      }
    };
    for (const [col, fuel, amount, items] of calc.channel_detail) {
      const ch = CHANNELS[col];
      if (ch === "LAINNYA") {
        add("LAINNYA", "-", amount);
        for (const it of items) add((it.note || "LAINNYA").trim().toUpperCase(), "-", it.amount);
      } else {
        add(CH_RENAME[ch] || ch, FUEL_MAP[fuel] || "-", amount);
      }
    }
    const cashTotal = sub.blocks.reduce((s, b) => s + b.cash, 0);
    const laporan = sub.blocks.reduce((s, b) => s + b.laporan, 0);
    const totalSetoran = calc.blocks.reduce((s, b) => s + b.total_setoran, 0);
    const setoran = ({setoran: totalSetoran, laporan: laporan})[totalMode] || 0;
    const data = {setoran: setoran, extras: [], cash: cash ? cashTotal : 0,
      groups: [...groups].map(([n, lines]) => ({name: n, fixed: FIXED.includes(n),
        lines: [...lines].map(([b, a]) => ({bbm: b, amt: a}))}))};
    const info = {kotak: data.groups.reduce((s, g) => s + g.lines.length, 0),
      settlement: calc.blocks.reduce((s, b) => s + b.app_total, 0),
      cash: cashTotal, laporan: laporan, total_setoran: totalSetoran};
    return [data, info];
  }

  function shiftSummary(sd) {
    const tot = parse(sd.setoran);
    let kotak = 0;
    for (const g of sd.groups || []) for (const l of g.lines || []) kotak += parse(l.amt);
    kotak += parse(sd.cash);
    let extra = 0;
    for (const e of sd.extras || []) extra += parse(e.amt);
    return [tot, tot > 0 && roundSel(tot + extra - kotak) === 0];
  }

  const API = {BBM, BBM_COLOR, BBM_SHORT, FIXED, MANUAL_START, EXTRA_DEFAULT_NAME, CHANNELS, N_BLOCKS,
    parse, num, rp, roundSel, labelNama, emptyRecord, calculate, normalize, convertRecord, shiftSummary};
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  else root.Logic = API;
})(typeof window !== "undefined" ? window : globalThis);
