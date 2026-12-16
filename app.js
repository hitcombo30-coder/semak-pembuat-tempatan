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
  if (hay.includes("malaysia")) return true;
  const foreignIndicators = [
    "india", "germany", "france", "united states", "usa", "china",
    "slovenia", "italy", "spain", "united kingdom", "uk", "thailand",
    "indonesia", "canada", "switzerland", "sweden", "austria", "greece",
    "cyprus", "denmark", "romania", "belgium"
  ];
  return !foreignIndicators.some((c) => hay.includes(c));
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
  };
  reader.readAsText(file);
}

function findContractForItem(item) {
  const rawMal = normKey(item.malNo || item.regNo);
  if (rawMal) {
    for (const k of [rawMal, rawMal.slice(0, 12)]) {
      if (k && state.contractByMal.has(k)) {
        return state.contractByMal.get(k);
      }
    }
  }
  const searchStr = `${item.title} ${item.subtitle}`.toLowerCase();
  const firstWord = (item.subtitle || item.title).toLowerCase().split(/\s+/)[0] || "";
  if (firstWord.length >= 4) {
    const found = state.contractByName.find((c) => c.key.includes(firstWord) || searchStr.includes(c.key.slice(0, 14)));
    if (found) return found.entry;
  }
  return null;
}

function findBluebookByText(textStr) {
  const hay = String(textStr || "").toLowerCase();
  for (const bb of state.bluebookList) {
    const k = String(bb.drugKey || "").toLowerCase().trim();
    if (k && hay.includes(k)) {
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
    if (cRes && cRes.ok) {
      indexContracts(await cRes.json());
    }
    prepareSearchIndex();
    render();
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
  const q = state.query.trim().toLowerCase();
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

  const bbDirectMatches = totalCount === 0
    ? state.bluebookList.filter((bb) => {
        const k = String(bb.drugKey || "").toLowerCase().trim();
        return k && (q.includes(k) || k.includes(q));
      })
    : [];

  els.statusTitle.textContent = `${totalCount.toLocaleString()} results found for "${escapeHtml(state.query.trim())}"`;
  els.statusDesc.textContent = totalCount > 0
    ? `Showing ${prodMatches.length} manufacturer records and ${contractMatches.length} APPL / Contract records.`
    : (bbDirectMatches.length > 0
        ? "Not found in manufacturer or APPL/Contract lists — showing indication reference."
        : "No matching records found for this query.");

  const prodCardsHtml = prodMatches.slice(0, 50).map((item) => {
    const uid = item._uid;
    const isLocal = isLocalManufacturer(item.manufacturer, "");
    const mfrType = isLocal ? "Local" : "Import";
    const companyName = cleanCompanyOnly(item.manufacturer) || "-";
    const c = findContractForItem(item);
    const statusLabel = classifyContractOrApplStatus(c);
    const bb = findBluebookByText(`${item.title} ${item.subtitle}`);
    const simpleIndication = bb ? toSimpleIndication(bb.indication) : "Not available";
    const fullDrugName = item.subtitle ? `${item.title} (${item.subtitle})` : item.title;
    const fukkmLabel = (c && c.fukkmGroup) || (bb && bb.fukkmStatus) || "Check FUKKM Portal";

    const detailHtml = `
      <div class="panel panel-mfr">
        <strong>Manufacturer:</strong> ${escapeHtml(companyName)} (${escapeHtml(mfrType)})<br/>
        ${item.address ? `<span>Address: ${escapeHtml(item.address)}</span><br/>` : ""}
        ${item.holder ? `<span>Registration Holder: ${escapeHtml(item.holder)}</span><br/>` : ""}
        ${item.phone ? `<span>Phone: ${escapeHtml(item.phone)}</span>` : ""}
      </div>
      <div class="panel panel-bb">
        <strong>Indication:</strong> ${escapeHtml(bb ? (bb.indication || "-") : "No matching indication entry in current reference file.")}
        ${bb?.source ? `<br/><span style="font-size:0.78rem;opacity:0.85;">Source: ${escapeHtml(bb.source)}</span>` : ""}
      </div>
      <div class="panel panel-contract">
        ${c
          ? `<strong>APPL / Contract Status (${escapeHtml(statusLabel)}):</strong><br/>
             Reference No.: <strong>${escapeHtml(c.contractNo || c.kodProduk || "-")}</strong> • Start: <strong>${escapeHtml(c.contractStart || "-")}</strong> • End: <strong>${escapeHtml(c.contractEnd || "-")}</strong> • Supplier: <strong>${escapeHtml(c.supplier || "-")}</strong><br/>
             ${(c.packaging || c.sku || c.moq || c.priceRm) ? `Packaging/SKU: <strong>${escapeHtml(c.packaging || "-")}</strong> (${escapeHtml(c.sku || "-")}, MOQ: ${escapeHtml(c.moq || "-")}) • Price/SKU: <strong>${escapeHtml(c.priceRm ? "RM " + c.priceRm : "-")}</strong><br/>` : ""}
             Status: <strong>${escapeHtml(c.status || "-")}</strong>`
          : `<strong>Status:</strong> None (no matching APPL or Contract record).`
        }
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
    const isLocal = isLocalManufacturer(c.manufacturer, c.country);
    const mfrType = isLocal ? "Local" : "Import";
    const companyName = cleanCompanyOnly(c.manufacturer) || "-";
    const statusLabel = classifyContractOrApplStatus(c);
    const bb = findBluebookByText(`${c.item} ${c.brand}`);
    const simpleIndication = bb ? toSimpleIndication(bb.indication) : "Not available";
    const cleanBrand = c.brand ? c.brand.replace(/\r?\n/g, " • ") : "";
    const fullDrugName = cleanBrand ? `${c.item || cleanBrand} (${cleanBrand})` : (c.item || cleanBrand);
    const fukkmLabel = c.fukkmGroup || (bb && bb.fukkmStatus) || "Check FUKKM Portal";

    const detailHtml = `
      <div class="panel panel-mfr">
        <strong>Manufacturer:</strong> ${escapeHtml(companyName)} (${escapeHtml(mfrType)})
      </div>
      <div class="panel panel-bb">
        <strong>Indication:</strong> ${escapeHtml(bb ? (bb.indication || "-") : "No matching indication entry in current reference file.")}
        ${bb?.source ? `<br/><span style="font-size:0.78rem;opacity:0.85;">Source: ${escapeHtml(bb.source)}</span>` : ""}
      </div>
      <div class="panel panel-contract">
        <strong>APPL / Contract Status (${escapeHtml(statusLabel)}):</strong><br/>
        Reference No.: <strong>${escapeHtml(c.contractNo || c.kodProduk || "-")}</strong> • Start: <strong>${escapeHtml(c.contractStart || "-")}</strong> • End: <strong>${escapeHtml(c.contractEnd || "-")}</strong><br/>
        Supplier: <strong>${escapeHtml(c.supplier || "-")}</strong> • Manufacturer: <strong>${escapeHtml(c.manufacturer || "-")}</strong><br/>
        ${(c.packaging || c.sku || c.moq || c.priceRm) ? `Packaging/SKU: <strong>${escapeHtml(c.packaging || "-")}</strong> (${escapeHtml(c.sku || "-")}, MOQ: ${escapeHtml(c.moq || "-")}) • Price/SKU: <strong>${escapeHtml(c.priceRm ? "RM " + c.priceRm : "-")}</strong><br/>` : ""}
        ${c.supplyDate ? `Supply Date: <strong>${escapeHtml(c.supplyDate)}</strong><br/>` : ""}
        Status: <strong>${escapeHtml(c.status || "-")}</strong>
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

    const detailHtml = `
      <div class="panel panel-mfr">
        <strong>Manufacturer:</strong> Import (Not in local manufacturer list)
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

init();
