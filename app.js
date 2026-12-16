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
          indexContracts(arr);
          prepareSearchIndex();
          render();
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
    indexContracts(rows);
    prepareSearchIndex();
    render();
    syncFromGoogleSheets(false);
    const cfg = getLiveConfig();
    if (cfg.sheetId) {
      syncFromGoogleSheets(false);
      if (cfg.autoRefreshMs >= 15000) {
        setInterval(() => syncFromGoogleSheets(false), cfg.autoRefreshMs);
      }
    }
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
  const subWords = subClean.split(/\s+/).filter((w) => w.length >= 5);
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


// Live Google Sheets Sync (v28)
// Configure via URL query (?sheetId=...&kontrakGid=...&applGid=...&tempatanGid=...) or localStorage
const LIVE_CONFIG_KEY = "med_search_live_sheets_v28";

function getLiveConfig() {
  const params = new URLSearchParams(window.location.search);
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(LIVE_CONFIG_KEY) || "{}");
  } catch {
    saved = {};
  }
  return {
    sheetId: (params.get("sheetId") || saved.sheetId || "165i_ArBwBG43MFFrzEuCbDTY4L1dn5TcyilHJKkusTA").trim(),
    kontrakGid: (params.get("kontrakGid") || saved.kontrakGid || "0").trim(),
    applGid: (params.get("applGid") || saved.applGid || "1092789583").trim(),
    tempatanGid: (params.get("tempatanGid") || saved.tempatanGid || "").trim(),
    autoRefreshMs: Number(params.get("refreshMs") || saved.autoRefreshMs || 60000)
  };
}

function saveLiveConfig(cfg) {
  try {
    localStorage.setItem(LIVE_CONFIG_KEY, JSON.stringify(cfg));
  } catch {}
}

function buildGvizCsvUrl(sheetId, gid) {
  const base = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/gviz/tq?tqx=out:csv`;
  return gid ? `${base}&gid=${encodeURIComponent(gid)}` : base;
}

function buildExportCsvUrl(sheetId, gid) {
  const base = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(sheetId)}/export?format=csv`;
  return gid ? `${base}&gid=${encodeURIComponent(gid)}` : base;
}

function detectHeaderRowIndex(rowsMatrix) {
  const knownHeaderTokens = [
    "bil", "tarikh kemas kini", "catatan pindaan", "kod produk", "kod lama",
    "deskripsi produk", "pembungkusan", "sku", "moq", "harga",
    "pengilang", "jenama", "pembekal", "item", "mal",
    "no. pendaftaran", "no pendaftaran", "no kontrak", "status kontrak",
    "nama ubat", "nama produk", "nombor rujukan"
  ];
  let bestIdx = rowsMatrix.length > 6 ? 6 : 0;
  let bestScore = -1;
  const limit = Math.min(rowsMatrix.length, 20);
  for (let i = 0; i < limit; i++) {
    const rowLower = rowsMatrix[i].map((c) => String(c || "").toLowerCase().replace(/\s+/g, " ").trim());
    let score = 0;
    for (const cell of rowLower) {
      if (!cell) continue;
      if (knownHeaderTokens.some((tok) => cell === tok || cell.includes(tok))) {
        score += 2;
      }
    }
    // Slight tie-breaker bonus for row 7 (index 6) where APPL sheet headers sit
    if (i === 6 && score >= 2) {
      score += 3;
    }
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestScore >= 2 ? bestIdx : (rowsMatrix.length > 6 ? 6 : 0);
}

function parseCsvMatrix(csvText) {
  const text = String(csvText || "");
  const matrix = [];
  let row = [];
  let cur = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (ch === '"') {
      if (inQuotes && next === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      row.push(cur.trim());
      cur = "";
    } else if ((ch === "\n" || (ch === "\r" && next === "\n")) && !inQuotes) {
      if (ch === "\r") i++;
      row.push(cur.trim());
      if (row.some((cell) => cell.length > 0)) {
        matrix.push(row);
      }
      row = [];
      cur = "";
    } else if (ch === "\r" && !inQuotes) {
      row.push(cur.trim());
      if (row.some((cell) => cell.length > 0)) {
        matrix.push(row);
      }
      row = [];
      cur = "";
    } else {
      cur += ch;
    }
  }

  if (cur.length > 0 || row.length > 0) {
    row.push(cur.trim());
    if (row.some((cell) => cell.length > 0)) {
      matrix.push(row);
    }
  }

  return matrix;
}

function parseCsvRowsToObjects(csvText) {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) return [];
  const headerIdx = detectHeaderRowIndex(matrix);
  const headers = matrix[headerIdx].map((h) => String(h || "").toLowerCase().replace(/\s+/g, " ").trim());
  return matrix.slice(headerIdx + 1).map((vals) => {
    const obj = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = (vals[idx] || "").trim();
    });
    return obj;
  });
}

async function fetchTextWithFallback(url) {
  const candidates = [
    url,
    `https://corsproxy.io/?${encodeURIComponent(url)}`,
    `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`
  ];
  for (const target of candidates) {
    try {
      const res = await fetch(target, { cache: "no-store" });
      if (!res.ok) continue;
      const txt = await res.text();
      if (txt && txt.trim().length > 20 && !txt.trim().startsWith("<!DOCTYPE html") && !txt.trim().startsWith("<html")) {
        return txt;
      }
    } catch {
      // try next candidate
    }
  }
  throw new Error("Unable to fetch live sheet CSV");
}

function pickField(obj, keys) {
  for (const k of keys) {
    if (obj[k] && String(obj[k]).trim()) return String(obj[k]).trim();
  }
  const entries = Object.entries(obj);
  for (const k of keys) {
    const found = entries.find(([hdr, val]) => hdr.includes(k) && String(val || "").trim());
    if (found) return String(found[1]).trim();
  }
  return "";
}

function mapLiveTabRowsToEntries(rawObjs, sourceType) {
  return rawObjs.map((r, idx) => {
    const item = pickField(r, [
      "item", "deskripsi produk terkini", "deskripsi produk dahulu", "deskripsi produk",
      "nama ubat di dalam phis", "nama ubat", "nama produk", "nama"
    ]);
    const brand = pickField(r, ["jenama terkini", "jenama dahulu", "jenama", "brand"]);
    const mal = pickField(r, ["no. pendaftaran produk", "no. pendaftaran", "no pendaftaran", "mal"]);
    const kodProduk = pickField(r, ["kod produk", "kod_produk"]);
    const kodLama = pickField(r, ["kod lama", "kod_lama"]);
    const isAppl = sourceType === "APPL" || Boolean(kodProduk);
    const notes = pickField(r, ["catatan pindaan", "catatan", "notes"]);
    const refNo = pickField(r, [
      "nombor rujukan kelulusan bpps, kkm dan tarikh", "nombor rujukan",
      "no kontrak", "no. kontrak"
    ]) || (isAppl && kodProduk ? `Kontrak APPL (${kodProduk})` : "");

    return {
      id: isAppl ? `APPL-LIVE-${idx + 1}` : `KONTRAK-LIVE-${idx + 1}`,
      item,
      brand,
      mal,
      kodProduk,
      kodLama,
      packaging: pickField(r, ["pembungkusan terkini", "pembungkusan dahulu", "pembungkusan", "packaging"]),
      sku: pickField(r, ["sku"]),
      moq: pickField(r, ["moq"]),
      priceRm: pickField(r, ["harga", "harga (rm)", "price"]),
      country: pickField(r, ["negara", "country"]),
      applCategory: isAppl ? pickField(r, ["kategori", "kategori appl"]) || "Kategori A - Produk Ubat-ubatan" : "",
      supplyDate: pickField(r, ["tarikh bekalan", "tarikh pembekalan", "tarikh kemas kini"]),
      notes,
      contractNo: refNo,
      contractStart: pickField(r, ["kontrak mula", "tarikh mula"]),
      contractEnd: pickField(r, ["kontrak tamat", "tarikh tamat"]) || (isAppl ? "2026 (APPL 2023-2026)" : ""),
      status: pickField(r, ["status kontrak semasa", "status pembaharuan (indikator warna)", "status"]) || (isAppl ? "APPL LIVE" : "AKTIF"),
      supplier: pickField(r, ["pembekal terkini", "pembekal dahulu", "pembekal", "supplier"]),
      manufacturer: pickField(r, ["pengilang terkini", "pengilang dahulu", "pengilang", "buatan/ pengilang", "buatan/pengilang", "manufacturer"]),
      fukkmGroup: pickField(r, ["fukkm system/group", "status pool", "fukkm"]) || (isAppl ? "Kategori A - Produk Ubat-ubatan" : ""),
      risk: pickField(r, ["risiko jurang bekalan (semakan)", "risiko"]) || notes
    };
  }).filter((x) => x.item || x.brand || x.mal || x.kodProduk || x.supplier || x.manufacturer);
}

function mapLiveTempatanRows(rawObjs) {
  return rawObjs.map((r, idx) => {
    const malNo = r["no. pendaftaran"] || r["no. pendaftaran produk"] || r["no mal"] || r["mal"] || "";
    return {
      id: r["id"] || `LIVE-TMP-${idx + 1}`,
      cat: r["kategori"] || r["cat"] || "Farmaseutikal",
      origin: r["asal"] || r["origin"] || "TEMPATAN",
      title: r["nama produk"] || r["jenama"] || r["title"] || r["item"] || "",
      subtitle: r["bahan aktif"] || r["kandungan"] || r["subtitle"] || "",
      manufacturer: r["pengilang"] || r["buatan/ pengilang"] || r["manufacturer"] || "",
      address: r["alamat"] || r["address"] || "",
      holder: r["pemegang pendaftaran"] || r["holder"] || "",
      phone: r["telefon"] || r["no. telefon"] || r["phone"] || "",
      regNo: malNo ? `Semak ${malNo}` : "",
      malNo
    };
  }).filter((x) => x.title || x.subtitle || x.malNo);
}

async function syncFromGoogleSheets(manualClick = false) {
  const cfg = getLiveConfig();
  if (!cfg.sheetId) {
    if (manualClick) {
      const entered = prompt("Masukkan Google Sheet ID (contoh: 1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms):");
      if (!entered || !entered.trim()) return;
      const kGid = prompt("GID tab Kontrak (kosongkan jika guna tab pertama/default):") || "";
      const aGid = prompt("GID tab APPL (kosongkan jika tiada):") || "";
      const tGid = prompt("GID tab Tempatan Excel (kosongkan jika guna products.json tempatan):") || "";
      const updated = {
        ...cfg,
        sheetId: entered.trim(),
        kontrakGid: kGid.trim(),
        applGid: aGid.trim(),
        tempatanGid: tGid.trim()
      };
      saveLiveConfig(updated);
      return syncFromGoogleSheets(false);
    }
    return;
  }

  const livePill = document.getElementById("liveSyncPill");
  if (livePill) {
    livePill.textContent = "Live Sheet: Syncing...";
    livePill.className = "pill";
  }

  try {
    const tasks = [];
    async function pullTabCsv(gid) {
      const urls = [buildGvizCsvUrl(cfg.sheetId, gid), buildExportCsvUrl(cfg.sheetId, gid)];
      for (const u of urls) {
        try {
          const txt = await fetchTextWithFallback(u);
          if (txt) return txt;
        } catch {
          // try next endpoint
        }
      }
      return "";
    }

    if (cfg.kontrakGid !== "" || (!cfg.applGid && !cfg.tempatanGid)) {
      tasks.push(
        pullTabCsv(cfg.kontrakGid).then((txt) =>
          mapLiveTabRowsToEntries(parseCsvRowsToObjects(txt), "KONTRAK")
        )
      );
    } else {
      tasks.push(Promise.resolve([]));
    }

    if (cfg.applGid) {
      tasks.push(
        pullTabCsv(cfg.applGid).then((txt) =>
          mapLiveTabRowsToObjects(parseCsvRowsToObjects(txt), "APPL")
        )
      );
    } else {
      tasks.push(Promise.resolve([]));
    }

    if (cfg.tempatanGid) {
      tasks.push(
        pullTabCsv(cfg.tempatanGid).then((txt) =>
          mapLiveTempatanRows(parseCsvRowsToObjects(txt))
        )
      );
    } else {
      tasks.push(Promise.resolve([]));
    }

    const [liveKontrak, liveAppl, liveTempatan] = await Promise.all(tasks);
    const mergedContracts = [...liveKontrak, ...liveAppl];

    indexContracts(mergedContracts);
    if (liveTempatan.length > 0) {
      const existingProd = state.products.filter(
        (p) => !String(p._uid || "").includes("LIVE-TMP-")
      );
      state.products = [...existingProd, ...liveTempatan];
    }

    prepareSearchIndex();
    render();

    const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    if (livePill) {
      livePill.textContent = `Live Sheet: Synced (${nowStr})`;
      livePill.className = "pill ok";
    }
  } catch (err) {
    if (livePill) {
      livePill.textContent = "Live Sheet: Check Sheet Sharing (Anyone with link)";
      livePill.className = "pill";
    }
    if (manualClick) {
      alert("Gagal tarik data live dari Google Sheet. Pastikan Google Sheet di-set 'Anyone with the link can view' dan Sheet ID / GID betul.");
    }
  }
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
    const liveCfg = getLiveConfig();
    if (liveCfg.sheetId) {
      syncFromGoogleSheets(false);
    }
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
