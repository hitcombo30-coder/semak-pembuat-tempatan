const FUKKM_URL = "https://pharmacy.moh.gov.my/en/apps/fukkm";
const QUEST3_URL = "https://quest3plus.bpfk.gov.my/pmo2/index.php";

const state = {
  products: [],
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
  for (const row of list) {
    const item = row.item || row.nama || row.jenama || "";
    const mal = row.mal || row.regNo || "";
    const entry = {
      item,
      mal,
      contractNo: row.contractNo || "",
      contractEnd: row.contractEnd || "",
      status: row.status || "AKTIF",
      supplier: row.supplier || "",
      fukkmGroup: row.fukkmGroup || "",
      risk: row.risk || ""
    };
    if (!item && !mal) continue;
    if (mal) {
      malMap.set(normKey(mal), entry);
      const baseMal = normKey(mal).slice(0, 12);
      if (baseMal) malMap.set(baseMal, entry);
    }
    if (item) {
      nameArr.push({ key: item.toLowerCase(), entry });
    }
  }
  state.contractByMal = malMap;
  state.contractByName = nameArr;
  els.contractPill.textContent = `Kontrak: ${nameArr.length} rekod dimuatkan`;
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
        mal: r["no. pendaftaran produk"] || r["no. pendaftaran"] || "",
        contractNo: r["no kontrak"] || "",
        contractEnd: r["kontrak tamat"] || "",
        status: r["status kontrak semasa"] || r["status pembaharuan (indikator warna)"] || "AKTIF",
        supplier: r["pembekal"] || "",
        fukkmGroup: r["fukkm system/group"] || r["status pool"] || "",
        risk: r["risiko jurang bekalan (semakan)"] || ""
      };
    });
    indexContracts(rows);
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

function findBluebookForItem(item) {
  const hay = `${item.title} ${item.subtitle}`.toLowerCase();
  for (const bb of state.bluebookList) {
    const k = String(bb.drugKey || "").toLowerCase().trim();
    if (k && hay.includes(k)) {
      return bb;
    }
  }
  return null;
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
    els.statusDesc.textContent = "Taip kata kunci untuk memaparkan maklumat Pembuat Tempatan (Excel), Kontrak, Open Bluebook, serta pautan FUKKM & NPRA.";
    els.resultsList.innerHTML = "";
    return;
  }

  const terms = q.split(/\s+/).filter(Boolean);
  const matches = pool.filter((p) => {
    const hay = [p.title, p.subtitle, p.manufacturer, p.address, p.holder, p.regNo, p.cat].join(" ").toLowerCase();
    return terms.every((t) => hay.includes(t));
  });

  els.statusTitle.textContent = `${matches.length.toLocaleString()} hasil ditemui untuk "${state.query.trim()}"`;
  els.statusDesc.textContent = matches.length > 0
    ? "Setiap kad memaparkan data Pembuat Tempatan (Excel), Kontrak, Open Bluebook, serta pautan FUKKM & NPRA."
    : "Tiada padanan dalam senarai pembuat tempatan bagi kata kunci ini.";

  const limited = matches.slice(0, 50);
  els.resultsList.innerHTML = limited.map((item) => {
    const c = findContractForItem(item);
    const bb = findBluebookForItem(item);
    const fukkmLabel = (c && c.fukkmGroup) || (bb && bb.fukkmStatus) || "Semak di Portal FUKKM";

    const contractHtml = c
      ? `<div class="panel panel-contract">
          <strong>3. Status Kontrak:</strong><br/>
          No. Kontrak: <strong>${c.contractNo || "-"}</strong> • Mula: <strong>${c.contractStart || "-"}</strong> • Tamat: <strong>${c.contractEnd || "-"}</strong> • Pembekal: <strong>${c.supplier || "-"}</strong><br/>
          Jenama/Pengilang Kontrak: <strong>${c.brand || "-"}</strong> (${c.manufacturer || "-"})<br/>
          Status: <strong>${c.status || "-"}</strong> • Risiko Bekalan: <strong>${c.risk || "-"}</strong>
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
}

els.importContractBtn.addEventListener("click", () => els.contractFileInput.click());
els.contractFileInput.addEventListener("change", (e) => {
  const f = e.target.files?.[0];
  if (f) handleContractImport(f);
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

els.langBtn.addEventListener("click", () => {
  state.lang = state.lang === "ms" ? "en" : "ms";
  els.langBtn.textContent = state.lang === "ms" ? "EN" : "MS";
  render();
});

init();
