const FUKKM_URL = "https://pharmacy.moh.gov.my/en/apps/fukkm";
const QUEST3_URL = "https://quest3plus.bpfk.gov.my/pmo2/index.php";

const state = {
  products: [],
  contractsList: [],
  contractByMal: new Map(),
  contractByName: [],
  bluebookList: [],
  expandedIds: new Set(),
  query: "",
  cat: "ALL"
};

const els = {
  searchInput: document.getElementById("searchInput"),
  clearBtn: document.getElementById("clearBtn"),
  catFilterGroup: document.getElementById("catFilterGroup"),
  statusBanner: document.getElementById("statusBanner"),
  statusTitle: document.getElementById("statusTitle"),
  statusDesc: document.getElementById("statusDesc"),
  resultsList: document.getElementById("resultsList"),
  importContractBtn: document.getElementById("importContractBtn"),
  contractFileInput: document.getElementById("contractFileInput"),
  contractPill: document.getElementById("contractPill"),
  bbPill: document.getElementById("bbPill")
};

function normalizeQueryAliases(q) {
  const s = String(q || "").trim().toLowerCase();
  if (!s) return "";
  if (s === "secuki" || s.startsWith("secuki")) return "secukinumab";
  return s;
}

function normKey(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function cleanCompanyOnly(mfrStr) {
  const raw = String(mfrStr || "").trim();
  if (!raw) return "";
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const cleaned = lines.map((line) => {
    const idx = line.lastIndexOf(",");
    if (idx > 0) {
      const tail = line.slice(idx + 1).trim().toLowerCase();
      const knownCountries = [
        "malaysia", "india", "germany", "france", "united states", "usa",
        "china", "slovenia", "italy", "spain", "united kingdom", "uk",
        "thailand", "indonesia", "canada", "switzerland", "sweden",
        "austria", "greece", "cyprus", "denmark", "romania", "belgium"
      ];
      if (knownCountries.includes(tail)) {
        return line.slice(0, idx).trim();
      }
    }
    return line;
  });
  return cleaned.join(" • ");
}

function isLocalManufacturer(mfrStr, countryStr) {
  const hay = `${mfrStr || ""} ${countryStr || ""}`.toLowerCase();
  if (!hay.trim()) return false;
  return hay.includes("malaysia") || hay.includes("sdn. bhd") || hay.includes("sdn bhd") || hay.includes("berhad");
}

function resolveOriginFromExcel(excelMatches) {
  return Array.isArray(excelMatches) && excelMatches.length > 0 ? "Local" : "Import";
}

function getExcelMatchesForContract(c) {
  const cMalNorm = c._malNorm || normKey(c.mal);
  const itemWords = String(c.item || c.brand || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 5);
  const primaryWord = itemWords[0] || "";
  const secondaryWord = itemWords[1] || "";

  return state.products.filter((p) => {
    const malMatch =
      cMalNorm &&
      cMalNorm.length >= 7 &&
      p._malNorm &&
      (p._malNorm === cMalNorm || p._malNorm.startsWith(cMalNorm) || cMalNorm.startsWith(p._malNorm));
    if (malMatch) return true;

    const hay = p._nameHay || "";
    if (!primaryWord) return false;
    if (secondaryWord) {
      return hay.includes(primaryWord) && hay.includes(secondaryWord);
    }
    return hay.includes(primaryWord);
  });
}

function toSimpleIndication(indicationStr) {
  const raw = String(indicationStr || "").trim();
  if (!raw) return "Not available";
  const firstSentence = raw.split(/(?<=[.!?])\s+/)[0] || raw;
  return firstSentence.length > 130 ? firstSentence.slice(0, 127).trim() + "..." : firstSentence;
}

function classifyContractOrApplStatus(c) {
  if (!c) return "None";
  const isAppl = Boolean(c.id && String(c.id).toUpperCase().startsWith("APPL")) ||
    String(c.applCategory || "").trim().length > 0 ||
    String(c.kodProduk || "").trim().length > 0 ||
    String(c.status || "").toUpperCase().includes("APPL");
  const hasContract = Boolean(c.contractNo && !String(c.contractNo).toLowerCase().includes("appl"));
  if (isAppl && hasContract) return "APPL / Contract";
  if (isAppl) return "APPL";
  return "Contract";
}

function indexContracts(list) {
  const malMap = new Map();
  const nameArr = [];
  const cleanList = [];

  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    const item = row.item || row.nama || row.jenama || "";
    const mal = row.mal || row.regNo || "";
    const entry = {
      _uid: row.id ? String(row.id) : `CONTRACT-${i + 1}`,
      id: row.id || "",
      item,
      itemAlt: row.itemAlt || "",
      brand: row.brand || row.jenama || "",
      mal,
      kodProduk: row.kodProduk || "",
      kodLama: row.kodLama || "",
      packaging: row.packaging || "",
      sku: row.sku || "",
      moq: row.moq || "",
      priceRm: row.priceRm || "",
      country: row.country || "",
      applCategory: row.applCategory || "",
      statusCode: row.statusCode || "",
      supplyDate: row.supplyDate || "",
      notes: row.notes || "",
      contractNo: row.contractNo || "",
      contractStart: row.contractStart || "",
      contractEnd: row.contractEnd || "",
      status: row.status || "ACTIVE",
      supplier: row.supplier || "",
      manufacturer: row.manufacturer || "",
      fukkmGroup: row.fukkmGroup || "",
      risk: row.risk || ""
    };
    if (!item && !mal) continue;
    cleanList.push(entry);

    if (mal) {
      malMap.set(normKey(mal), entry);
      const baseMal = normKey(mal).slice(0, 12);
      if (baseMal) malMap.set(baseMal, entry);
    }
    if (item) {
      nameArr.push({ key: item.toLowerCase(), entry });
    }
  }

  state.contractsList = cleanList;
  state.contractByMal = malMap;
  state.contractByName = nameArr;
  els.contractPill.textContent = `Contracts & APPL: ${cleanList.length} records loaded`;
  els.contractPill.className = "pill ok";
}

function parseCsvLine(line) {
  const result = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

function handleContractImport(file) {
  const reader = new FileReader();
  reader.onload = (e) => {
    const text = String(e.target.result || "");
    if (file.name.toLowerCase().endsWith(".json")) {
      try {
        const arr = JSON.parse(text);
        if (Array.isArray(arr)) {
          liveState.imported = arr;
          rebuildContractsFromLive();
        }
      } catch {
        alert("Invalid JSON file.");
      }
      return;
    }
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 2) return;
    const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().trim());
    const rows = lines.slice(1).map((line) => {
      const vals = parseCsvLine(line);
      const r = {};
      headers.forEach((h, idx) => { r[h] = vals[idx] || ""; });
      return {
        item: r["item"] || r["nama ubat di dalam phis"] || r["jenama"] || "",
        brand: r["jenama"] || "",
        mal: r["no. pendaftaran produk"] || r["no. pendaftaran"] || "",
        contractNo: r["no kontrak"] || "",
        contractStart: r["kontrak mula"] || r["kontrak mula "] || "",
        contractEnd: r["kontrak tamat"] || "",
        status: r["status kontrak semasa"] || r["status pembaharuan (indikator warna)"] || "ACTIVE",
        supplier: r["pembekal"] || "",
        manufacturer: r["buatan/ pengilang"] || "",
        fukkmGroup: r["fukkm system/group"] || r["status pool"] || "",
        risk: r["risiko jurang bekalan (semakan)"] || ""
      };
    });
    liveState.imported = rows;
    rebuildContractsFromLive();
  };
  reader.readAsText(file);
}

function isApplRecord(c) {
  if (!c) return false;
  return (
    String(c._uid || "").toUpperCase().startsWith("APPL") ||
    String(c.id || "").toUpperCase().startsWith("APPL") ||
    String(c.applCategory || "").trim().length > 0 ||
    String(c.kodProduk || "").trim().length > 0 ||
    String(c.status || "").toUpperCase().includes("APPL")
  );
}

function findAllContractsForItem(item) {
  const matches = [];
  const seen = new Set();
  const rawMal = normKey(item.malNo || item.regNo);
  const malCandidates = new Set();
  if (rawMal) {
    malCandidates.add(rawMal);
    if (rawMal.length >= 12) malCandidates.add(rawMal.slice(0, 12));
    if (/^mal\d+[a-z]+$/i.test(rawMal)) {
      malCandidates.add(rawMal.replace(/[a-z]+$/i, ""));
    }
  }

  for (const c of state.contractsList) {
    const cMal = c._malNorm || normKey(c.mal);
    const malHit = cMal && Array.from(malCandidates).some((m) => m.length >= 7 && (cMal === m || cMal.startsWith(m) || m.startsWith(cMal)));
    if (malHit && !seen.has(c._uid)) {
      seen.add(c._uid);
      matches.push(c);
    }
  }

  const titleClean = String(item.title || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ");
  const subClean = String(item.subtitle || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ");
  const GENERIC_WORDS = new Set(["tablet", "tablets", "capsule", "capsules", "injection", "solution", "syrup", "cream", "ointment", "suspension", "powder", "film", "coated", "sterile", "oral", "eye", "drops", "infusion"]);
  const subWords = subClean.split(/\s+/).filter((w) => w.length >= 5 && !GENERIC_WORDS.has(w));
  const primaryActive = subWords[0] || "";

  if (primaryActive) {
    for (const c of state.contractsList) {
      if (seen.has(c._uid)) continue;
      const cItem = String(c.item || "").toLowerCase();
      const cBrand = String(c.brand || "").toLowerCase();
      if (cItem.includes(primaryActive) || cBrand.includes(primaryActive) || titleClean.includes(primaryActive)) {
        const secondaryHit = subWords.slice(1, 3).some((w) => cItem.includes(w) || cBrand.includes(w));
        if (secondaryHit || cItem.startsWith(primaryActive)) {
          seen.add(c._uid);
          matches.push(c);
        }
      }
    }
  }

  return matches;
}

function findContractForItem(item) {
  const all = findAllContractsForItem(item);
  return all[0] || null;
}

function findBluebookByText(textStr) {
  const hay = String(textStr || "").toLowerCase();
  const words = hay.split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
  const genericSingleKeys = new Set(["injection", "tablet", "capsule", "syrup", "cream", "ointment", "solution", "spray", "gel", "lotion"]);
  for (const bb of state.bluebookList) {
    const k = String(bb.drugKey || "").toLowerCase().trim();
    if (!k || k.length < 4) continue;
    if (k.includes(" ")) {
      if (hay.includes(k)) return bb;
    } else if (!genericSingleKeys.has(k) && (words.includes(k) || words.some((w) => w.startsWith(k) && w.length - k.length <= 4))) {
      return bb;
    }
  }
  return null;
}

function prepareSearchIndex() {
  for (let i = 0; i < state.products.length; i++) {
    const p = state.products[i];
    p._uid = p.id ? String(p.id) : `PROD-${i + 1}`;
    p._malNorm = normKey(p.malNo || p.regNo);
    p._nameHay = `${p.title || ""} ${p.subtitle || ""}`.toLowerCase();
    p._search = [p.title, p.subtitle, p.manufacturer, p.address, p.holder, p.regNo, p.cat].join(" ").toLowerCase();
  }
  for (const c of state.contractsList) {
    c._malNorm = normKey(c.mal);
    c._search = [
      c.id,
      c.item,
      c.itemAlt,
      c.brand,
      c.mal,
      c.kodProduk,
      c.kodLama,
      c.contractNo,
      c.contractStart,
      c.contractEnd,
      c.supplier,
      c.manufacturer,
      c.country,
      c.supplyDate,
      c.applCategory,
      c.statusCode,
      c.packaging,
      c.sku,
      c.priceRm,
      c.fukkmGroup,
      c.status,
      c.risk,
      c.notes
    ].join(" ").toLowerCase();
  }
}


// ===================================================================
// Live Google Sheets Sync (v38)
//  - Tab KONTRAK : header dicari automatik, nama produk = kolum "Item"
//  - Tab APPL    : header di baris 7, nama produk = kolum "Deskripsi Produk"
//  - Setiap tab ditarik berasingan; kalau satu gagal, yang lain tetap dipakai
//  - Semua sebab kegagalan dipaparkan (bukan mesej generik)
// ===================================================================
const LIVE_CONFIG_KEY = "med_search_live_sheets_v38";
const LIVE_DEFAULTS = {
  sheetId: "165i_ArBwBG43MFFrzEuCbDTY4L1dn5TcyilHJKkusTA",
  kontrakGid: "0",
  kontrakName: "Kontrak",
  applGid: "1092789583",
  applName: "APPL",
  autoRefreshMs: 60000
};
const APPL_HEADER_ROW = 7; // baris 7 (1-based) = index 6

const liveState = { KONTRAK: [], APPL: [], imported: [], timer: null, busy: false };

function getLiveConfig() {
  const params = new URLSearchParams(window.location.search);
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(LIVE_CONFIG_KEY) || "{}"); } catch { saved = {}; }
  const pick = (qk, sk, def) => String(params.get(qk) ?? saved[sk] ?? def ?? "").trim();
  return {
    sheetId: pick("sheetId", "sheetId", LIVE_DEFAULTS.sheetId),
    kontrakGid: pick("kontrakGid", "kontrakGid", LIVE_DEFAULTS.kontrakGid),
    kontrakName: pick("kontrakName", "kontrakName", LIVE_DEFAULTS.kontrakName),
    applGid: pick("applGid", "applGid", LIVE_DEFAULTS.applGid),
    applName: pick("applName", "applName", LIVE_DEFAULTS.applName),
    autoRefreshMs: Number(pick("refreshMs", "autoRefreshMs", LIVE_DEFAULTS.autoRefreshMs)) || 0
  };
}

function saveLiveConfig(cfg) {
  try { localStorage.setItem(LIVE_CONFIG_KEY, JSON.stringify(cfg)); } catch {}
}

function buildExportCsvUrl(sheetId, gid) {
  return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/export?format=csv&gid=${encodeURIComponent(gid)}`;
}
function buildGvizCsvUrl(sheetId, { gid, name }) {
  const base = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/gviz/tq?tqx=out:csv`;
  if (gid !== undefined && gid !== "") return `${base}&gid=${encodeURIComponent(gid)}`;
  return `${base}&sheet=${encodeURIComponent(name)}`;
}

function normHeader(s) {
  return String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
}

// CSV -> matriks. BARIS KOSONG DIKEKALKAN supaya nombor baris sepadan dengan Google Sheet.
function parseCsvMatrix(csvText) {
  const text = String(csvText || "").replace(/^﻿/, "");
  const matrix = [];
  let row = [];
  let cur = "";
  let inQuotes = false;
  const endRow = () => { row.push(cur.trim()); matrix.push(row); row = []; cur = ""; };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') { cur += '"'; i++; }
      else inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      row.push(cur.trim()); cur = "";
    } else if ((ch === "\n" || ch === "\r") && !inQuotes) {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      endRow();
    } else {
      cur += ch;
    }
  }
  if (cur.length > 0 || row.length > 0) endRow();
  return matrix;
}

// Cari baris header. APPL: cuba baris 7 dahulu, kemudian imbas. KONTRAK: imbas.
function findHeaderRow(matrix, sourceType) {
  const isHeader = sourceType === "APPL"
    ? (cells) => cells.some((c) => c === "deskripsi produk" || c.startsWith("deskripsi produk"))
    : (cells) => cells.some((c) => c === "item");
  const norm = (r) => (r || []).map(normHeader);
  if (sourceType === "APPL" && matrix.length >= APPL_HEADER_ROW && isHeader(norm(matrix[APPL_HEADER_ROW - 1]))) {
    return APPL_HEADER_ROW - 1;
  }
  const limit = Math.min(matrix.length, 40);
  for (let i = 0; i < limit; i++) {
    if (isHeader(norm(matrix[i]))) return i;
  }
  return -1;
}

function matrixToObjects(matrix, headerIdx) {
  const headers = matrix[headerIdx].map(normHeader);
  const out = [];
  for (let r = headerIdx + 1; r < matrix.length; r++) {
    const vals = matrix[r];
    if (!vals || !vals.some((v) => String(v || "").trim())) continue;
    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      const h = headers[c];
      if (!h) continue;
      const v = String(vals[c] || "").trim();
      if (!(h in obj) || (!obj[h] && v)) obj[h] = v; // header berulang: ambil yang ada nilai
    }
    out.push(obj);
  }
  return out;
}

// Padanan tepat dahulu, kemudian padanan separa (hanya untuk kunci >= 5 aksara)
function pickField(obj, keys) {
  for (const k of keys) {
    if (obj[k] && String(obj[k]).trim()) return String(obj[k]).trim();
  }
  const entries = Object.entries(obj);
  for (const k of keys) {
    if (k.length < 5) continue;
    const found = entries.find(([hdr, val]) => hdr.includes(k) && String(val || "").trim());
    if (found) return String(found[1]).trim();
  }
  return "";
}

function mapLiveTabRowsToEntries(rawObjs, sourceType) {
  const isApplTab = sourceType === "APPL";
  return rawObjs.map((r, idx) => {
    // --- Nama produk: APPL = "Deskripsi Produk", KONTRAK = "Item" ---
    const item = isApplTab
      ? pickField(r, ["deskripsi produk", "deskripsi produk terkini", "deskripsi produk dahulu"])
      : pickField(r, ["item", "nama ubat di dalam phis", "nama ubat", "nama produk"]);
    const itemAlt = isApplTab ? pickField(r, ["deskripsi produk dahulu"]) : "";

    const brand = pickField(r, ["jenama terkini", "jenama dahulu", "jenama", "brand"]);
    const mal = pickField(r, ["no. pendaftaran produk", "no. pendaftaran", "no pendaftaran", "no. mal", "mal"]);
    const kodProduk = pickField(r, ["kod produk", "kod_produk"]);
    const kodLama = pickField(r, ["kod lama", "kod_lama"]);
    const notes = pickField(r, ["catatan pindaan", "catatan", "notes"]);
    const refNo = pickField(r, [
      "nombor rujukan kelulusan bpps, kkm dan tarikh", "nombor rujukan",
      "no kontrak", "no. kontrak"
    ]) || (isApplTab && kodProduk ? `Kontrak APPL (${kodProduk})` : "");

    return {
      id: isApplTab ? `APPL-LIVE-${idx + 1}` : `KONTRAK-LIVE-${idx + 1}`,
      item,
      itemAlt,
      brand,
      mal,
      kodProduk,
      kodLama,
      packaging: pickField(r, ["pembungkusan terkini", "pembungkusan dahulu", "pembungkusan", "packaging"]),
      sku: pickField(r, ["sku"]),
      moq: pickField(r, ["moq"]),
      priceRm: pickField(r, ["harga terkini", "harga", "harga (rm)", "price"]),
      country: pickField(r, ["negara", "country"]),
      applCategory: isApplTab ? (pickField(r, ["kategori appl", "kategori"]) || "Kategori A - Produk Ubat-ubatan") : "",
      supplyDate: pickField(r, ["tarikh bekalan", "tarikh pembekalan", "tarikh kemas kini"]),
      notes,
      contractNo: refNo,
      contractStart: pickField(r, ["kontrak mula", "tarikh mula"]),
      contractEnd: pickField(r, ["kontrak tamat", "tarikh tamat"]) || (isApplTab ? "2026 (APPL 2023-2026)" : ""),
      status: pickField(r, ["status kontrak semasa", "status pembaharuan (indikator warna)", "status"]) || (isApplTab ? "APPL LIVE" : "AKTIF"),
      supplier: pickField(r, ["pembekal terkini", "pembekal dahulu", "pembekal", "supplier"]),
      manufacturer: pickField(r, ["pengilang terkini", "pengilang dahulu", "pengilang", "buatan/ pengilang", "buatan/pengilang", "manufacturer"]),
      fukkmGroup: pickField(r, ["fukkm system/group", "status pool", "fukkm"]) || (isApplTab ? "Kategori A - Produk Ubat-ubatan" : ""),
      risk: pickField(r, ["risiko jurang bekalan (semakan)", "risiko"]) || notes
    };
  }).filter((x) => x.item); // baris tanpa nama produk (Item / Deskripsi Produk) diabaikan
}

async function fetchCsvOnce(url) {
  const res = await fetch(url, { cache: "no-store", redirect: "follow" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const txt = await res.text();
  const head = txt.trim().slice(0, 200).toLowerCase();
  if (!txt.trim()) throw new Error("respons kosong");
  if (head.startsWith("<!doctype") || head.startsWith("<html")) {
    throw new Error("dapat halaman HTML (sheet belum 'Anyone with the link can view' / perlu login)");
  }
  return txt;
}

// Tarik satu tab: cuba beberapa endpoint, sahkan header, pulangkan rekod.
async function loadLiveTab(sourceType, sheetId, gid, name) {
  const attempts = [];
  if (gid !== "") {
    attempts.push({ label: "export+gid", url: buildExportCsvUrl(sheetId, gid) });
    attempts.push({ label: "gviz+gid", url: buildGvizCsvUrl(sheetId, { gid }) });
  }
  if (name) attempts.push({ label: "gviz+nama tab", url: buildGvizCsvUrl(sheetId, { name }) });
  if (gid !== "") {
    // pilihan terakhir: proksi CORS awam
    const u = buildExportCsvUrl(sheetId, gid);
    attempts.push({ label: "proksi", url: `https://corsproxy.io/?${encodeURIComponent(u)}` });
  }

  const errors = [];
  for (const a of attempts) {
    try {
      const txt = await fetchCsvOnce(a.url);
      const matrix = parseCsvMatrix(txt);
      const headerIdx = findHeaderRow(matrix, sourceType);
      if (headerIdx < 0) {
        const want = sourceType === "APPL" ? `"Deskripsi Produk" (header baris ${APPL_HEADER_ROW})` : `"Item"`;
        throw new Error(`header ${want} tidak dijumpai`);
      }
      const rows = mapLiveTabRowsToEntries(matrixToObjects(matrix, headerIdx), sourceType);
      if (rows.length === 0) throw new Error("header dijumpai tetapi tiada baris data");
      return { rows, via: a.label, headerRow: headerIdx + 1 };
    } catch (e) {
      const msg = e && e.message === "Failed to fetch"
        ? "gagal capai (disekat CORS / rangkaian / sheet tidak public)"
        : (e && e.message) || String(e);
      errors.push(`${a.label}: ${msg}`);
    }
  }
  const err = new Error(errors.join(" | "));
  err.details = errors;
  throw err;
}

function setLivePill(id, text, ok) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = text;
  el.className = ok ? "pill ok" : "pill";
}

function rebuildContractsFromLive() {
  indexContracts([...liveState.KONTRAK, ...liveState.APPL, ...liveState.imported]);
  prepareSearchIndex();
  render();
}

async function syncFromGoogleSheets(manualClick = false) {
  if (liveState.busy) return;
  const cfg = getLiveConfig();
  if (!cfg.sheetId) {
    if (manualClick) alert("Sila isi Google Sheet ID di menu dahulu.");
    return;
  }
  liveState.busy = true;
  setLivePill("liveSyncPill", "Live Sheet: Syncing...", false);

  const jobs = [
    { key: "KONTRAK", label: "Kontrak", pill: "kontrakPill", gid: cfg.kontrakGid, name: cfg.kontrakName },
    { key: "APPL", label: "APPL", pill: "applPill", gid: cfg.applGid, name: cfg.applName }
  ].filter((j) => j.gid !== "" || j.name);

  const settled = await Promise.allSettled(
    jobs.map((j) => loadLiveTab(j.key, cfg.sheetId, j.gid, j.name))
  );

  const failures = [];
  let okCount = 0;
  settled.forEach((res, i) => {
    const j = jobs[i];
    if (res.status === "fulfilled") {
      okCount++;
      liveState[j.key] = res.value.rows;
      setLivePill(j.pill, `${j.label}: ${res.value.rows.length} rekod (header baris ${res.value.headerRow})`, true);
    } else {
      failures.push(`• ${j.label}: ${res.reason.message}`);
      const prev = liveState[j.key].length;
      setLivePill(j.pill, `${j.label}: gagal${prev ? ` (guna data lama ${prev})` : ""}`, false);
    }
  });

  if (okCount > 0) rebuildContractsFromLive();

  const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  if (failures.length === 0) {
    setLivePill("liveSyncPill", `Live Sheet: Synced (${nowStr})`, true);
  } else if (okCount > 0) {
    setLivePill("liveSyncPill", `Live Sheet: Separa berjaya (${nowStr})`, false);
  } else {
    setLivePill("liveSyncPill", "Live Sheet: Gagal — lihat butiran", false);
  }

  if (failures.length > 0 && manualClick) {
    alert(
      "Sebahagian/semua tab gagal ditarik dari Google Sheet:\n\n" + failures.join("\n") +
      "\n\nSemak: (1) Share = 'Anyone with the link can view', (2) Sheet ID & GID betul, (3) tab ada header yang diminta."
    );
  }
  liveState.busy = false;
}

function startAutoRefresh() {
  const cfg = getLiveConfig();
  if (liveState.timer) clearInterval(liveState.timer);
  liveState.timer = null;
  if (cfg.sheetId && cfg.autoRefreshMs >= 15000) {
    liveState.timer = setInterval(() => syncFromGoogleSheets(false), cfg.autoRefreshMs);
  }
}

function fillLiveForm() {
  const cfg = getLiveConfig();
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  set("cfgSheetId", cfg.sheetId);
  set("cfgKontrakGid", cfg.kontrakGid);
  set("cfgApplGid", cfg.applGid);
}

function saveLiveForm() {
  const get = (id) => (document.getElementById(id)?.value || "").trim();
  const cfg = getLiveConfig();
  // URL penuh Google Sheet pun diterima: ambil ID daripadanya
  let sid = get("cfgSheetId");
  const m = sid.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (m) sid = m[1];
  saveLiveConfig({
    ...cfg,
    sheetId: sid,
    kontrakGid: get("cfgKontrakGid"),
    applGid: get("cfgApplGid")
  });
  fillLiveForm();
  startAutoRefresh();
  syncFromGoogleSheets(true);
}


async function init() {
  try {
    const [prodRes, bbRes, cRes] = await Promise.all([
      fetch("./data/products.json"),
      fetch("./data/open_bluebook_indications.json"),
      fetch("./data/contracts_snapshot.json")
    ]);
    if (!prodRes.ok) throw new Error("Failed to load data");
    state.products = await prodRes.json();
    if (bbRes && bbRes.ok) {
      state.bluebookList = await bbRes.json();
      els.bbPill.textContent = `Indications: ${state.bluebookList.length} entries`;
    }
    indexContracts([]);
    prepareSearchIndex();
    render();
    fillLiveForm();
    startAutoRefresh();
    syncFromGoogleSheets(false);
  } catch {
    els.statusTitle.textContent = "Failed to load data";
    els.statusDesc.textContent = "Please ensure data/products.json exists in the repository.";
  }
}

function renderMoreInfoButton(uid) {
  const isOpen = state.expandedIds.has(uid);
  const label = isOpen ? "Hide Info" : "More Info";
  return `<button class="btn btn-secondary btn-sm more-info-btn" data-uid="${escapeHtml(uid)}" type="button">${label}</button>`;
}

function renderCompactCard({ uid, fullDrugName, mfrType, statusLabel, simpleIndication, codeLabel, detailHtml }) {
  const isOpen = state.expandedIds.has(uid);
  return `
    <article class="card">
      <div class="card-top">
        <div class="card-main">
          <h3 class="card-title">${escapeHtml(fullDrugName)}</h3>
          <div class="compact-lines">
            <div class="compact-row"><span class="row-label">Manufacturer :</span> <strong>${escapeHtml(mfrType)}</strong></div>
            <div class="compact-row"><span class="row-label">Status :</span> <strong>${escapeHtml(statusLabel)}</strong></div>
            <div class="compact-row"><span class="row-label">Indication :</span> <span>${escapeHtml(simpleIndication)}</span></div>
          </div>
        </div>
        <div class="card-side">
          <span class="reg-code">${escapeHtml(codeLabel || "-")}</span>
          ${renderMoreInfoButton(uid)}
        </div>
      </div>
      ${isOpen ? `<div class="more-info-panel">${detailHtml}</div>` : ""}
    </article>
  `;
}

function render() {
  const rawQ = state.query.trim().toLowerCase();
  const q = normalizeQueryAliases(rawQ);
  els.clearBtn.classList.toggle("hidden", !state.query);

  const isContractTab = state.cat === "APPL_KONTRAK";
  const pool = isContractTab
    ? []
    : state.products.filter((p) => state.cat === "ALL" || p.cat === state.cat);

  if (!q) {
    if (isContractTab) {
      els.statusTitle.textContent = `${state.contractsList.length.toLocaleString()} APPL & Contract records available`;
      els.statusDesc.textContent = "Type a keyword to search APPL and Contract records. Click More Info for full details.";
    } else {
      els.statusTitle.textContent = `${pool.length.toLocaleString()} manufacturer records available (${state.contractsList.length.toLocaleString()} APPL & Contract records searchable)`;
      els.statusDesc.textContent = "Showing full drug name, Manufacturer (Local / Import), Status (APPL / Contract / None), and Simple Indication. Click More Info for full details.";
    }
    els.resultsList.innerHTML = "";
    return;
  }

  const terms = q.split(/\s+/).filter(Boolean);
  const qNorm = normKey(q);

  const prodMatches = isContractTab
    ? []
    : pool.filter((p) => {
        const hay = p._search || "";
        return terms.every((t) => hay.includes(t)) || (qNorm.length >= 4 && p._malNorm && p._malNorm.includes(qNorm));
      });

  const contractMatches = (isContractTab || state.cat === "ALL" || state.cat === "Farmaseutikal")
    ? state.contractsList.filter((c) => {
        const cHay = c._search || "";
        return terms.every((t) => cHay.includes(t)) || (qNorm.length >= 4 && c._malNorm && c._malNorm.includes(qNorm));
      })
    : [];

  const totalCount = prodMatches.length + contractMatches.length;

  const bbDirectMatches = (totalCount === 0 || q.includes("secukinumab"))
    ? state.bluebookList.filter((bb) => {
        const k = String(bb.drugKey || "").toLowerCase().trim();
        return k && (q.includes(k) || k.includes(q));
      })
    : [];

  const queryLabel = rawQ !== q ? `${escapeHtml(state.query.trim())} → ${escapeHtml(q)}` : escapeHtml(state.query.trim());
  els.statusTitle.textContent = `${totalCount.toLocaleString()} results found for "${queryLabel}"`;
  els.statusDesc.textContent = totalCount > 0
    ? `Showing ${prodMatches.length} manufacturer records and ${contractMatches.length} APPL / Contract records.`
    : (bbDirectMatches.length > 0
        ? "Not found in manufacturer or APPL/Contract lists — showing indication reference."
        : "No matching records found for this query.");

  const prodCardsHtml = prodMatches.slice(0, 50).map((item) => {
    const uid = item._uid;
    const mfrType = resolveOriginFromExcel([item]);
    const companyName = cleanCompanyOnly(item.manufacturer) || "-";
    const matchedContracts = findAllContractsForItem(item);
    const kontrakHits = matchedContracts.filter((x) => !isApplRecord(x));
    const applHits = matchedContracts.filter((x) => isApplRecord(x));
    const c = matchedContracts[0] || null;
    const foundSources = ["1. Tempatan"];
    if (kontrakHits.length > 0) foundSources.push(`2. Kontrak (${kontrakHits.length})`);
    if (applHits.length > 0) foundSources.push(`3. APPL (${applHits.length})`);
    const statusLabel = foundSources.join(" + ");
    const bb = findBluebookByText(`${item.title} ${item.subtitle}`);
    const simpleIndication = bb ? toSimpleIndication(bb.indication) : "Not available";
    const fullDrugName = item.subtitle ? `${item.title} (${item.subtitle})` : item.title;
    const fukkmLabel = (c && c.fukkmGroup) || (bb && bb.fukkmStatus) || "Check FUKKM Portal";

    const contractsSummaryHtml = matchedContracts.length > 0
      ? matchedContracts.slice(0, 5).map((rec) => {
          const srcTag = isApplRecord(rec) ? "3. APPL" : "2. Kontrak";
          return `<div style="margin-top:4px;">• <strong>[${escapeHtml(srcTag)}]</strong> ${escapeHtml(rec.item || rec.brand || "-")} — Ref: <strong>${escapeHtml(rec.contractNo || rec.kodProduk || "-")}</strong> (${escapeHtml(rec.contractStart || "-")} to ${escapeHtml(rec.contractEnd || "-")}) • Supplier: <strong>${escapeHtml(rec.supplier || "-")}</strong> • Status: <strong>${escapeHtml(rec.status || "-")}</strong></div>`;
        }).join("")
      : "None (not found in Kontrak or APPL tabs).";

    const detailHtml = `
      <div class="panel panel-mfr">
        <strong>Source 1 — Tempatan:</strong> ${escapeHtml(companyName)} (${escapeHtml(mfrType)})<br/>
        ${item.address ? `<span>Address: ${escapeHtml(item.address)}</span><br/>` : ""}
        ${item.holder ? `<span>Registration Holder: ${escapeHtml(item.holder)}</span><br/>` : ""}
        ${item.phone ? `<span>Phone: ${escapeHtml(item.phone)}</span>` : ""}
      </div>
      <div class="panel panel-bb">
        <strong>Indication:</strong> ${escapeHtml(bb ? (bb.indication || "-") : "No matching indication entry in current reference file.")}
        ${bb?.source ? `<br/><span style="font-size:0.78rem;opacity:0.85;">Source: ${escapeHtml(bb.source)}</span>` : ""}
      </div>
      <div class="panel panel-contract">
        <strong>3-Source Match (${escapeHtml(statusLabel)}):</strong><br/>
        ${contractsSummaryHtml}
      </div>
      <div class="panel panel-links">
        <strong>FUKKM &amp; NPRA:</strong>
        <span class="badge badge-cat">${escapeHtml(fukkmLabel)}</span>
        <a class="ref-link" href="${FUKKM_URL}" target="_blank" rel="noopener noreferrer">Open FUKKM Portal ↗</a>
        <a class="ref-link" href="${QUEST3_URL}" target="_blank" rel="noopener noreferrer">Check Quest3+ NPRA ↗</a>
      </div>
    `;

    return renderCompactCard({
      uid,
      fullDrugName,
      mfrType,
      statusLabel,
      simpleIndication,
      codeLabel: item.malNo || item.regNo || "-",
      detailHtml
    });
  }).join("");

  const contractOnlyCardsHtml = contractMatches.slice(0, 50).map((c) => {
    const uid = c._uid;
    const isAppl = isApplRecord(c);
    const sourceTabLabel = isAppl ? "3. APPL" : "2. Kontrak";
    const tempatanMatches = getExcelMatchesForContract(c);
    const tempatanHit = tempatanMatches[0] || null;
    const mfrType = resolveOriginFromExcel(tempatanMatches);
    const companyName = cleanCompanyOnly(c.manufacturer) || (tempatanHit ? cleanCompanyOnly(tempatanHit.manufacturer) : "-");
    const sourceTrail = [sourceTabLabel];
    if (tempatanMatches.length > 0) sourceTrail.push(`1. Tempatan Excel (${tempatanMatches.length})`);
    const statusLabel = `${sourceTrail.join(" + ")} • Single/Multi-Source`;
    const bb = findBluebookByText(`${c.item} ${c.brand}`);
    const simpleIndication = bb ? toSimpleIndication(bb.indication) : "Not available";
    const cleanBrand = c.brand ? c.brand.replace(/\r?\n/g, " • ") : "";
    const fullDrugName = cleanBrand ? `${c.item || cleanBrand} (${cleanBrand})` : (c.item || cleanBrand);
    const fukkmLabel = c.fukkmGroup || (bb && bb.fukkmStatus) || "Check FUKKM Portal";

    const tempatanDetailHtml = tempatanHit ? `
        <br/><span>Tempatan Product: <strong>${escapeHtml(tempatanHit.title || "-")}</strong>${tempatanHit.subtitle ? ` (${escapeHtml(tempatanHit.subtitle)})` : ""}</span>
        ${tempatanHit.manufacturer ? `<br/><span>Tempatan Manufacturer: <strong>${escapeHtml(tempatanHit.manufacturer)}</strong></span>` : ""}
        ${tempatanHit.address ? `<br/><span>Address: ${escapeHtml(tempatanHit.address)}</span>` : ""}
        ${tempatanHit.holder ? `<br/><span>Registration Holder: ${escapeHtml(tempatanHit.holder)}</span>` : ""}
        ${tempatanHit.phone ? `<br/><span>Phone: ${escapeHtml(tempatanHit.phone)}</span>` : ""}
        ${tempatanHit.malNo ? `<br/><span>MAL No.: <strong>${escapeHtml(tempatanHit.malNo)}</strong></span>` : ""}
      ` : `<br/><span>Tempatan Record: Not matched in local manufacturer list (check MAL/name).</span>`;

    const detailHtml = `
      <div class="panel panel-mfr detail-block">
        <div class="detail-heading">Manufacturer &amp; Tempatan Check</div>
        <div class="detail-grid">
          <div><span class="detail-k">Origin:</span> <strong>${escapeHtml(mfrType)}</strong></div>
          <div><span class="detail-k">Manufacturer:</span> <strong>${escapeHtml((c.manufacturer || companyName || "-").replace(/\r?\n/g, " • "))}</strong></div>
          <div><span class="detail-k">Tempatan Excel:</span> ${tempatanMatches.length > 0 ? `<strong>Matched (${tempatanMatches.length})</strong> — ${escapeHtml(tempatanHit.title || "-")}` : `<span>Not found in Tempatan Excel</span>`}</div>
          ${tempatanHit?.holder ? `<div><span class="detail-k">Holder:</span> <span>${escapeHtml(tempatanHit.holder)}</span></div>` : ""}
          ${tempatanHit?.address ? `<div><span class="detail-k">Address:</span> <span>${escapeHtml(tempatanHit.address)}</span></div>` : ""}
        </div>
      </div>
      <div class="panel panel-bb detail-block">
        <div class="detail-heading">Clinical Indication</div>
        <div>${escapeHtml(bb ? (bb.indication || "-") : "No matching indication entry in current reference file.")}</div>
        ${bb?.source ? `<div class="detail-meta">Source: ${escapeHtml(bb.source)}</div>` : ""}
      </div>
      <div class="panel panel-contract detail-block">
        <div class="detail-heading">${escapeHtml(sourceTabLabel)} Details (${escapeHtml(statusLabel)})</div>
        <div class="detail-grid">
          <div><span class="detail-k">Reference No.:</span> <strong>${escapeHtml(c.contractNo || c.kodProduk || "-")}</strong></div>
          <div><span class="detail-k">Contract Period:</span> <strong>${escapeHtml(c.contractStart || "-")}</strong> → <strong>${escapeHtml(c.contractEnd || "-")}</strong></div>
          <div><span class="detail-k">Supplier:</span> <strong>${escapeHtml((c.supplier || "-").replace(/\r?\n/g, " • "))}</strong></div>
          <div><span class="detail-k">Status:</span> <strong>${escapeHtml(c.status || "-")}</strong></div>
          ${(c.packaging || c.sku || c.moq || c.priceRm) ? `<div><span class="detail-k">Packaging / Price:</span> <strong>${escapeHtml(c.packaging || "-")}</strong> (${escapeHtml(c.sku || "-")}, MOQ: ${escapeHtml(c.moq || "-")}) • <strong>${escapeHtml(c.priceRm ? "RM " + c.priceRm : "-")}</strong></div>` : ""}
          ${c.supplyDate ? `<div><span class="detail-k">Supply Date:</span> <strong>${escapeHtml(c.supplyDate)}</strong></div>` : ""}
          ${c.risk ? `<div><span class="detail-k">Supply Risk / Note:</span> <span>${escapeHtml(c.risk)}</span></div>` : ""}
        </div>
      </div>
      <div class="panel panel-links">
        <strong>FUKKM &amp; NPRA:</strong>
        <span class="badge badge-cat">${escapeHtml(fukkmLabel)}</span>
        <a class="ref-link" href="${FUKKM_URL}" target="_blank" rel="noopener noreferrer">Open FUKKM Portal ↗</a>
        <a class="ref-link" href="${QUEST3_URL}" target="_blank" rel="noopener noreferrer">Check Quest3+ NPRA ↗</a>
      </div>
    `;

    return renderCompactCard({
      uid,
      fullDrugName,
      mfrType,
      statusLabel,
      simpleIndication,
      codeLabel: c.mal || c.kodProduk || "-",
      detailHtml
    });
  }).join("");

  const bbRefCardsHtml = bbDirectMatches.slice(0, 10).map((bb, idx) => {
    const uid = `BB-${idx + 1}`;
    const title = String(bb.drugKey || "").toUpperCase();
    const simpleIndication = toSimpleIndication(bb.indication);
    const bbExcelMatches = state.products.filter((p) => (p._nameHay || "").includes(String(bb.drugKey || "").toLowerCase()));
    const bbOrigin = resolveOriginFromExcel(bbExcelMatches);

    const detailHtml = `
      <div class="panel panel-mfr">
        <strong>Manufacturer:</strong> ${escapeHtml(bbOrigin)} (${bbExcelMatches.length > 0 ? `Matched in Tempatan Excel: ${bbExcelMatches.length}` : "Not found in Tempatan Excel"})
      </div>
      <div class="panel panel-bb">
        <strong>Indication:</strong> ${escapeHtml(bb.indication || "-")}<br/>
        <span style="font-size:0.78rem;opacity:0.85;">Source: ${escapeHtml(bb.source || "Open Bluebook")}</span>
      </div>
      <div class="panel panel-contract">
        <strong>Status:</strong> None (Not in current APPL or Contract records)
      </div>
      <div class="panel panel-links">
        <strong>FUKKM &amp; NPRA:</strong>
        <span class="badge badge-cat">${escapeHtml(bb.fukkmStatus || "Check FUKKM Portal")}</span>
        <a class="ref-link" href="${FUKKM_URL}" target="_blank" rel="noopener noreferrer">Open FUKKM Portal ↗</a>
        <a class="ref-link" href="${QUEST3_URL}" target="_blank" rel="noopener noreferrer">Check Quest3+ NPRA ↗</a>
      </div>
    `;

    return renderCompactCard({
      uid,
      fullDrugName: title,
      mfrType: "Import",
      statusLabel: "None",
      simpleIndication,
      codeLabel: title,
      detailHtml
    });
  }).join("");

  els.resultsList.innerHTML = prodCardsHtml + contractOnlyCardsHtml + bbRefCardsHtml;
}

els.resultsList.addEventListener("click", (e) => {
  const btn = e.target.closest(".more-info-btn");
  if (!btn) return;
  const uid = btn.dataset.uid;
  if (!uid) return;
  if (state.expandedIds.has(uid)) {
    state.expandedIds.delete(uid);
  } else {
    state.expandedIds.add(uid);
  }
  render();
});

els.importContractBtn.addEventListener("click", () => els.contractFileInput.click());
els.contractFileInput.addEventListener("change", (e) => {
  const f = e.target.files?.[0];
  if (f) handleContractImport(f);
  e.target.value = "";
});

let _searchTimer = null;
els.searchInput.addEventListener("input", (e) => {
  state.query = e.target.value;
  els.clearBtn.classList.toggle("hidden", !state.query);
  clearTimeout(_searchTimer);
  _searchTimer = setTimeout(render, 70);
});

els.clearBtn.addEventListener("click", () => {
  state.query = "";
  els.searchInput.value = "";
  els.searchInput.focus();
  render();
});

els.catFilterGroup.addEventListener("click", (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  els.catFilterGroup.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
  chip.classList.add("active");
  state.cat = chip.dataset.cat;
  render();
});

const searchBtnEl = document.getElementById("searchBtn");
if (searchBtnEl) {
  searchBtnEl.addEventListener("click", () => {
    state.query = els.searchInput.value;
    render();
  });
}
els.searchInput.addEventListener("change", (e) => {
  state.query = e.target.value;
  render();
});


const saveCfgBtnEl = document.getElementById("saveCfgBtn");
if (saveCfgBtnEl) saveCfgBtnEl.addEventListener("click", saveLiveForm);
const liveSheetBtnEl = document.getElementById("liveSheetBtn");
if (liveSheetBtnEl) {
  liveSheetBtnEl.addEventListener("click", () => syncFromGoogleSheets(true));
}

init();


// Hamburger Menu / Drawer Controls (v33)
const menuToggleBtnEl = document.getElementById("menuToggleBtn");
const closeDrawerBtnEl = document.getElementById("closeDrawerBtn");
const drawerMenuEl = document.getElementById("drawerMenu");
const drawerBackdropEl = document.getElementById("drawerBackdrop");

function setDrawerOpen(open) {
  if (!drawerMenuEl || !drawerBackdropEl || !menuToggleBtnEl) return;
  drawerMenuEl.classList.toggle("hidden", !open);
  drawerBackdropEl.classList.toggle("hidden", !open);
  menuToggleBtnEl.setAttribute("aria-expanded", String(open));
}

if (menuToggleBtnEl) {
  menuToggleBtnEl.addEventListener("click", () => {
    const isCurrentlyOpen = !drawerMenuEl?.classList.contains("hidden");
    setDrawerOpen(!isCurrentlyOpen);
  });
}
if (closeDrawerBtnEl) {
  closeDrawerBtnEl.addEventListener("click", () => setDrawerOpen(false));
}
if (drawerBackdropEl) {
  drawerBackdropEl.addEventListener("click", () => setDrawerOpen(false));
}
