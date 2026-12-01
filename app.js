const state = {
  data: [],
  query: "",
  cat: "ALL",
  lang: "ms",
  selectedItem: null
};

const els = {
  searchInput: document.getElementById("searchInput"),
  clearBtn: document.getElementById("clearBtn"),
  filterGroup: document.getElementById("filterGroup"),
  statusBanner: document.getElementById("statusBanner"),
  statusTitle: document.getElementById("statusTitle"),
  statusDesc: document.getElementById("statusDesc"),
  resultsList: document.getElementById("resultsList"),
  langBtn: document.getElementById("langBtn"),
  modalBackdrop: document.getElementById("modalBackdrop"),
  modalTitle: document.getElementById("modalTitle"),
  modalBody: document.getElementById("modalBody"),
  closeModalBtn: document.getElementById("closeModalBtn"),
  copyModalBtn: document.getElementById("copyModalBtn")
};

async function init() {
  try {
    const res = await fetch("./data/products.json");
    if (!res.ok) throw new Error("Gagal memuatkan data");
    state.data = await res.json();
    render();
  } catch (err) {
    els.statusBanner.className = "status-banner status-empty";
    els.statusTitle.textContent = "Ralat memuatkan data";
    els.statusDesc.textContent = "Pastikan fail dibuka melalui server web (bukan file://) dan data/products.json wujud.";
  }
}

function formatSummaryText(item) {
  return [
    `Item: ${item.title}`,
    item.subtitle ? `Kekuatan / Bentuk: ${item.subtitle}` : null,
    `Kategori: ${item.cat}`,
    `Pembuat / Syarikat: ${item.manufacturer || "-"}`,
    `No. Pendaftaran / Rujukan: ${item.regNo || "-"}`,
    `Telefon: ${item.phone || "-"}`,
    `Alamat: ${item.address || "-"}`
  ].filter(Boolean).join("\n");
}

function openModal(item) {
  state.selectedItem = item;
  els.modalTitle.textContent = item.title;
  const rows = [
    ["Kategori", item.cat],
    ["Kekuatan / Bentuk", item.subtitle],
    ["Pembuat / Pengilang", item.manufacturer],
    ["No. Pendaftaran / Rujukan", item.regNo],
    ["No. Dihubungi", item.phone],
    ["Alamat Pengilang", item.address],
    ["Pemegang Pendaftaran", item.holder],
    ["Alamat Pemegang", item.holderAddress]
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

  const byCat = state.cat === "ALL"
    ? state.data
    : state.data.filter((item) => item.cat === state.cat);

  if (!q) {
    els.statusBanner.className = "status-banner status-idle";
    els.statusTitle.textContent = `${byCat.length.toLocaleString()} rekod tersedia`;
    els.statusDesc.textContent = "Taip kata kunci di kotak carian untuk menyemak sama ada item/pembuat ada atau tiada dalam senarai.";
    els.resultsList.innerHTML = "";
    return;
  }

  const terms = q.split(/\s+/).filter(Boolean);
  const matches = byCat.filter((item) => {
    const haystack = [
      item.title,
      item.subtitle,
      item.manufacturer,
      item.regNo,
      item.cat
    ].join(" ").toLowerCase();
    return terms.every((t) => haystack.includes(t));
  });

  if (matches.length > 0) {
    els.statusBanner.className = "status-banner status-found";
    els.statusTitle.textContent = `ADA DALAM SENARAI (${matches.length.toLocaleString()} hasil)`;
    els.statusDesc.textContent = `Kata kunci "${state.query.trim()}" ditemui dalam senarai pembuat/produk tempatan.`;
  } else {
    els.statusBanner.className = "status-banner status-empty";
    els.statusTitle.textContent = `TIADA DALAM SENARAI`;
    els.statusDesc.textContent = `Tiada rekod ditemui untuk "${state.query.trim()}". Cuba kata kunci lebih ringkas atau tukar penapis kategori.`;
  }

  const limited = matches.slice(0, 60);
  els.resultsList.innerHTML = limited.map((item, idx) => `
    <article class="card">
      <div class="card-top">
        <span class="badge">${item.cat}</span>
        <span style="font-size:0.8rem;color:#64748b;">${item.regNo || "-"}</span>
      </div>
      <h3 class="card-title">${item.title}</h3>
      ${item.subtitle ? `<div class="card-sub">${item.subtitle}</div>` : ""}
      <div class="card-mfr"><strong>Pembuat:</strong> ${item.manufacturer || "-"}</div>
      <div class="card-actions">
        <button class="btn btn-primary" data-detail-idx="${idx}" type="button">Lihat Butiran</button>
        <button class="btn btn-secondary" data-copy-idx="${idx}" type="button">Salin Info</button>
      </div>
    </article>
  `).join("");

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

els.filterGroup.addEventListener("click", (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  els.filterGroup.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
  chip.classList.add("active");
  state.cat = chip.dataset.cat;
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
    els.searchInput.placeholder = "Type product name, active ingredient, equipment, or manufacturer...";
  } else {
    els.searchInput.placeholder = "Taip nama produk, bahan aktif, peralatan, atau nama pengilang...";
  }
});

init();
