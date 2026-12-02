const I18N = {
  ms: {
    pageTitle: "Maklumat Ubat dan Produk Konsumabel",
    mainTitle: "Maklumat Ubat dan Produk Konsumabel",
    subtitle: "Pembuat Tempatan (Excel) + Kontrak Aktif & APPL 2026 + Open Bluebook + FUKKM & NPRA",
    importBtn: "+ Import Kontrak (CSV/XLSX/Teks)",
    pillContractReady: "Kontrak: Snapshot Sedia (Boleh import CSV/JSON)",
    pillContractCount: (n) => `Kontrak: ${n} rekod dimuatkan`,
    pillBbReady: "Open Bluebook: Sedia",
    pillBbCount: (n) => `Open Bluebook: ${n} entri`,
    searchPlaceholder: "Taip nama produk, bahan aktif, no. MAL, pembekal, atau pengilang...",
    searchBtn: "Cari",
    clearBtn: "Padam",
    cats: {
      "ALL": "Semua Kategori",
      "Farmaseutikal": "Farmaseutikal",
      "Peralatan Perubatan": "Peralatan Perubatan",
      "Peralatan Pergigian": "Peralatan Pergigian",
      "Reagen": "Reagen",
      "Konsumabel": "Konsumabel"
    },
    readyTitle: "Sedia untuk carian",
    loadingDesc: "Memuatkan data pembuat tempatan...",
    errorTitle: "Ralat memuatkan data",
    errorDesc: "Pastikan fail data/products.json wujud di repository GitHub Pages.",
    invalidJson: "Fail JSON tidak sah.",
    availTitle: (n) => `${n.toLocaleString()} rekod pembuat tempatan tersedia`,
    availDesc: "Taip kata kunci untuk memaparkan maklumat Pembuat Tempatan (Excel), Kontrak (termasuk ubat kontrak yang tiada dalam Excel pembuat tempatan), Open Bluebook, serta pautan FUKKM & NPRA.",
    foundTitle: (n, q) => `${n.toLocaleString()} hasil ditemui untuk "${q}"`,
    foundDesc: (p, c) => `Memaparkan ${p} rekod pembuat tempatan (Excel) dan ${c} rekod kontrak sahaja (tiada dalam Excel pembuat tempatan).`,
    bbRefDesc: "Tiada dalam Excel pembuat tempatan atau kontrak semasa — memaparkan rujukan indikasi & pautan semakan FUKKM / NPRA.",
    noMatchDesc: "Tiada padanan dalam senarai pembuat tempatan atau rekod kontrak bagi kata kunci ini.",
    badgeLocal: "PEMBUAT TEMPATAN",
    badgeContractOnly: "REKOD KONTRAK SAHAJA",
    badgeBbOnly: "RUJUKAN INDIKASI SAHAJA",
    badgeOutside: "Luar Senarai Pembuat Tempatan / Kontrak",
    sec1Title: "1. Pembuat Tempatan (Excel):",
    sec1None: "Tiada dalam senarai Excel pembuat tempatan (pengilang kontrak direkodkan:",
    sec1BbNone: "Tiada rekod dalam senarai pembuat tempatan semasa.",
    addrLabel: "Alamat:",
    holderLabel: "Pemegang Pendaftaran:",
    phoneLabel: "Telefon:",
    brandLabel: "Jenama:",
    sec2Title: "2. Indikasi (Open Bluebook):",
    sec2None: "Tiada entri indikasi sepadan dalam fail Open Bluebook semasa.",
    sourceLabel: "Sumber:",
    sec3Title: "3. Status Kontrak / APPL:",
    sec3ContractNoneTitle: "3. Status Kontrak:",
    sec3ContractNoneDesc: "Tiada padanan dalam snapshot kontrak semasa (boleh import CSV/JSON jika ada fail eksport).",
    sec3BbNone: "Tiada rekod sepadan dalam snapshot kontrak / APPL 2026 semasa.",
    refNoLabel: "No. Kontrak / Rujukan:",
    startLabel: "Mula:",
    endLabel: "Tamat:",
    supplierLabel: "Pembekal:",
    brandMfrLabel: "Jenama/Pengilang:",
    mfrShortLabel: "Pengilang:",
    pkgLabel: "Pembungkusan/SKU:",
    priceLabel: "Harga/SKU:",
    supplyDateLabel: "Tarikh Pembekalan / Kuatkuasa:",
    statusLabel: "Status:",
    riskLabel: "Risiko / Catatan:",
    sec4Title: "4. FUKKM & NPRA:",
    fukkmDefault: "Semak di Portal FUKKM",
    openFukkm: "Buka Portal FUKKM ↗",
    openQuest3: "Semak Quest3+ NPRA ↗"
  },
  en: {
    pageTitle: "Medicine and Consumable Products Information",
    mainTitle: "Medicine and Consumable Products Information",
    subtitle: "Local Manufacturer (Excel) + Active Contracts & APPL 2026 + Open Bluebook + FUKKM & NPRA",
    importBtn: "+ Import Contract (CSV/XLSX/Text)",
    pillContractReady: "Contracts: Snapshot Ready (CSV/JSON import supported)",
    pillContractCount: (n) => `Contracts: ${n} records loaded`,
    pillBbReady: "Open Bluebook: Ready",
    pillBbCount: (n) => `Open Bluebook: ${n} entries`,
    searchPlaceholder: "Type product name, active ingredient, MAL no., supplier, or manufacturer...",
    searchBtn: "Search",
    clearBtn: "Clear",
    cats: {
      "ALL": "All Categories",
      "Farmaseutikal": "Pharmaceutical",
      "Peralatan Perubatan": "Medical Devices",
      "Peralatan Pergigian": "Dental Devices",
      "Reagen": "Reagents",
      "Konsumabel": "Consumables"
    },
    readyTitle: "Ready to search",
    loadingDesc: "Loading local manufacturer data...",
    errorTitle: "Error loading data",
    errorDesc: "Please ensure data/products.json exists in the GitHub Pages repository.",
    invalidJson: "Invalid JSON file.",
    availTitle: (n) => `${n.toLocaleString()} local manufacturer records available`,
    availDesc: "Type keywords to display Local Manufacturer (Excel), Contracts (including contract drugs not in local manufacturer Excel), Open Bluebook, and FUKKM & NPRA links.",
    foundTitle: (n, q) => `${n.toLocaleString()} results found for "${q}"`,
    foundDesc: (p, c) => `Showing ${p} local manufacturer (Excel) records and ${c} contract-only records (not in local manufacturer Excel).`,
    bbRefDesc: "Not in local manufacturer Excel or current contracts — showing indication reference & FUKKM / NPRA links.",
    noMatchDesc: "No match in local manufacturer or contract records for this keyword.",
    badgeLocal: "LOCAL MANUFACTURER",
    badgeContractOnly: "CONTRACT RECORD ONLY",
    badgeBbOnly: "INDICATION REFERENCE ONLY",
    badgeOutside: "Outside Local Manufacturer / Contract List",
    sec1Title: "1. Local Manufacturer (Excel):",
    sec1None: "Not in local manufacturer Excel list (contract manufacturer recorded:",
    sec1BbNone: "No record in current local manufacturer list.",
    addrLabel: "Address:",
    holderLabel: "Registration Holder:",
    phoneLabel: "Phone:",
    brandLabel: "Brand:",
    sec2Title: "2. Indication (Open Bluebook):",
    sec2None: "No matching indication entry in current Open Bluebook file.",
    sourceLabel: "Source:",
    sec3Title: "3. Contract / APPL Status:",
    sec3ContractNoneTitle: "3. Contract Status:",
    sec3ContractNoneDesc: "No match in current contract snapshot (you may import CSV/JSON if export file is available).",
    sec3BbNone: "No matching record in current contract / APPL 2026 snapshot.",
    refNoLabel: "Contract / Ref. No.:",
    startLabel: "Start:",
    endLabel: "End:",
    supplierLabel: "Supplier:",
    brandMfrLabel: "Brand/Manufacturer:",
    mfrShortLabel: "Manufacturer:",
    pkgLabel: "Packaging/SKU:",
    priceLabel: "Price/SKU:",
    supplyDateLabel: "Supply / Effective Date:",
    statusLabel: "Status:",
    riskLabel: "Risk / Notes:",
    sec4Title: "4. FUKKM & NPRA:",
    fukkmDefault: "Check on FUKKM Portal",
    openFukkm: "Open FUKKM Portal ↗",
    openQuest3: "Check Quest3+ NPRA ↗"
  }
};

function t() {
  return I18N[state.lang] || I18N.ms;
}

function applyStaticLang() {
  const tr = t();
  document.documentElement.lang = state.lang;
  document.title = tr.pageTitle;
  const h1El = document.querySelector("h1");
  const subEl = document.querySelector(".subtitle");
  const searchBtnEl = document.getElementById("searchBtn");
  if (h1El) h1El.textContent = tr.mainTitle;
  if (subEl) subEl.textContent = tr.subtitle;
  if (els.importContractBtn) els.importContractBtn.textContent = tr.importBtn;
  if (els.searchInput) els.searchInput.placeholder = tr.searchPlaceholder;
  if (searchBtnEl) searchBtnEl.textContent = tr.searchBtn;
  if (els.clearBtn) els.clearBtn.textContent = tr.clearBtn;
  if (els.contractPill) {
    els.contractPill.textContent = state.contractsList.length > 0
      ? tr.pillContractCount(state.contractsList.length)
      : tr.pillContractReady;
  }
  if (els.bbPill) {
    els.bbPill.textContent = state.bluebookList.length > 0
      ? tr.pillBbCount(state.bluebookList.length)
      : tr.pillBbReady;
  }
  if (els.catFilterGroup) {
    els.catFilterGroup.querySelectorAll(".chip").forEach((chip) => {
      const k = chip.dataset.cat;
      if (tr.cats[k]) chip.textContent = tr.cats[k];
    });
  }
}

const FUKKM_URL = "https://pharmacy.moh.gov.my/en/apps/fukkm";
const QUEST3_URL = "https://quest3plus.bpfk.gov.my/pmo2/index.php";

const state = {
  products: [],
  contractsList: [],
  contractByMal: new Map(),
  contractByName: [],
  bluebookList: [],
  query: "",
  cat: "ALL",
  lang: "ms"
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
  bbPill: document.getElementById("bbPill"),
  langBtn: document.getElementById("langBtn")
};

function normKey(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function indexContracts(list) {
  const malMap = new Map();
  const nameArr = [];
  const cleanList = [];

  for (const row of list) {
    const item = row.item || row.nama || row.jenama || "";
    const mal = row.mal || row.regNo || "";
    const entry = {
      item,
      brand: row.brand || row.jenama || "",
      mal,
      kodProduk: row.kodProduk || "",
      packaging: row.packaging || "",
      sku: row.sku || "",
      moq: row.moq || "",
      priceRm: row.priceRm || "",
      supplyDate: row.supplyDate || "",
      notes: row.notes || "",
      contractNo: row.contractNo || "",
      contractStart: row.contractStart || "",
      contractEnd: row.contractEnd || "",
      status: row.status || "AKTIF",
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
  els.contractPill.textContent = t().pillContractCount(cleanList.length);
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
        alert(t().invalidJson);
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
        status: r["status kontrak semasa"] || r["status pembaharuan (indikator warna)"] || "AKTIF",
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
  for (const p of state.products) {
    p._malNorm = normKey(p.malNo || p.regNo);
    p._nameHay = `${p.title || ""} ${p.subtitle || ""}`.toLowerCase();
    p._search = [p.title, p.subtitle, p.manufacturer, p.address, p.holder, p.regNo, p.cat].join(" ").toLowerCase();
  }
  for (const c of state.contractsList) {
    const cMal = normKey(c.mal);
    const cMal12 = cMal.slice(0, 12);
    const cWord = (c.item || "").toLowerCase().split(/[\s/+]+/)[0] || "";
    c._search = [c.item, c.brand, c.mal, c.kodProduk, c.contractNo, c.supplier, c.manufacturer, c.fukkmGroup, c.status, c.notes].join(" ").toLowerCase();
    c._hasLocalMatch = state.products.some((p) => {
      if (p._malNorm && cMal && (p._malNorm === cMal || (cMal12 && p._malNorm.slice(0, 12) === cMal12))) {
        return true;
      }
      return cWord.length >= 4 && p._nameHay.includes(cWord);
    });
  }
}

async function init() {
  try {
    const [prodRes, bbRes, cRes] = await Promise.all([
      fetch("./data/products.json"),
      fetch("./data/open_bluebook_indications.json"),
      fetch("./data/contracts_snapshot.json")
    ]);
    if (!prodRes.ok) throw new Error("Gagal memuatkan data");
    state.products = await prodRes.json();
    if (bbRes && bbRes.ok) {
      state.bluebookList = await bbRes.json();
      els.bbPill.textContent = t().pillBbCount(state.bluebookList.length);
    }
    if (cRes && cRes.ok) {
      indexContracts(await cRes.json());
    }
    prepareSearchIndex();
    render();
  } catch {
    els.statusTitle.textContent = t().errorTitle;
    els.statusDesc.textContent = t().errorDesc;
  }
}

function render() {
  applyStaticLang();
  const tr = t();
  const q = state.query.trim().toLowerCase();
  els.clearBtn.classList.toggle("hidden", !state.query);

  const pool = state.products.filter((p) => state.cat === "ALL" || p.cat === state.cat);

  if (!q) {
    els.statusTitle.textContent = tr.availTitle(pool.length);
    els.statusDesc.textContent = tr.availDesc;
    els.resultsList.innerHTML = "";
    return;
  }

  const terms = q.split(/\s+/).filter(Boolean);

  const prodMatches = pool.filter((p) => {
    const hay = p._search || "";
    return terms.every((term) => hay.includes(term));
  });

  const contractOnlyMatches = (state.cat === "ALL" || state.cat === "Farmaseutikal")
    ? state.contractsList.filter((c) => {
        if (c._hasLocalMatch) return false;
        const cHay = c._search || "";
        return terms.every((term) => cHay.includes(term));
      })
    : [];

  const totalCount = prodMatches.length + contractOnlyMatches.length;

  const bbDirectMatches = totalCount === 0
    ? state.bluebookList.filter((bb) => {
        const k = String(bb.drugKey || "").toLowerCase().trim();
        return k && (q.includes(k) || k.includes(q));
      })
    : [];

  els.statusTitle.textContent = tr.foundTitle(totalCount, state.query.trim());
  els.statusDesc.textContent = totalCount > 0
    ? tr.foundDesc(prodMatches.length, contractOnlyMatches.length)
    : (bbDirectMatches.length > 0 ? tr.bbRefDesc : tr.noMatchDesc);

  const prodCardsHtml = prodMatches.slice(0, 50).map((item) => {
    const c = findContractForItem(item);
    const bb = findBluebookByText(`${item.title} ${item.subtitle}`);
    const fukkmLabel = (c && c.fukkmGroup) || (bb && bb.fukkmStatus) || tr.fukkmDefault;
    const catLabel = tr.cats[item.cat] || item.cat;

    const contractHtml = c
      ? `<div class="panel panel-contract">
          <strong>${tr.sec3Title}</strong><br/>
          ${tr.refNoLabel} <strong>${c.contractNo || "-"}</strong> • ${tr.startLabel} <strong>${c.contractStart || "-"}</strong> • ${tr.endLabel} <strong>${c.contractEnd || "-"}</strong> • ${tr.supplierLabel} <strong>${c.supplier || "-"}</strong><br/>
          ${tr.brandMfrLabel} <strong>${c.brand || "-"}</strong> (${c.manufacturer || "-"})<br/>
          ${(c.packaging || c.sku || c.moq || c.priceRm) ? `${tr.pkgLabel} <strong>${c.packaging || "-"}</strong> (${c.sku || "-"}, MOQ: ${c.moq || "-"}) • ${tr.priceLabel} <strong>${c.priceRm ? "RM " + c.priceRm : "-"}</strong><br/>` : ""}
          ${tr.statusLabel} <strong>${c.status || "-"}</strong> • ${tr.riskLabel} <strong>${c.risk || "-"}</strong>
        </div>`
      : `<div class="panel panel-contract">
          <strong>${tr.sec3ContractNoneTitle}</strong> ${tr.sec3ContractNoneDesc}
        </div>`;

    const bbHtml = bb
      ? `<div class="panel panel-bb">
          <strong>${tr.sec2Title}</strong> ${bb.indication || "-"}<br/>
          <span style="font-size:0.78rem;opacity:0.85;">${tr.sourceLabel} ${bb.source || "Open Bluebook"}</span>
        </div>`
      : `<div class="panel panel-bb">
          <strong>${tr.sec2Title}</strong> ${tr.sec2None}
        </div>`;

    return `
      <article class="card">
        <div class="card-header">
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <span class="badge">${tr.badgeLocal}</span>
            <span class="badge badge-cat">${catLabel}</span>
          </div>
          <span style="font-size:0.8rem;color:#64748b;">${item.regNo || "-"}</span>
        </div>

        <h3 class="card-title">${item.title}</h3>
        ${item.subtitle ? `<div class="card-sub">${item.subtitle}</div>` : ""}

        <div class="panel panel-mfr">
          <strong>${tr.sec1Title}</strong> ${item.manufacturer || "-"}<br/>
          ${item.address ? `<span>${tr.addrLabel} ${item.address}</span><br/>` : ""}
          ${item.holder ? `<span>${tr.holderLabel} ${item.holder}</span><br/>` : ""}
          ${item.phone ? `<span>${tr.phoneLabel} ${item.phone}</span>` : ""}
        </div>

        ${bbHtml}
        ${contractHtml}

        <div class="panel panel-links">
          <strong>${tr.sec4Title}</strong>
          <span class="badge badge-cat">${fukkmLabel}</span>
          <a class="ref-link" href="${FUKKM_URL}" target="_blank" rel="noopener noreferrer">${tr.openFukkm}</a>
          <a class="ref-link" href="${QUEST3_URL}" target="_blank" rel="noopener noreferrer">${tr.openQuest3}</a>
        </div>
      </article>
    `;
  }).join("");

  const contractOnlyCardsHtml = contractOnlyMatches.slice(0, 50).map((c) => {
    const bb = findBluebookByText(`${c.item} ${c.brand}`);
    const fukkmLabel = c.fukkmGroup || (bb && bb.fukkmStatus) || tr.fukkmDefault;

    const bbHtml = bb
      ? `<div class="panel panel-bb">
          <strong>${tr.sec2Title}</strong> ${bb.indication || "-"}<br/>
          <span style="font-size:0.78rem;opacity:0.85;">${tr.sourceLabel} ${bb.source || "Open Bluebook"}</span>
        </div>`
      : `<div class="panel panel-bb">
          <strong>${tr.sec2Title}</strong> ${tr.sec2None}
        </div>`;

    return `
      <article class="card">
        <div class="card-header">
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <span class="badge badge-cat">${tr.badgeContractOnly}</span>
            <span class="badge badge-cat">${tr.cats["Farmaseutikal"]}</span>
          </div>
          <span style="font-size:0.8rem;color:#64748b;">${c.mal || "-"}</span>
        </div>

        <h3 class="card-title">${c.item || c.brand}</h3>
        ${c.brand ? `<div class="card-sub">${tr.brandLabel} ${c.brand}</div>` : ""}

        <div class="panel panel-mfr">
          <strong>${tr.sec1Title}</strong> ${tr.sec1None} <strong>${c.manufacturer || "-"}</strong>).
        </div>

        ${bbHtml}

        <div class="panel panel-contract">
          <strong>${tr.sec3Title}</strong><br/>
          ${tr.refNoLabel} <strong>${c.contractNo || "-"}</strong> • ${tr.startLabel} <strong>${c.contractStart || "-"}</strong> • ${tr.endLabel} <strong>${c.contractEnd || "-"}</strong><br/>
          ${tr.supplierLabel} <strong>${c.supplier || "-"}</strong> • ${tr.mfrShortLabel} <strong>${c.manufacturer || "-"}</strong><br/>
          ${(c.packaging || c.sku || c.moq || c.priceRm) ? `${tr.pkgLabel} <strong>${c.packaging || "-"}</strong> (${c.sku || "-"}, MOQ: ${c.moq || "-"}) • ${tr.priceLabel} <strong>${c.priceRm ? "RM " + c.priceRm : "-"}</strong><br/>` : ""}
          ${c.supplyDate ? `${tr.supplyDateLabel} <strong>${c.supplyDate}</strong><br/>` : ""}
          ${tr.statusLabel} <strong>${c.status || "-"}</strong> • ${tr.riskLabel} <strong>${c.risk || "-"}</strong>
        </div>

        <div class="panel panel-links">
          <strong>${tr.sec4Title}</strong>
          <span class="badge badge-cat">${fukkmLabel}</span>
          <a class="ref-link" href="${FUKKM_URL}" target="_blank" rel="noopener noreferrer">${tr.openFukkm}</a>
          <a class="ref-link" href="${QUEST3_URL}" target="_blank" rel="noopener noreferrer">${tr.openQuest3}</a>
        </div>
      </article>
    `;
  }).join("");

  const bbRefCardsHtml = bbDirectMatches.slice(0, 10).map((bb) => `
    <article class="card">
      <div class="card-header">
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <span class="badge badge-cat">${tr.badgeBbOnly}</span>
          <span class="badge badge-cat">${tr.badgeOutside}</span>
        </div>
        <span style="font-size:0.8rem;color:#64748b;">${String(bb.drugKey || "").toUpperCase()}</span>
      </div>
      <h3 class="card-title">${String(bb.drugKey || "").toUpperCase()}</h3>
      <div class="panel panel-mfr">
        <strong>${tr.sec1Title}</strong> ${tr.sec1BbNone}
      </div>
      <div class="panel panel-bb">
        <strong>${tr.sec2Title}</strong> ${bb.indication || "-"}<br/>
        <span style="font-size:0.78rem;opacity:0.85;">${tr.sourceLabel} ${bb.source || "Open Bluebook"}</span>
      </div>
      <div class="panel panel-contract">
        <strong>${tr.sec3Title}</strong> ${tr.sec3BbNone}
      </div>
      <div class="panel panel-links">
        <strong>${tr.sec4Title}</strong>
        <span class="badge badge-cat">${bb.fukkmStatus || tr.fukkmDefault}</span>
        <a class="ref-link" href="${FUKKM_URL}" target="_blank" rel="noopener noreferrer">${tr.openFukkm}</a>
        <a class="ref-link" href="${QUEST3_URL}" target="_blank" rel="noopener noreferrer">${tr.openQuest3}</a>
      </div>
    </article>
  `).join("");

  els.resultsList.innerHTML = prodCardsHtml + contractOnlyCardsHtml + bbRefCardsHtml;
}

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

els.langBtn.addEventListener("click", () => {
  state.lang = state.lang === "ms" ? "en" : "ms";
  els.langBtn.textContent = state.lang === "ms" ? "EN" : "MS";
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
