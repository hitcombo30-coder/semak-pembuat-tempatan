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
  els.contractPill.textContent = `Kontrak: ${cleanList.length} rekod dimuatkan`;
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
        alert("Fail JSON tidak sah.");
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
      els.bbPill.textContent = `Open Bluebook: ${state.bluebookList.length} entri`;
    }
    if (cRes && cRes.ok) {
      indexContracts(await cRes.json());
    }
    prepareSearchIndex();
    render();
  } catch {
    els.statusTitle.textContent = "Ralat memuatkan data";
    els.statusDesc.textContent = "Pastikan fail data/products.json wujud di repository GitHub Pages.";
  }
}

function render() {
  const q = state.query.trim().toLowerCase();
  els.clearBtn.classList.toggle("hidden", !state.query);

  const pool = state.products.filter((p) => state.cat === "ALL" || p.cat === state.cat);

  if (!q) {
    els.statusTitle.textContent = `${pool.length.toLocaleString()} rekod pembuat tempatan tersedia`;
    els.statusDesc.textContent = "Taip kata kunci untuk memaparkan maklumat Pembuat Tempatan (Excel), Kontrak (termasuk ubat kontrak yang tiada dalam Excel pembuat tempatan), Open Bluebook, serta pautan FUKKM & NPRA.";
    els.resultsList.innerHTML = "";
    return;
  }

  const terms = q.split(/\s+/).filter(Boolean);

  const prodMatches = pool.filter((p) => {
    const hay = p._search || "";
    return terms.every((t) => hay.includes(t));
  });

  // Also check contract records that match the search terms and have NO matching record in local manufacturer Excel
  const contractOnlyMatches = (state.cat === "ALL" || state.cat === "Farmaseutikal")
    ? state.contractsList.filter((c) => {
        if (c._hasLocalMatch) return false;
        const cHay = c._search || "";
        return terms.every((t) => cHay.includes(t));
      })
    : [];

  const totalCount = prodMatches.length + contractOnlyMatches.length;

  // Check if query matches a known Open Bluebook entry even when not in local mfr or contract lists
  const bbDirectMatches = totalCount === 0
    ? state.bluebookList.filter((bb) => {
        const k = String(bb.drugKey || "").toLowerCase().trim();
        return k && (q.includes(k) || k.includes(q));
      })
    : [];

  els.statusTitle.textContent = `${totalCount.toLocaleString()} hasil ditemui untuk "${state.query.trim()}"`;
  els.statusDesc.textContent = totalCount > 0
    ? `Memaparkan ${prodMatches.length} rekod pembuat tempatan (Excel) dan ${contractOnlyMatches.length} rekod kontrak sahaja (tiada dalam Excel pembuat tempatan).`
    : (bbDirectMatches.length > 0
        ? "Tiada dalam Excel pembuat tempatan atau kontrak semasa — memaparkan rujukan indikasi & pautan semakan FUKKM / NPRA."
        : "Tiada padanan dalam senarai pembuat tempatan atau rekod kontrak bagi kata kunci ini.");

  const prodCardsHtml = prodMatches.slice(0, 50).map((item) => {
    const c = findContractForItem(item);
    const bb = findBluebookByText(`${item.title} ${item.subtitle}`);
    const fukkmLabel = (c && c.fukkmGroup) || (bb && bb.fukkmStatus) || "Semak di Portal FUKKM";

    const contractHtml = c
      ? `<div class="panel panel-contract">
          <strong>3. Status Kontrak / APPL:</strong><br/>
          No. Kontrak / Rujukan: <strong>${c.contractNo || "-"}</strong> • Mula: <strong>${c.contractStart || "-"}</strong> • Tamat: <strong>${c.contractEnd || "-"}</strong> • Pembekal: <strong>${c.supplier || "-"}</strong><br/>
          Jenama/Pengilang: <strong>${c.brand || "-"}</strong> (${c.manufacturer || "-"})<br/>
          ${(c.packaging || c.sku || c.moq || c.priceRm) ? `Pembungkusan/SKU: <strong>${c.packaging || "-"}</strong> (${c.sku || "-"}, MOQ: ${c.moq || "-"}) • Harga/SKU: <strong>${c.priceRm ? "RM " + c.priceRm : "-"}</strong><br/>` : ""}
          Status: <strong>${c.status || "-"}</strong> • Risiko / Catatan: <strong>${c.risk || "-"}</strong>
        </div>`
      : `<div class="panel panel-contract">
          <strong>3. Status Kontrak:</strong> Tiada padanan dalam snapshot kontrak semasa (boleh import CSV/JSON jika ada fail eksport).
        </div>`;

    const bbHtml = bb
      ? `<div class="panel panel-bb">
          <strong>2. Indikasi (Open Bluebook):</strong> ${bb.indication || "-"}<br/>
          <span style="font-size:0.78rem;opacity:0.85;">Sumber: ${bb.source || "Open Bluebook"}</span>
        </div>`
      : `<div class="panel panel-bb">
          <strong>2. Indikasi (Open Bluebook):</strong> Tiada entri indikasi sepadan dalam fail Open Bluebook semasa.
        </div>`;

    return `
      <article class="card">
        <div class="card-header">
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <span class="badge">PEMBUAT TEMPATAN</span>
            <span class="badge badge-cat">${item.cat}</span>
          </div>
          <span style="font-size:0.8rem;color:#64748b;">${item.regNo || "-"}</span>
        </div>

        <h3 class="card-title">${item.title}</h3>
        ${item.subtitle ? `<div class="card-sub">${item.subtitle}</div>` : ""}

        <div class="panel panel-mfr">
          <strong>1. Pembuat Tempatan (Excel):</strong> ${item.manufacturer || "-"}<br/>
          ${item.address ? `<span>Alamat: ${item.address}</span><br/>` : ""}
          ${item.holder ? `<span>Pemegang Pendaftaran: ${item.holder}</span><br/>` : ""}
          ${item.phone ? `<span>Telefon: ${item.phone}</span>` : ""}
        </div>

        ${bbHtml}
        ${contractHtml}

        <div class="panel panel-links">
          <strong>4. FUKKM &amp; NPRA:</strong>
          <span class="badge badge-cat">${fukkmLabel}</span>
          <a class="ref-link" href="${FUKKM_URL}" target="_blank" rel="noopener noreferrer">Buka Portal FUKKM ↗</a>
          <a class="ref-link" href="${QUEST3_URL}" target="_blank" rel="noopener noreferrer">Semak Quest3+ NPRA ↗</a>
        </div>
      </article>
    `;
  }).join("");

  const contractOnlyCardsHtml = contractOnlyMatches.slice(0, 50).map((c) => {
    const bb = findBluebookByText(`${c.item} ${c.brand}`);
    const fukkmLabel = c.fukkmGroup || (bb && bb.fukkmStatus) || "Semak di Portal FUKKM";

    const bbHtml = bb
      ? `<div class="panel panel-bb">
          <strong>2. Indikasi (Open Bluebook):</strong> ${bb.indication || "-"}<br/>
          <span style="font-size:0.78rem;opacity:0.85;">Sumber: ${bb.source || "Open Bluebook"}</span>
        </div>`
      : `<div class="panel panel-bb">
          <strong>2. Indikasi (Open Bluebook):</strong> Tiada entri indikasi sepadan dalam fail Open Bluebook semasa.
        </div>`;

    return `
      <article class="card">
        <div class="card-header">
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <span class="badge badge-cat">REKOD KONTRAK SAHAJA</span>
            <span class="badge badge-cat">Farmaseutikal</span>
          </div>
          <span style="font-size:0.8rem;color:#64748b;">${c.mal || "-"}</span>
        </div>

        <h3 class="card-title">${c.item || c.brand}</h3>
        ${c.brand ? `<div class="card-sub">Jenama: ${c.brand}</div>` : ""}

        <div class="panel panel-mfr">
          <strong>1. Pembuat Tempatan (Excel):</strong> Tiada dalam senarai Excel pembuat tempatan (pengilang kontrak direkodkan: <strong>${c.manufacturer || "-"}</strong>).
        </div>

        ${bbHtml}

        <div class="panel panel-contract">
          <strong>3. Status Kontrak / APPL:</strong><br/>
          No. Kontrak / Rujukan: <strong>${c.contractNo || "-"}</strong> • Mula: <strong>${c.contractStart || "-"}</strong> • Tamat: <strong>${c.contractEnd || "-"}</strong><br/>
          Pembekal: <strong>${c.supplier || "-"}</strong> • Pengilang: <strong>${c.manufacturer || "-"}</strong><br/>
          ${(c.packaging || c.sku || c.moq || c.priceRm) ? `Pembungkusan/SKU: <strong>${c.packaging || "-"}</strong> (${c.sku || "-"}, MOQ: ${c.moq || "-"}) • Harga/SKU: <strong>${c.priceRm ? "RM " + c.priceRm : "-"}</strong><br/>` : ""}
          ${c.supplyDate ? `Tarikh Pembekalan / Kuatkuasa: <strong>${c.supplyDate}</strong><br/>` : ""}
          Status: <strong>${c.status || "-"}</strong> • Risiko / Catatan: <strong>${c.risk || "-"}</strong>
        </div>

        <div class="panel panel-links">
          <strong>4. FUKKM &amp; NPRA:</strong>
          <span class="badge badge-cat">${fukkmLabel}</span>
          <a class="ref-link" href="${FUKKM_URL}" target="_blank" rel="noopener noreferrer">Buka Portal FUKKM ↗</a>
          <a class="ref-link" href="${QUEST3_URL}" target="_blank" rel="noopener noreferrer">Semak Quest3+ NPRA ↗</a>
        </div>
      </article>
    `;
  }).join("");

  const bbRefCardsHtml = bbDirectMatches.slice(0, 10).map((bb) => `
    <article class="card">
      <div class="card-header">
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          <span class="badge badge-cat">RUJUKAN INDIKASI SAHAJA</span>
          <span class="badge badge-cat">Luar Senarai Pembuat Tempatan / Kontrak</span>
        </div>
        <span style="font-size:0.8rem;color:#64748b;">${String(bb.drugKey || "").toUpperCase()}</span>
      </div>
      <h3 class="card-title">${String(bb.drugKey || "").toUpperCase()}</h3>
      <div class="panel panel-mfr">
        <strong>1. Pembuat Tempatan (Excel):</strong> Tiada rekod dalam senarai pembuat tempatan semasa.
      </div>
      <div class="panel panel-bb">
        <strong>2. Indikasi (Open Bluebook):</strong> ${bb.indication || "-"}<br/>
        <span style="font-size:0.78rem;opacity:0.85;">Sumber: ${bb.source || "Open Bluebook"}</span>
      </div>
      <div class="panel panel-contract">
        <strong>3. Status Kontrak / APPL:</strong> Tiada rekod sepadan dalam snapshot kontrak / APPL 2026 semasa.
      </div>
      <div class="panel panel-links">
        <strong>4. FUKKM &amp; NPRA:</strong>
        <span class="badge badge-cat">${bb.fukkmStatus || "Semak di Portal FUKKM"}</span>
        <a class="ref-link" href="${FUKKM_URL}" target="_blank" rel="noopener noreferrer">Buka Portal FUKKM ↗</a>
        <a class="ref-link" href="${QUEST3_URL}" target="_blank" rel="noopener noreferrer">Semak Quest3+ NPRA ↗</a>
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
