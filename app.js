const QUEST3_URL = "https://quest3plus.bpfk.gov.my/pmo2/index.php";

const state = {
  baseData: [],
  liveContractData: [],
  data: [],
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
  modalBackdrop: document.getElementById("modalBackdrop"),
  modalTitle: document.getElementById("modalTitle"),
  modalBody: document.getElementById("modalBody"),
  closeModalBtn: document.getElementById("closeModalBtn"),
  copyModalBtn: document.getElementById("copyModalBtn")
};

function rebuildCombinedData() {
  state.data = [...state.baseData, ...state.liveContractData];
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
      fukkmStatus: fukkmGroup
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
    els.liveSyncBadge.textContent = "Data Asas Dimuatkan";
    els.liveSyncBadge.className = "sync-pill live-err";
    render();
  }
}

async function init() {
  try {
    const prodRes = await fetch("./data/products.json");
    if (!prodRes.ok) throw new Error("Gagal memuatkan data");
    state.baseData = await prodRes.json();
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
    item.subtitle ? `Kekuatan / Bentuk / Jenama: ${item.subtitle}` : null,
    `Status Pembuat: ${originLabel(item.origin)}`,
    item.fukkmStatus ? `Kumpulan FUKKM / ATC: ${item.fukkmStatus}` : null,
    item.contractNo ? `No. Kontrak: ${item.contractNo}` : null,
    item.holder ? `Pembekal / Pemegang: ${item.holder}` : null,
    item.contractEnd ? `Kontrak Tamat: ${item.contractEnd}` : null,
    item.risk ? `Risiko Bekalan: ${item.risk}` : null,
    `Kategori: ${item.cat}`,
    `Pembuat / Syarikat: ${item.manufacturer || "-"}`,
    `No. Pendaftaran / Rujukan: ${item.regNo || "-"}`,
    `Telefon: ${item.phone || "-"}`,
    `Alamat / Negara: ${item.address || "-"}`,
    `Rujukan Quest3+ NPRA: ${QUEST3_URL}`
  ].filter(Boolean).join("\n");
}

function openModal(item) {
  state.selectedItem = item;
  els.modalTitle.textContent = item.title;
  const rows = [
    ["Status Pembuat", originLabel(item.origin)],
    ["Kumpulan FUKKM / ATC", item.fukkmStatus],
    ["No. Kontrak", item.contractNo],
    ["Pembekal / Pemegang", item.holder],
    ["Kontrak Tamat", item.contractEnd],
    ["Risiko Jurang Bekalan", item.risk],
    ["Kategori", item.cat],
    ["Kekuatan / Bentuk / Jenama", item.subtitle],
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

  els.modalBackdrop.classList.remove("hidden");
}

function closeModal() {
  els.modalBackdrop.classList.add("hidden");
  state.selectedItem = null;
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
    els.statusDesc.textContent = "Taip kata kunci untuk menyemak Pembuat Tempatan / Luar Negara dan rekod 3.Kontrak Ubat Aktif.";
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
      item.fukkmStatus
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
            ${item.fukkmStatus ? `<span class="badge badge-fukkm">${item.fukkmStatus}</span>` : ""}
            <span class="badge">${item.cat}</span>
          </div>
          <span style="font-size:0.8rem;color:#64748b;">${item.regNo || "-"}</span>
        </div>
        <h3 class="card-title">${item.title}</h3>
        ${item.subtitle ? `<div class="card-sub">${item.subtitle}</div>` : ""}
        <div class="card-mfr"><strong>Pembuat:</strong> ${item.manufacturer || "-"}</div>
        ${contractSummary}
        <div class="card-actions">
          <button class="btn btn-primary" data-detail-idx="${idx}" type="button">Lihat Butiran</button>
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
    els.searchInput.placeholder = "Type product name, dosage/strength, MAL no., supplier, or manufacturer...";
  } else {
    els.searchInput.placeholder = "Taip nama produk, kekuatan/dos, no. MAL, pembekal, atau pengilang...";
  }
  render();
});

init();
