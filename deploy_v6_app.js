const QUEST3_URL = "https://quest3plus.bpfk.gov.my/pmo2/index.php";
const LOCAL_OVERRIDE_KEY = "semak_open_bluebook_overrides_v1";

const state = {
  baseData: [],
  openBluebookSeed: [],
  liveContractData: [],
  data: [],
  overrides: {},
  query: "",
  cat: "ALL",
  origin: "ALL",
  lang: "ms",
  selectedItem: null
};

const els = {
  searchInput: document.getElementById("searchInput"),
  clearBtn: document.getElementById("clearBtn"),
  catFilterGroup: document.getElementById("catFilterGroup"),
  originFilterGroup: document.getElementById("originFilterGroup"),
  statusBanner: document.getElementById("statusBanner"),
  statusTitle: document.getElementById("statusTitle"),
  statusDesc: document.getElementById("statusDesc"),
  quest3Helper: document.getElementById("quest3Helper"),
  resultsList: document.getElementById("resultsList"),
  langBtn: document.getElementById("langBtn"),
  syncLiveBtn: document.getElementById("syncLiveBtn"),
  liveSheetUrlInput: document.getElementById("liveSheetUrlInput"),
  liveSyncBadge: document.getElementById("liveSyncBadge"),
  uploadDataBtn: document.getElementById("uploadDataBtn"),
  dataFileInput: document.getElementById("dataFileInput"),
  modalBackdrop: document.getElementById("modalBackdrop"),
  modalTitle: document.getElementById("modalTitle"),
  modalBody: document.getElementById("modalBody"),
  fukkmInput: document.getElementById("fukkmInput"),
  indicationInput: document.getElementById("indicationInput"),
  saveFukkmBtn: document.getElementById("saveFukkmBtn"),
  exportJsonBtn: document.getElementById("exportJsonBtn"),
  closeModalBtn: document.getElementById("closeModalBtn"),
  copyModalBtn: document.getElementById("copyModalBtn")
};

function loadOverrides() {
  try {
    const raw = localStorage.getItem(LOCAL_OVERRIDE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveOverrides() {
  try {
    localStorage.setItem(LOCAL_OVERRIDE_KEY, JSON.stringify(state.overrides));
  } catch {}
}

function findSeedMatch(item) {
  const hay = `${item.title} ${item.subtitle || ""} ${item.fukkmStatus || ""}`.toLowerCase();
  for (const s of state.openBluebookSeed) {
    const key = (s.matchKey || "").toLowerCase().trim();
    if (key && hay.includes(key)) {
      return s;
    }
  }
  return null;
}

function enrichItem(item) {
  const ov = state.overrides[item.id] || {};
  const seed = findSeedMatch(item);
  return {
    ...item,
    fukkmStatus: ov.fukkmStatus || item.fukkmStatus || (seed ? seed.fukkmStatus : "") || "",
    indication: ov.indication || item.indication || (seed ? seed.indication : "") || ""
  };
}

function rebuildCombinedData() {
  const mergedBase = state.baseData.map(enrichItem);
  const mergedLive = state.liveContractData.map(enrichItem);
  state.data = [...mergedBase, ...mergedLive];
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

function detectOriginFromText(txt) {
  const s = String(txt || "").toLowerCase();
  const foreignList = [
    "india", "spain", "thailand", "greece", "indonesia", "china",
    "japan", "korea", "germany", "france", "usa", "united states",
    "australia", "vietnam", "taiwan", "switzerland", "italy", "ireland",
    "poland", "canada", "austria", "belgium", "netherlands"
  ];
  return foreignList.some((c) => new RegExp("\\b" + c + "\\b", "i").test(s)) ? "LUAR NEGARA" : "TEMPATAN";
}

function mapContractRows(rows) {
  return rows.map((r, idx) => {
    const itemName = r["item"] || r["nama ubat di dalam phis"] || r["jenama"] || "";
    const brand = r["jenama"] || "";
    const mal = r["no. pendaftaran produk"] || r["no. pendaftaran"] || "";
    const mfr = r["buatan/ pengilang"] || r["negara pengilang"] || "";
    const country = r["negara pengilang"] || "";
    const supplier = r["pembekal"] || "";
    const contractNo = r["no kontrak"] || "";
    const contractEnd = r["kontrak tamat"] || "";
    const risk = r["risiko jurang bekalan (semakan)"] || "";
    const fukkmGroup = r["fukkm system/group"] || r["status pool"] || "";

    if (!itemName && !brand && !mal) return null;

    const title = itemName || brand;
    const subtitle = brand && itemName && brand.toLowerCase() !== itemName.toLowerCase() ? `Jenama: ${brand}` : "";
    const origin = detectOriginFromText(`${mfr} ${country}`);

    return {
      id: `C-LIVE-${idx + 1}`,
      cat: "Kontrak Aktif (Sheet)",
      origin,
      title,
      subtitle,
      manufacturer: mfr || country,
      address: country,
      holder: supplier,
      holderAddress: "",
      phone: "",
      regNo: mal,
      contractNo,
      contractEnd,
      risk,
      fukkmStatus: fukkmGroup,
      indication: ""
    };
  }).filter(Boolean);
}

async function syncLiveSheet() {
  const url = (els.liveSheetUrlInput.value || "").trim();
  if (!url) return;
  els.liveSyncBadge.textContent = "Menyegerak...";
  els.liveSyncBadge.className = "sync-pill";

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const csvText = await res.text();
    const lines = csvText.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 2) throw new Error("Tiada baris data");

    const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().trim());
    const rows = lines.slice(1).map((line) => {
      const vals = parseCsvLine(line);
      const obj = {};
      headers.forEach((h, i) => { obj[h] = vals[i] || ""; });
      return obj;
    });

    state.liveContractData = mapContractRows(rows);
    rebuildCombinedData();
    els.liveSyncBadge.textContent = `Live: ${state.liveContractData.length} kontrak`;
    els.liveSyncBadge.className = "sync-pill live-ok";
    render();
  } catch (err) {
    els.liveSyncBadge.textContent = "Data Asas + Seed Sedia";
    els.liveSyncBadge.className = "sync-pill live-err";
    render();
  }
}

async function init() {
  state.overrides = loadOverrides();
  try {
    const prodRes = await fetch("./data/products.json");
    if (!prodRes.ok) throw new Error("Gagal memuatkan data");
    state.baseData = await prodRes.json();

    try {
      const bbRes = await fetch("./data/open_bluebook.json");
      if (bbRes && bbRes.ok) {
        state.openBluebookSeed = await bbRes.json();
      }
    } catch {}

    rebuildCombinedData();
    render();
    syncLiveSheet();
  } catch (err) {
    els.statusBanner.className = "status-banner status-empty";
    els.statusTitle.textContent = "Ralat memuatkan data";
    els.statusDesc.textContent = "Pastikan data/products.json dimuat naik ke GitHub repository dengan betul.";
  }
}

function originLabel(origin) {
  if (origin === "LUAR NEGARA") {
    return state.lang === "en" ? "FOREIGN MANUFACTURER" : "PEMBUAT LUAR NEGARA";
  }
  return state.lang === "en" ? "LOCAL MANUFACTURER" : "PEMBUAT TEMPATAN";
}

function formatSummaryText(item) {
  return [
    `Item: ${item.title}`,
    item.subtitle ? `Info Tambahan: ${item.subtitle}` : null,
    `Status Pembuat: ${originLabel(item.origin)}`,
    `Status FUKKM / Formulari: ${item.fukkmStatus || "Belum diisi"}`,
    `Indikasi (Open Bluebook): ${item.indication || "Belum diisi"}`,
    item.contractNo ? `No. Kontrak: ${item.contractNo}` : null,
    item.holder ? `Pembekal: ${item.holder}` : null,
    item.contractEnd ? `Kontrak Tamat: ${item.contractEnd}` : null,
    item.risk ? `Risiko Bekalan: ${item.risk}` : null,
    `Kategori: ${item.cat}`,
    `Pembuat / Syarikat: ${item.manufacturer || "-"}`,
    `No. Pendaftaran / Rujukan: ${item.regNo || "-"}`,
    `Telefon: ${item.phone || "-"}`,
    `Alamat: ${item.address || "-"}`,
    `Rujukan Quest3+ NPRA: ${QUEST3_URL}`
  ].filter(Boolean).join("\n");
}

function openModal(item) {
  state.selectedItem = item;
  els.modalTitle.textContent = item.title;
  const rows = [
    ["Status Pembuat", originLabel(item.origin)],
    ["Status FUKKM / Formulari", item.fukkmStatus || "Belum diisi"],
    ["Indikasi (Open Bluebook)", item.indication || "Belum diisi"],
    ["No. Kontrak", item.contractNo],
    ["Pembekal", item.holder],
    ["Kontrak Tamat", item.contractEnd],
    ["Risiko Jurang Bekalan", item.risk],
    ["Kategori", item.cat],
    ["Info Tambahan", item.subtitle],
    ["Pembuat / Pengilang", item.manufacturer],
    ["No. Pendaftaran / Rujukan", item.regNo],
    ["No. Dihubungi", item.phone],
    ["Alamat / Negara", item.address]
  ].filter(([, v]) => v);

  els.modalBody.innerHTML = rows.map(([label, val]) => `
    <div class="detail-row">
      <div class="detail-label">${label}</div>
      <div>${val}</div>
    </div>
  `).join("");

  els.fukkmInput.value = item.fukkmStatus || "";
  els.indicationInput.value = item.indication || "";
  els.modalBackdrop.classList.remove("hidden");
}

function closeModal() {
  els.modalBackdrop.classList.add("hidden");
  state.selectedItem = null;
}

function applyExternalBluebookRows(rows) {
  let matchedCount = 0;
  for (const r of rows) {
    const keyName = (r.item || r.title || r.drug || r.name || r.matchkey || "").toLowerCase().trim();
    const regKey = (r.regno || r.mal || "").toLowerCase().trim();
    const fukkmVal = (r.fukkm || r.fukkmstatus || r.formulary || "").trim();
    const indVal = (r.indication || r.indikasi || "").trim();
    if (!fukkmVal && !indVal) continue;

    for (const item of state.data) {
      const titleMatch = keyName && item.title.toLowerCase().includes(keyName);
      const subMatch = keyName && item.subtitle && item.subtitle.toLowerCase().includes(keyName);
      const regMatch = regKey && item.regNo && item.regNo.toLowerCase().includes(regKey);
      if (titleMatch || subMatch || regMatch) {
        state.overrides[item.id] = {
          fukkmStatus: fukkmVal || item.fukkmStatus,
          indication: indVal || item.indication
        };
        matchedCount++;
      }
    }
  }
  saveOverrides();
  rebuildCombinedData();
  render();
  alert(`Selesai mengimport & memadankan ${matchedCount} rekod Open Bluebook / FUKKM.`);
}

function handleFileUpload(file) {
  const reader = new FileReader();
  reader.onload = (e) => {
    const text = String(e.target.result || "");
    if (file.name.toLowerCase().endsWith(".json")) {
      try {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed)) applyExternalBluebookRows(parsed);
      } catch {
        alert("Fail JSON tidak sah.");
      }
      return;
    }
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 2) return;
    const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ""));
    const parsedRows = lines.slice(1).map((line) => {
      const vals = parseCsvLine(line);
      const obj = {};
      headers.forEach((h, i) => { obj[h] = vals[i] || ""; });
      return obj;
    });
    applyExternalBluebookRows(parsedRows);
  };
  reader.readAsText(file);
}

function exportOpenBluebookJson() {
  const exported = Object.entries(state.overrides).map(([id, val]) => ({
    id,
    fukkmStatus: val.fukkmStatus || "",
    indication: val.indication || ""
  }));
  const blob = new Blob([JSON.stringify(exported, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "open-bluebook-contributions.json";
  a.click();
  URL.revokeObjectURL(url);
}

function render() {
  const q = state.query.trim().toLowerCase();
  els.clearBtn.classList.toggle("hidden", !state.query);

  const filteredPool = state.data.filter((item) => {
    const catOk = state.cat === "ALL" || item.cat === state.cat;
    const originOk = state.origin === "ALL" || item.origin === state.origin;
    return catOk && originOk;
  });

  if (!q) {
    els.statusBanner.className = "status-banner status-idle";
    els.statusTitle.textContent = `${filteredPool.length.toLocaleString()} rekod tersedia`;
    els.statusDesc.textContent = "Taip kata kunci untuk menyemak Pembuat Tempatan / Luar Negara, 3.Kontrak Ubat Aktif, dan Open Bluebook.";
    els.quest3Helper.classList.remove("hidden");
    els.resultsList.innerHTML = "";
    return;
  }

  const terms = q.split(/\s+/).filter(Boolean);
  const matches = filteredPool.filter((item) => {
    const haystack = [
      item.title,
      item.subtitle,
      item.manufacturer,
      item.address,
      item.holder,
      item.regNo,
      item.contractNo,
      item.cat,
      item.origin,
      item.fukkmStatus,
      item.indication
    ].join(" ").toLowerCase();
    return terms.every((t) => haystack.includes(t));
  });

  if (matches.length > 0) {
    const localCount = matches.filter((m) => m.origin === "TEMPATAN").length;
    const foreignCount = matches.filter((m) => m.origin === "LUAR NEGARA").length;
    els.statusBanner.className = "status-banner status-found";
    els.statusTitle.textContent = `ADA DALAM SENARAI (${matches.length.toLocaleString()} hasil)`;
    els.statusDesc.textContent = `Ditemui ${localCount} rekod Pembuat Tempatan dan ${foreignCount} rekod Pembuat Luar Negara untuk "${state.query.trim()}".`;
    els.quest3Helper.classList.remove("hidden");
  } else {
    els.statusBanner.className = "status-banner status-empty";
    els.statusTitle.textContent = `TIADA DALAM SENARAI`;
    els.statusDesc.textContent = `Tiada rekod ditemui untuk "${state.query.trim()}". Cuba kata kunci ringkas atau semak Quest3+ NPRA.`;
    els.quest3Helper.classList.remove("hidden");
  }

  const limited = matches.slice(0, 60);
  els.resultsList.innerHTML = limited.map((item, idx) => {
    const isForeign = item.origin === "LUAR NEGARA";
    const originBadgeClass = isForeign ? "badge badge-foreign" : "badge badge-local";
    const fukkmBadgeText = item.fukkmStatus ? `FUKKM: ${item.fukkmStatus}` : "FUKKM: Belum diisi";
    const indicationText = item.indication
      ? `Indikasi (Open Bluebook): ${item.indication}`
      : "Indikasi (Open Bluebook): Belum diisi — klik 'Lihat Butiran & Bluebook' untuk isi/kemas kini.";

    const contractSummary = (item.contractNo || item.holder || item.contractEnd || item.risk)
      ? `<div class="card-contract">
          ${item.holder ? `<strong>Pembekal:</strong> ${item.holder} • ` : ""}
          ${item.contractNo ? `<strong>Kontrak:</strong> ${item.contractNo} • ` : ""}
          ${item.contractEnd ? `<strong>Tamat:</strong> ${item.contractEnd}` : ""}
          ${item.risk ? `<br/><strong>Risiko Bekalan:</strong> ${item.risk}` : ""}
        </div>`
      : "";

    return `
      <article class="card">
        <div class="card-top">
          <div class="badges-left">
            <span class="${originBadgeClass}">${originLabel(item.origin)}</span>
            <span class="badge badge-fukkm">${fukkmBadgeText}</span>
            <span class="badge">${item.cat}</span>
          </div>
          <span style="font-size:0.8rem;color:#64748b;">${item.regNo || "-"}</span>
        </div>
        <h3 class="card-title">${item.title}</h3>
        ${item.subtitle ? `<div class="card-sub">${item.subtitle}</div>` : ""}
        <div class="card-mfr"><strong>Pembuat:</strong> ${item.manufacturer || "-"}</div>
        ${contractSummary}
        <div class="card-indication">${indicationText}</div>
        <div class="card-actions">
          <button class="btn btn-primary" data-detail-idx="${idx}" type="button">Lihat Butiran &amp; Bluebook</button>
          <button class="btn btn-secondary" data-copy-idx="${idx}" type="button">Salin Info</button>
          <a
            class="btn btn-ghost link-btn"
            href="${QUEST3_URL}"
            target="_blank"
            rel="noopener noreferrer"
          >Quest3+ ↗</a>
        </div>
      </article>
    `;
  }).join("");

  els.resultsList.querySelectorAll("[data-detail-idx]").forEach((btn) => {
    btn.addEventListener("click", () => openModal(limited[Number(btn.dataset.detailIdx)]));
  });

  els.resultsList.querySelectorAll("[data-copy-idx]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const item = limited[Number(btn.dataset.copyIdx)];
      await navigator.clipboard.writeText(formatSummaryText(item));
      const oldText = btn.textContent;
      btn.textContent = "Disalin ✓";
      setTimeout(() => { btn.textContent = oldText; }, 1200);
    });
  });
}

els.syncLiveBtn.addEventListener("click", syncLiveSheet);

els.saveFukkmBtn.addEventListener("click", () => {
  if (!state.selectedItem) return;
  const fukkmVal = els.fukkmInput.value.trim();
  const indVal = els.indicationInput.value.trim();
  state.overrides[state.selectedItem.id] = {
    fukkmStatus: fukkmVal,
    indication: indVal
  };
  saveOverrides();
  rebuildCombinedData();
  const updated = state.data.find((d) => d.id === state.selectedItem.id);
  render();
  if (updated) openModal(updated);
  els.saveFukkmBtn.textContent = "Tersimpan ✓";
  setTimeout(() => { els.saveFukkmBtn.textContent = "Simpan ke Browser"; }, 1200);
});

els.exportJsonBtn.addEventListener("click", exportOpenBluebookJson);
els.uploadDataBtn.addEventListener("click", () => els.dataFileInput.click());
els.dataFileInput.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (file) handleFileUpload(file);
  e.target.value = "";
});

els.searchInput.addEventListener("input", (e) => {
  state.query = e.target.value;
  render();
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

els.originFilterGroup.addEventListener("click", (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  els.originFilterGroup.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
  chip.classList.add("active");
  state.origin = chip.dataset.origin;
  render();
});

els.closeModalBtn.addEventListener("click", closeModal);
els.modalBackdrop.addEventListener("click", (e) => {
  if (e.target === els.modalBackdrop) closeModal();
});

els.copyModalBtn.addEventListener("click", async () => {
  if (!state.selectedItem) return;
  await navigator.clipboard.writeText(formatSummaryText(state.selectedItem));
  els.copyModalBtn.textContent = "Disalin ✓";
  setTimeout(() => { els.copyModalBtn.textContent = "Salin Info"; }, 1200);
});

els.langBtn.addEventListener("click", () => {
  state.lang = state.lang === "ms" ? "en" : "ms";
  els.langBtn.textContent = state.lang === "ms" ? "EN" : "MS";
  if (state.lang === "en") {
    els.searchInput.placeholder = "Type product name, active ingredient, FUKKM/indication, MAL no., supplier, or manufacturer...";
  } else {
    els.searchInput.placeholder = "Taip nama produk, bahan aktif, FUKKM/indikasi, no. MAL, pembekal, atau pengilang...";
  }
  render();
});

init();
