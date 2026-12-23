// =====================================================================
// Medicine & Consumable Search  (v49)
// Sources: 1) Local manufacturers (data/products.json)
//          2) Contract tab (Google Sheet, column "Item")
//          3) APPL tab (Google Sheet, header on row 7, column "Deskripsi Produk")
//          4) Indication reference (local file + openFDA auto-lookup, cached)
// =====================================================================
const FUKKM_URL = "https://pharmacy.moh.gov.my/en/apps/fukkm";
const QUEST3_URL = "https://quest3plus.bpfk.gov.my/pmo2/index.php";
const PAGE_SIZE = 20;

const state = {
  products: [],
  contractsList: [],
  bluebookList: [],
  expandedIds: new Set(),
  q3Search: "",
  query: "",
  cat: "ALL",
  source: "ALL",
  limit: PAGE_SIZE,
  suggestDirty: true
};

const $ = (id) => document.getElementById(id);
const els = {
  searchInput: $("searchInput"),
  clearBtn: $("clearBtn"),
  catFilterGroup: $("catFilterGroup"),
  sourceFilterGroup: $("sourceFilterGroup"),
  statusBanner: $("statusBanner"),
  statusTitle: $("statusTitle"),
  statusDesc: $("statusDesc"),
  resultsList: $("resultsList"),
  showMoreBtn: $("showMoreBtn"),
  suggestBox: $("suggestBox"),
  importContractBtn: $("importContractBtn"),
  contractFileInput: $("contractFileInput"),
  contractPill: $("contractPill"),
  bbPill: $("bbPill")
};

// ---------------------------------------------------------------------
// Basic helpers
// ---------------------------------------------------------------------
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

// "500 mg" -> "500mg" so that "cefuroxime 500 mg" finds "Cefuroxime 500mg"
function collapseUnits(s) {
  return String(s || "").replace(/(\d)\s+(mg|mcg|g|ml|iu|l|%)(?![a-z])/gi, "$1$2");
}

// Same drug, different names (UK / INN / US). Both the query and the data are
// rewritten to one spelling so either name finds the record.
const DRUG_SYNONYMS = [
  [/\blignocaine\b/g, "lidocaine"], [/\badrenaline\b/g, "epinephrine"], [/\bnoradrenaline\b/g, "norepinephrine"],
  [/\bfrusemide\b/g, "furosemide"], [/\balbuterol\b/g, "salbutamol"], [/\bnitroglycerin\b/g, "glyceryl trinitrate"],
  [/\bacetaminophen\b/g, "paracetamol"], [/\brifampin\b/g, "rifampicin"], [/\bciclosporin\b/g, "cyclosporine"],
  [/\bmeperidine\b/g, "pethidine"], [/\bphenobarbitone\b/g, "phenobarbital"], [/\bcefalexin\b/g, "cephalexin"],
  [/\bchlorphenamine\b/g, "chlorpheniramine"], [/\bcolestyramine\b/g, "cholestyramine"], [/\bsulphate\b/g, "sulfate"],
  [/\bsulphonamide\b/g, "sulfonamide"], [/\bdicycloverine\b/g, "dicyclomine"], [/\bglibenclamide\b/g, "glyburide"]
];
// openFDA uses US names
const FDA_NAMES = { paracetamol: "acetaminophen", rifampicin: "rifampin", cyclosporine: "cyclosporine", pethidine: "meperidine", salbutamol: "albuterol", "glyceryl trinitrate": "nitroglycerin" };
function canonDrug(s) {
  let t = String(s || "").toLowerCase();
  for (const [re, to] of DRUG_SYNONYMS) t = t.replace(re, to);
  return t;
}

function normalizeQuery(q) {
  return collapseUnits(canonDrug(String(q || "")).toLowerCase().replace(/\s+/g, " ").trim());
}

function normSearchText(parts) {
  return collapseUnits(canonDrug(parts.filter(Boolean).join(" ")).toLowerCase().replace(/\s+/g, " "));
}

function highlight(text, terms) {
  const t = String(text ?? "");
  const useful = (terms || []).filter((x) => x.length >= 2).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!useful.length) return escapeHtml(t);
  const re = new RegExp("(" + useful.join("|") + ")", "gi");
  return t.split(re).map((part, i) => (i % 2 ? `<mark>${escapeHtml(part)}</mark>` : escapeHtml(part))).join("");
}

function cleanCompanyOnly(mfrStr) {
  const raw = String(mfrStr || "").trim();
  if (!raw) return "";
  const countries = [
    "malaysia", "india", "germany", "france", "united states", "usa", "china", "slovenia", "italy",
    "spain", "united kingdom", "uk", "thailand", "indonesia", "canada", "switzerland", "sweden",
    "austria", "greece", "cyprus", "denmark", "romania", "belgium"
  ];
  return raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((line) => {
    const idx = line.lastIndexOf(",");
    if (idx > 0 && countries.includes(line.slice(idx + 1).trim().toLowerCase())) return line.slice(0, idx).trim();
    return line;
  }).join(" • ");
}

function toSimpleIndication(indicationStr) {
  const raw = stripRefs(indicationStr);
  if (!raw) return "Not available";
  const firstSentence = raw.split(/(?<=[.!?])\s+/)[0] || raw;
  return firstSentence.length > 130 ? firstSentence.slice(0, 127).trim() + "..." : firstSentence;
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

// ---------------------------------------------------------------------
// Drug name parsing: ingredient tokens, strength, dosage form
// ---------------------------------------------------------------------
const GENERIC_WORDS = new Set([
  // dosage forms / packaging
  "tablet", "tablets", "capsule", "capsules", "kapsul", "injection", "injections", "solution", "syrup", "cream", "ointment",
  "suspension", "suspensi", "powder", "film", "coated", "sterile", "oral", "eye", "drops", "infusion", "for", "and", "with",
  "tab", "cap", "inj", "sol", "gel", "lotion", "spray", "patch", "vial", "ampoule", "prefilled", "pen", "syringe", "concentrate",
  "modified", "release", "extended", "delayed", "chewable", "dispersible", "enteric", "sachet", "granules", "suppository",
  "inhaler", "nasal", "topical", "serbuk", "larutan", "titisan", "krim", "salap", "reconstitution", "preservative", "free",
  // salt / chemical-form words (not the main active ingredient)
  "sodium", "potassium", "hydrochloride", "dihydrochloride", "hcl", "acetate", "sulfate", "sulphate", "phosphate", "maleate",
  "besylate", "besilate", "tartrate", "succinate", "mesylate", "axetil", "bromide", "hydrobromide", "chloride", "fumarate",
  "citrate", "monohydrate", "anhydrous", "hydrate", "trihydrate", "dihydrate", "hemihydrate"
]);

const STRENGTH_RE = /(\d+(?:\.\d+)?)\s*(mg|mcg|µg|ug|g|kg|ml|l|iu|units?|%|mmol|meq)(?![a-z])(?:\s*\/\s*(\d+(?:\.\d+)?)?\s*(ml|g|l|mg|dose)(?![a-z]))?/g;

function baseUnit(v, u) {
  v = parseFloat(v);
  switch (u) {
    case "g": return [v * 1000, "mg"];
    case "kg": return [v * 1e6, "mg"];
    case "mcg": case "µg": case "ug": return [v / 1000, "mg"];
    case "l": return [v * 1000, "ml"];
    case "unit": case "units": return [v, "iu"];
    default: return [v, u];
  }
}

// "Cefuroxime Axetil 125 Mg/ 5 Ml Suspension" -> Set{"125mg/5ml"}
function parseStrengths(text) {
  const s = String(text || "").toLowerCase().replace(/(\d),(\d{3})/g, "$1$2");
  const out = new Set();
  STRENGTH_RE.lastIndex = 0;
  let m;
  while ((m = STRENGTH_RE.exec(s))) {
    const [v, u] = baseUnit(m[1], m[2]);
    let key = `${+v.toFixed(4)}${u}`;
    if (m[4]) {
      const [dv, du] = baseUnit(m[3] || "1", m[4]);
      key += `/${+dv.toFixed(4)}${du}`;
      // Same concentration, different notation: "10mg/ml" == "1g/100ml" == "1000mg/100ml"
      if (u === "mg" && du === "ml" && dv > 0) out.add(`conc${+(v / dv).toFixed(4)}mg/ml`);
    }
    out.add(key);
  }
  return out;
}

const FORM_RULES = [
  ["injection", /\b(injections?|inj|infusions?|vials?|ampoules?|ampules?|syringes?)\b/],
  ["inhaled", /\b(inhalers?|inhalation|nebuli[sz]ers?|nebules?|respules?)\b/],
  ["drops", /\b(drops?|eyedrops?)\b/],
  ["oral_liquid", /\b(suspensions?|suspensi|syrups?|sirap|elixir|oral solution|oral liquid|emulsion)\b/],
  ["topical", /\b(cream|krim|ointment|salap|gel|lotion|paste|patch|spray|shampoo|liniment)\b/],
  ["oral_solid", /\b(tablets?|tabs?|capsules?|caps?|kapsul|caplets?|lozenges?)\b/]
];

function getForm(text) {
  const s = String(text || "").toLowerCase();
  for (const [name, re] of FORM_RULES) if (re.test(s)) return name;
  return "";
}

// Active ingredient words only (no strengths, forms, salts)
function ingTokens(text, max = 3) {
  const words = canonDrug(text)
    .replace(/\([^)]*\)/g, " ")
    .replace(STRENGTH_RE, " ")
    .replace(/[0-9][0-9.,]*/g, " ")
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !GENERIC_WORDS.has(w));
  return [...new Set(words)].slice(0, max);
}

function extractIngredient(text) {
  return ingTokens(text, 2).join(" ");
}

function isCombo(text) {
  const s = String(text || "").toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(STRENGTH_RE, " ")
    .replace(/(tablet|tab)\s*\/\s*(kapsul|capsule|cap)/g, " ");
  return /\s(&|\+|and)\s|\+|&/.test(s);
}

const _wordRe = new Map();
function hasWord(hay, token) {
  let re = _wordRe.get(token);
  if (!re) {
    re = new RegExp("(^|[^a-z])" + token.replace(/[^a-z]/g, ""));
    _wordRe.set(token, re);
  }
  return re.test(hay);
}

function parseNameInfo(primary, fallback, hayParts) {
  const name = String(primary || "").trim() ? primary : fallback;
  let tok = ingTokens(name);
  if (!tok.length) tok = ingTokens(fallback);
  let str = parseStrengths(primary);
  if (!str.size) str = parseStrengths(fallback);
  return {
    tok,
    str,
    form: getForm(primary) || getForm(fallback),
    combo: isCombo(name),
    hay: hayParts.filter(Boolean).join(" ").toLowerCase()
  };
}

function parseProduct(p) {
  if (!p._pp) p._pp = parseNameInfo(p.subtitle, p.title, [p.title, p.subtitle]);
  return p._pp;
}

// 'exact' | 'unverified' | 'related' | null
function matchLevel(a, b) {
  if (!a.tok.length || !b.tok.length) return null;
  if (!a.tok.every((t) => hasWord(b.hay, t))) return null;
  if (!hasWord(a.hay, b.tok[0])) return null;
  if (a.combo !== b.combo) return null;
  if (a.form && b.form && a.form !== b.form) return "related";
  if (a.str.size && b.str.size) {
    for (const k of a.str) if (b.str.has(k)) return "exact";
    return "related";
  }
  return "unverified";
}

function malHit(aMal, bMal) {
  return Boolean(aMal && bMal && aMal.length >= 7 && bMal.length >= 7 &&
    (aMal === bMal || aMal.startsWith(bMal) || bMal.startsWith(aMal)));
}

// Contract/APPL records that match ONE local product (same ingredient + strength + form)
function matchContractsForProduct(p) {
  const pp = parseProduct(p);
  const res = { exact: [], unverified: [], related: [] };
  for (const c of state.contractsList) {
    if (malHit(p._malNorm, c._malNorm)) { res.exact.push(c); continue; }
    const lvl = matchLevel(pp, c._info);
    if (lvl) res[lvl].push(c);
  }
  return res;
}

// Local products that match ONE contract/APPL record
function matchProductsForContract(c) {
  const res = { exact: [], unverified: [], related: [] };
  const info = c._info;
  if (!info.tok.length && !c._malNorm) return res;
  const first = info.tok[0] || "";
  for (const p of state.products) {
    if (malHit(c._malNorm, p._malNorm)) { res.exact.push(p); continue; }
    if (!first || !p._nameHay.includes(first.slice(0, 5))) continue; // cheap pre-filter
    const lvl = matchLevel(info, parseProduct(p));
    if (lvl) res[lvl].push(p);
  }
  return res;
}

// ---------------------------------------------------------------------
// Indexing
// ---------------------------------------------------------------------
function indexContracts(list) {
  const cleanList = [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    const item = row.item || row.nama || row.jenama || "";
    const mal = row.mal || row.regNo || "";
    if (!item && !mal) continue;
    cleanList.push({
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
      expected: row.expected || "",
      updatedOn: row.updatedOn || "",
      changeNote: row.changeNote || "",
      notes: row.notes || "",
      contractNo: row.contractNo || "",
      contractStart: row.contractStart || "",
      contractEnd: row.contractEnd || "",
      status: row.status || "ACTIVE",
      supplier: row.supplier || "",
      manufacturer: row.manufacturer || "",
      fukkmGroup: row.fukkmGroup || "",
      risk: row.risk || ""
    });
  }
  state.contractsList = cleanList;
  state.suggestDirty = true;
  els.contractPill.textContent = `Contracts & APPL: ${cleanList.length.toLocaleString()} records loaded`;
  els.contractPill.className = cleanList.length ? "pill ok" : "pill";
}

function prepareSearchIndex() {
  for (let i = 0; i < state.products.length; i++) {
    const p = state.products[i];
    if (p._prepared) continue;
    p._prepared = true;
    p._uid = p.id ? String(p.id) : `PROD-${i + 1}`;
    p._malNorm = normKey(p.malNo || p.regNo);
    p._nameHay = `${p.title || ""} ${p.subtitle || ""}`.toLowerCase();
    p._search = normSearchText([p.title, p.subtitle, p.manufacturer, p.address, p.holder, p.regNo, p.malNo, p.cat]);
  }
  for (const c of state.contractsList) {
    c._malNorm = normKey(c.mal);
    c._info = parseNameInfo(c.item, c.brand, [c.item, c.itemAlt, c.brand]);
    c._search = normSearchText([
      c.id, c.item, c.itemAlt, c.brand, c.mal, c.kodProduk, c.kodLama, c.contractNo, c.contractStart, c.contractEnd,
      c.supplier, c.manufacturer, c.country, c.supplyDate, c.expected, c.updatedOn, c.changeNote, c.applCategory, c.statusCode, c.packaging, c.sku,
      c.priceRm, c.fukkmGroup, c.status, c.risk, c.notes
    ]);
  }
  state.suggestDirty = true;
}

// ---------------------------------------------------------------------
// Search suggestions + typo tolerance
// ---------------------------------------------------------------------
const sug = { ingredients: [], names: [] };

function buildSuggestIndex() {
  const ing = new Map();
  const names = new Map();
  const addName = (label, src) => {
    const l = String(label || "").replace(/\s+/g, " ").trim();
    if (l.length < 3) return;
    const low = collapseUnits(l.toLowerCase());
    if (!names.has(low)) names.set(low, { label: l, low, src });
  };
  const addIng = (text, src) => {
    const key = ingTokens(text, 2).join(" ");
    if (!key) return;
    const e = ing.get(key) || { key, local: 0, contract: 0, appl: 0 };
    e[src]++;
    ing.set(key, e);
  };
  for (const p of state.products) {
    const nm = p.subtitle || p.title;
    addName(nm, "Local");
    addIng(nm, "local");
  }
  for (const c of state.contractsList) {
    const appl = isApplRecord(c);
    addName(c.item, appl ? "APPL" : "Contract");
    addIng(c.item, appl ? "appl" : "contract");
  }
  for (const bb of state.bluebookList) addName(bb.drugKey, "Ref");
  sug.ingredients = [...ing.values()].map((e) => ({ ...e, total: e.local + e.contract + e.appl }));
  sug.names = [...names.values()];
  state.suggestDirty = false;
}

function lev(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < rowMin) rowMin = cur[j];
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

function didYouMean(q) {
  if (state.suggestDirty) buildSuggestIndex();
  const first = normalizeQuery(q).split(" ")[0] || "";
  if (first.length < 3) return [];
  const max = first.length <= 5 ? 1 : 2;
  const out = [];
  for (const e of sug.ingredients) {
    const w = e.key.split(" ")[0];
    const d = Math.min(lev(first, w, max), lev(first, w.slice(0, first.length), max));
    if (d <= max && w !== first) out.push({ key: e.key, d, total: e.total });
  }
  out.sort((x, y) => x.d - y.d || y.total - x.total);
  return out.slice(0, 5).map((x) => x.key);
}

function getSuggestions(q) {
  const qn = normalizeQuery(q);
  if (qn.length < 2) return [];
  if (state.suggestDirty) buildSuggestIndex();
  const terms = qn.split(" ");
  const out = [];

  const ingHits = sug.ingredients
    .filter((e) => e.key.startsWith(qn) || e.key.includes(" " + qn))
    .sort((a, b) => (a.key.startsWith(qn) ? 0 : 1) - (b.key.startsWith(qn) ? 0 : 1) || b.total - a.total)
    .slice(0, 3);
  for (const e of ingHits) {
    const parts = [];
    if (e.local) parts.push(`${e.local} local`);
    if (e.contract) parts.push(`${e.contract} contract`);
    if (e.appl) parts.push(`${e.appl} APPL`);
    out.push({ text: e.key, hint: parts.join(" • "), kind: "ing" });
  }

  const nameHits = [];
  for (const n of sug.names) {
    if (n.low.startsWith(qn)) nameHits.push({ n, s: 0 });
    else if (terms.every((t) => n.low.includes(t))) nameHits.push({ n, s: 1 });
    if (nameHits.length > 400) break;
  }
  nameHits.sort((a, b) => a.s - b.s || a.n.label.length - b.n.label.length);
  for (const h of nameHits) {
    if (out.length >= 8) break;
    if (out.some((o) => o.text.toLowerCase() === h.n.low)) continue;
    out.push({ text: h.n.label, hint: h.n.src, kind: "name" });
  }

  if (!out.length) {
    for (const k of didYouMean(qn)) out.push({ text: k, hint: "did you mean?", kind: "fuzzy" });
  }
  return out.slice(0, 8);
}

let suggestActive = -1;
let suggestItems = [];

function renderSuggest() {
  const q = els.searchInput.value;
  suggestItems = getSuggestions(q);
  suggestActive = -1;
  if (!suggestItems.length) {
    els.suggestBox.classList.add("hidden");
    els.suggestBox.innerHTML = "";
    return;
  }
  const terms = normalizeQuery(q).split(" ");
  els.suggestBox.innerHTML = suggestItems.map((s, i) => `
    <button type="button" class="suggest-item" data-i="${i}">
      <span class="suggest-text">${highlight(s.text, terms)}</span>
      <span class="suggest-hint">${escapeHtml(s.hint)}</span>
    </button>`).join("");
  els.suggestBox.classList.remove("hidden");
}

function hideSuggest() {
  els.suggestBox.classList.add("hidden");
  suggestActive = -1;
}

function runSearch(text) {
  state.query = text;
  els.searchInput.value = text;
  state.limit = PAGE_SIZE;
  hideSuggest();
  render();
}

// ---------------------------------------------------------------------
// Import (manual CSV/JSON) — kept alongside the live sheets
// ---------------------------------------------------------------------
function parseCsvLine(line) {
  const result = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { cur += '"'; i++; } else inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      result.push(cur.trim()); cur = "";
    } else cur += ch;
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
        if (Array.isArray(arr)) { liveState.imported = arr; rebuildContractsFromLive(); }
      } catch { alert("Invalid JSON file."); }
      return;
    }
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 2) return;
    const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().trim());
    liveState.imported = lines.slice(1).map((line) => {
      const vals = parseCsvLine(line);
      const r = {};
      headers.forEach((h, idx) => { r[h] = vals[idx] || ""; });
      return {
        item: r["item"] || r["nama ubat di dalam phis"] || r["jenama"] || "",
        brand: r["jenama"] || "",
        mal: r["no. pendaftaran produk"] || r["no. pendaftaran"] || "",
        contractNo: r["no kontrak"] || "",
        contractStart: r["kontrak mula"] || "",
        contractEnd: r["kontrak tamat"] || "",
        status: r["status kontrak semasa"] || r["status pembaharuan (indikator warna)"] || "ACTIVE",
        supplier: r["pembekal"] || "",
        manufacturer: r["buatan/ pengilang"] || "",
        expected: r["jangkaan kontrak"] || "",
        fukkmGroup: r["fukkm system/group"] || r["status pool"] || "",
        risk: r["risiko jurang bekalan (semakan)"] || ""
      };
    });
    rebuildContractsFromLive();
  };
  reader.readAsText(file);
}

// ---------------------------------------------------------------------
// Indication lookup: local reference first, then openFDA (cached)
// ---------------------------------------------------------------------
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

const BB_CACHE_KEY = "med_bb_auto_cache_v1";
const BB_NEG_TTL_MS = 7 * 24 * 3600 * 1000;
const bbAuto = { failUntil: {}, cache: {}, pending: new Set(), queue: [], running: 0, rerenderTimer: null, sharedKeys: new Set(), sharedCount: 0, stats: { ok: 0, miss: 0, fail: 0, err: "" } };
try { bbAuto.cache = JSON.parse(localStorage.getItem(BB_CACHE_KEY) || "{}") || {}; } catch { bbAuto.cache = {}; }

function updateBbCachePill() {
  const el = $("bbCachePill");
  if (!el) return;
  const n = Object.values(bbAuto.cache).filter((v) => v && v.indication).length;
  el.textContent = `Indication cache: ${n} drugs` + (bbAuto.sharedCount ? ` (${bbAuto.sharedCount} shared)` : "");
  el.className = n ? "pill ok" : "pill";
}

function updateBbStatPill() {
  const el = $("bbStatPill");
  const t = bbAuto.stats;
  if (!el) return;
  if (!t.ok && !t.miss && !t.fail) { el.classList.add("hidden"); return; }
  el.classList.remove("hidden");
  el.textContent = `openFDA lookups (this session): ${t.ok} saved • ${t.miss} not on FDA • ${t.fail} failed${t.err ? ` (${t.err})` : ""}`;
  el.className = t.fail && !t.ok ? "pill pill-bad" : "pill ok";
}

function bbSaveCache() {
  try { localStorage.setItem(BB_CACHE_KEY, JSON.stringify(bbAuto.cache)); } catch {}
  updateBbCachePill();
}

// Remove label cross-references such as "(1.1)", "(5.2, 5.3)" or "[see Dosage and Administration (2.1)]"
function stripRefs(t) {
  return String(t || "")
    .replace(/\[[^\]]*\bsee\b[^\]]*\]/gi, " ")
    .replace(/\((?:\s*\d+(?:\.\d+)*\s*,?)+\)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function clipAtWord(t, max) {
  return t.length > max ? t.slice(0, max - 1).replace(/\s+\S*$/, "") + "…" : t;
}

function cleanFdaIndication(raw) {
  let t = stripRefs(raw);
  t = t.replace(/^(\d+(\.\d+)?\s*)?INDICATIONS?\s*(&|AND)\s*USAGE\s*:?\s*/i, "")
    .replace(/^(\d+(\.\d+)?\s*)+/, "")
    .replace(/^INDICATIONS?\s*(&|AND)\s*USAGE\s*:?\s*/i, "")
    .replace(/^(\d+(\.\d+)?\s*)+/, "");
  return clipAtWord(t.replace(/\s+([.,;:])/g, "$1"), 1200);
}

function cleanFdaDose(raw) {
  let t = stripRefs(raw);
  t = t.replace(/^(\d+(\.\d+)?\s*)?DOSAGE\s*(&|AND)\s*ADMINISTRATION\s*:?\s*/i, "")
    .replace(/^(\d+(\.\d+)?\s*)+/, "")
    .replace(/^(?:[A-Z][A-Za-z-]+\s){1,5}(?=(?:The|Adults?|For|Recommended)\s)/, "") // leading subsection title, e.g. "Dosage Guidelines"
    .replace(/\s+([.,;:])/g, "$1");
  return clipAtWord(t, 900);
}

// One-line indication for people in a hurry
function simplifyIndication(raw) {
  const t = stripRefs(raw);
  if (!t) return "";
  let first = t.split(/(?<=[.!?])\s+/)[0] || t;
  const colon = first.indexOf(":");
  if (colon > 40) first = first.slice(0, colon) + " (see full label text for the list)";
  return clipAtWord(first, 240);
}

// Pick the sentences that actually state an amount (e.g. "600 mg every 12 hours")
function summariseDose(raw) {
  const t = String(raw || "").trim();
  if (!t) return "";
  const sents = t.split(/(?<=[.!?])\s+/).filter(Boolean);
  const hasAmount = /\b\d+(?:\.\d+)?\s*(?:mg|mcg|µg|g|ml|units?|iu)\b/i;
  const prefer = /(recommended|usual|adults?|daily|every|once|twice|per day|times)/i;
  let picks = sents.filter((x) => hasAmount.test(x) && prefer.test(x)).slice(0, 2);
  if (!picks.length) picks = sents.filter((x) => hasAmount.test(x)).slice(0, 2);
  if (!picks.length) picks = sents.slice(0, 1);
  return clipAtWord(picks.join(" "), 320);
}

// Generic category text (not drug-specific) from the local reference file
function isGenericIndication(t) {
  return /(per|depending on|according to)\s+(the\s+)?(clinical|preparation|specific|indication)|FUKKM|NPRA|verify/i.test(String(t || ""));
}

async function fetchFdaIndication(term0) {
  const term = FDA_NAMES[term0] || term0;
  const tries = [`openfda.generic_name:"${term}"+OR+openfda.substance_name:"${term}"`];
  const first = term.split(" ")[0];
  if (first !== term) tries.push(`openfda.generic_name:"${first}"+OR+openfda.substance_name:"${first}"`);
  for (const s of tries) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 12000); // never hang: give up after 12 s
    let res;
    try {
      res = await fetch(`https://api.fda.gov/drug/label.json?search=${s.replace(/ /g, "+")}&limit=15`, { signal: ctl.signal });
    } catch (e) {
      throw new Error(e && e.name === "AbortError" ? "timed out" : (e && e.message) || "Failed to fetch");
    } finally { clearTimeout(timer); }
    if (res.status === 404) continue;
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    const results = data.results || [];
    const pickText = (r, f) => (Array.isArray(r[f]) ? r[f].join(" ") : "");
    const score = (r) => {
      const t = (pickText(r, "indications_and_usage") + " " + pickText(r, "dosage_and_administration")).toLowerCase();
      let sc = 0;
      if (/\badults?\b/.test(t)) sc += 2;
      if (/pediatric patients (6|\d+) to|children (6|\d+) to/.test(t) && !/\badults?\b/.test(t)) sc -= 3;
      if (pickText(r, "dosage_and_administration").trim()) sc += 1;
      return sc;
    };
    results.sort((a, b) => score(b) - score(a));
    for (const r of results) {
      const ind = pickText(r, "indications_and_usage");
      if (!ind.trim()) continue;
      let dose = pickText(r, "dosage_and_administration");
      if (!dose.trim()) {
        const other = results.find((x) => pickText(x, "dosage_and_administration").trim());
        dose = other ? pickText(other, "dosage_and_administration") : "";
      }
      return { indication: cleanFdaIndication(ind), dose: cleanFdaDose(dose) };
    }
  }
  return { indication: "", dose: "" };
}

function pumpBbQueue() {
  while (bbAuto.running < 3 && bbAuto.queue.length) {
    const key = bbAuto.queue.shift();
    bbAuto.running++;
    fetchFdaIndication(key)
      .then((res) => {
        const prev = bbAuto.cache[key];
        if (prev && prev.indication) {
          // already known (maybe edited in the shared sheet): keep that text, only add the dose
          bbAuto.cache[key] = { ...prev, dose: res.dose || "" };
          bbAuto.stats.ok++;
          bbSaveCache();
          if (res.dose) postIndication(key, prev.indication, res.dose);
        } else if (res.indication) {
          bbAuto.cache[key] = { indication: res.indication, dose: res.dose || "", ts: Date.now() };
          bbAuto.stats.ok++;
          bbSaveCache();
          shareIndication(key, res.indication, res.dose);
        } else {
          bbAuto.cache[key] = { indication: "", ts: Date.now(), miss: true };
          bbAuto.stats.miss++;
          bbSaveCache();
        }
      })
      .catch((e) => { // network error: do not cache, retry on a later search
        bbAuto.stats.fail++;
        bbAuto.failUntil[key] = Date.now() + 90000; // cool-down: stop the retry loop, try again after 90 s
        const m = String((e && e.message) || e);
        bbAuto.stats.err = m === "Failed to fetch" ? "blocked or offline; check that api.fda.gov is reachable" : m.includes("429") ? "rate limited, try again later" : m === "timed out" ? "openFDA did not answer within 12 s" : m;
      })
      .finally(() => {
        bbAuto.pending.delete(key);
        bbAuto.running--;
        updateBbStatPill();
        clearTimeout(bbAuto.rerenderTimer);
        bbAuto.rerenderTimer = setTimeout(render, 150);
        pumpBbQueue();
      });
  }
}

function queueFdaLookup(key) {
  if (bbAuto.pending.has(key)) return;
  bbAuto.pending.add(key);
  bbAuto.queue.push(key);
  pumpBbQueue();
}

// Only medicines get an indication/dose lookup (not gloves, wipes, devices...)
function isDrugLike(text) {
  const t = String(text || "").toLowerCase();
  if (/\b(glove|gloves|latex|nitrile|mask|syringe|needle|catheter|gauze|bandage|swab|wipe|cannula|suture|dressing|tape|wash|soap|sanitizer|sanitiser|examination)\b/.test(t) && !/\d\s*(mg|mcg|ml|iu|%)/.test(t)) return false;
  return /\d\s*(mg|mcg|µg|ug|g|ml|iu|%|unit)|\b(tablet|tab|capsule|cap|injection|inj|infusion|syrup|suspension|cream|ointment|gel|drops|solution|inhaler|patch|suppository|powder|vial|ampoule)\b/.test(t);
}

function lookupAutoIndication(text, allowFetch) {
  if (!isDrugLike(text)) return null;
  const key = extractIngredient(text);
  if (!key) return null;
  const hit = bbAuto.cache[key];
  if (hit && hit.indication) {
    let fetching = false;
    if (hit.dose === undefined && allowFetch) { queueFdaLookup(key); fetching = true; } // older entry without dose
    return {
      drugKey: key, indication: hit.indication, dose: hit.dose || "", fetching,
      fukkmStatus: "Check FUKKM Portal",
      source: hit.shared ? "Shared indication list (Google Sheet)" : "openFDA drug label (auto-lookup, saved in cache)"
    };
  }
  if (hit && hit.miss && Date.now() - hit.ts < BB_NEG_TTL_MS) return null;
  if (!allowFetch) return null;
  if ((bbAuto.failUntil[key] || 0) > Date.now()) return null; // recent failure: show "not available" instead of spinning
  queueFdaLookup(key);
  return { loading: true };
}

// Local reference first; when it is only a generic category text, prefer the drug-specific label text.
// The dose always comes from the label lookup.
// ---- MOH Medicines Formulary (MyFormulary) -------------------------------------------
// Category codes in the official file are numbers. Only codes confirmed on MyFormulary are named here;
// add the others as you confirm them, e.g. 6: "A".
const FORMULARY_CATEGORY = { 1: "A*" };
const formulary = { items: [], meta: null, ready: false, cache: new Map() };

function formularyInfo(rec) {
  if (!rec._i) rec._i = parseNameInfo(rec.n, rec.n, [rec.n]);
  return rec._i;
}

function formularyLookup(text) {
  if (!formulary.ready || !text) return null;
  const key = String(text).toLowerCase();
  if (formulary.cache.has(key)) return formulary.cache.get(key);
  const q = parseNameInfo(text, text, [text]);
  const order = { exact: 0, unverified: 1, related: 2 };
  let best = null;
  for (const rec of formulary.items) {
    const lvl = matchLevel(q, formularyInfo(rec));
    if (!lvl) continue;
    if (!best || order[lvl] < order[best.level] || (order[lvl] === order[best.level] && rec.n.length < best.rec.n.length)) best = { rec, level: lvl };
  }
  formulary.cache.set(key, best);
  return best;
}

function formularyAsIndication(m) {
  const r = m.rec;
  const cat = FORMULARY_CATEGORY[r.c] ? `Category ${FORMULARY_CATEGORY[r.c]}` : (r.c ? `Category code ${r.c}` : "");
  return {
    official: true,
    indication: r.ind,
    dose: r.dose,
    source: `MOH Medicines Formulary (MyFormulary v${formulary.meta ? formulary.meta.version : ""})`,
    formulary: r,
    level: m.level,
    category: cat
  };
}

function findIndication(textStr, ingredientHint, allowFetch = true) {
  const fm = formularyLookup(textStr) || formularyLookup(ingredientHint);
  if (fm) return formularyAsIndication(fm);
  const local = findBluebookByText(textStr);
  const auto = lookupAutoIndication(ingredientHint || textStr, allowFetch);
  if (!local) return auto;
  const ready = auto && !auto.loading ? auto : null;
  const useAuto = ready && isGenericIndication(local.indication);
  return {
    ...local,
    indication: useAuto ? ready.indication : local.indication,
    source: useAuto ? ready.source : local.source,
    dose: ready ? ready.dose : "",
    fetching: Boolean(auto && (auto.loading || auto.fetching))
  };
}

function indicationText(bb) {
  if (bb && bb.loading) return "Looking up indication (openFDA)...";
  return bb ? (bb.indication || "-") : "No indication found (local reference & openFDA).";
}

// ---------------------------------------------------------------------
// Live Google Sheets sync
//   Contract tab : header found automatically, product name = column "Item"
//   APPL tab     : header on row 7, product name = column "Deskripsi Produk"
// ---------------------------------------------------------------------
const LIVE_CONFIG_KEY = "med_search_live_sheets_v41";
const LIVE_CACHE_KEY = "med_live_data_cache_v1";
const LIVE_DEFAULTS = {
  // Paste your Apps Script web app URL between the quotes (ends with /exec).
  // Then every device (phones, PCs, colleagues) shares the indication cache and What's new feed without any setup.
  scriptUrl: "https://script.google.com/macros/s/AKfycbzydEU4AEA54330mBFMgHjyODoZcZ-PFEC_updigYg8afkCJY2w0m9sVvfdL7Ympk3LSw/exec",
  sheetId: "165i_ArBwBG43MFFrzEuCbDTY4L1dn5TcyilHJKkusTA",
  kontrakGid: "0",
  kontrakName: "Kontrak",
  applGid: "1092789583",
  applName: "APPL",
  autoRefreshMs: 600000 // 10 minutes
};
const APPL_HEADER_ROW = 7;
const MIN_REFRESH_MS = 120000;

const liveState = { KONTRAK: [], APPL: [], imported: [], timer: null, busy: false, lastSync: 0 };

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
    autoRefreshMs: Number(pick("refreshMs", "autoRefreshMs", LIVE_DEFAULTS.autoRefreshMs)) || 0,
    scriptUrl: params.get("scriptUrl") || String(saved.scriptUrl || "").trim() || LIVE_DEFAULTS.scriptUrl || ""
  };
}

function saveLiveConfig(cfg) {
  try { localStorage.setItem(LIVE_CONFIG_KEY, JSON.stringify(cfg)); } catch {}
}

// Compact format: field names once + value arrays (about 3x smaller than a list of objects),
// so the saved copy fits phones' ~5 MB browser storage limit.
const LIVE_CACHE_V2 = "med_live_cache_v2";
function packRecs(list) {
  const keys = list.length ? Object.keys(list[0]) : [];
  return { keys, rows: list.map((r) => keys.map((k) => (r[k] == null ? "" : r[k]))) };
}
function unpackRecs(p) {
  if (Array.isArray(p)) return p;
  if (!p || !Array.isArray(p.rows)) return [];
  return p.rows.map((row) => { const o = {}; p.keys.forEach((k, i) => { o[k] = row[i]; }); return o; });
}
// IndexedDB holds the big saved copies (phones limit localStorage to ~5 MB); localStorage is only a fallback.
function idbOpen() {
  return new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error("no indexedDB"));
    const r = indexedDB.open("med_search_db", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbGet(k) {
  const db = await idbOpen();
  return new Promise((res, rej) => { const q = db.transaction("kv", "readonly").objectStore("kv").get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
}
async function idbSet(k, v) {
  const db = await idbOpen();
  return new Promise((res, rej) => { const t = db.transaction("kv", "readwrite"); t.objectStore("kv").put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
}

async function saveLiveCache() {
  const obj = { ts: Date.now(), K: packRecs(liveState.KONTRAK), A: packRecs(liveState.APPL) };
  try {
    await idbSet(LIVE_CACHE_V2, obj);
    liveState.cacheErr = "";
    try { localStorage.removeItem(LIVE_CACHE_KEY); localStorage.removeItem(LIVE_CACHE_V2); } catch {} // free the old copies
    return;
  } catch { /* fall back to localStorage */ }
  const payload = JSON.stringify(obj);
  try { localStorage.setItem(LIVE_CACHE_V2, payload); liveState.cacheErr = ""; }
  catch {
    try { localStorage.removeItem(LIVE_CACHE_KEY); localStorage.removeItem(FEED_SNAP_KEY); localStorage.setItem(LIVE_CACHE_V2, payload); liveState.cacheErr = ""; }
    catch { liveState.cacheErr = "storage full"; }
  }
}

async function loadLiveCache() {
  try {
    let c = null;
    let v2 = null;
    try { v2 = await idbGet(LIVE_CACHE_V2); } catch {}
    if (!v2) { try { v2 = JSON.parse(localStorage.getItem(LIVE_CACHE_V2) || "null"); } catch {} }
    if (v2) c = { ts: v2.ts, KONTRAK: unpackRecs(v2.K), APPL: unpackRecs(v2.A) };
    else c = JSON.parse(localStorage.getItem(LIVE_CACHE_KEY) || "null");
    if (!c) return false;
    liveState.KONTRAK = Array.isArray(c.KONTRAK) ? c.KONTRAK : [];
    liveState.APPL = Array.isArray(c.APPL) ? c.APPL : [];
    liveState.lastSync = c.ts || 0;
    const t = c.ts ? new Date(c.ts).toLocaleString([], { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "?";
    setLivePill("liveSyncPill", `Live Sheet: showing saved data (${t})`, false);
    setLivePill("kontrakPill", `Contract tab: ${liveState.KONTRAK.length} records (saved)`, liveState.KONTRAK.length > 0);
    setLivePill("applPill", `APPL tab: ${liveState.APPL.length} records (saved)`, liveState.APPL.length > 0);
    refreshFeed();
    return liveState.KONTRAK.length + liveState.APPL.length > 0;
  } catch { return false; }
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

// CSV -> matrix. Blank rows are KEPT so row numbers match the Google Sheet.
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
      if (inQuotes && text[i + 1] === '"') { cur += '"'; i++; } else inQuotes = !inQuotes;
    } else if (ch === "," && !inQuotes) {
      row.push(cur.trim()); cur = "";
    } else if ((ch === "\n" || ch === "\r") && !inQuotes) {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      endRow();
    } else cur += ch;
  }
  if (cur.length > 0 || row.length > 0) endRow();
  return matrix;
}

function findHeaderRow(matrix, sourceType) {
  const isHeader = sourceType === "APPL"
    ? (cells) => cells.some((c) => c === "deskripsi produk" || c.startsWith("deskripsi produk"))
    : (cells) => cells.some((c) => c === "item");
  const norm = (r) => (r || []).map(normHeader);
  if (sourceType === "APPL" && matrix.length >= APPL_HEADER_ROW && isHeader(norm(matrix[APPL_HEADER_ROW - 1]))) {
    return APPL_HEADER_ROW - 1;
  }
  const limit = Math.min(matrix.length, 40);
  for (let i = 0; i < limit; i++) if (isHeader(norm(matrix[i]))) return i;
  return -1;
}

// Header may span TWO rows: row 7 = group titles (merged cells), row 8 = "Dahulu" / "Terkini".
// Example: "Pembekal" (L7) + "Dahulu" (L8) / "Terkini" (M8)  ->  "pembekal dahulu", "pembekal terkini"
function buildHeaders(matrix, headerIdx) {
  const top = matrix[headerIdx].map(normHeader);
  const sub = (matrix[headerIdx + 1] || []).map(normHeader);
  const isSub = (x) => x === "dahulu" || x === "terkini";
  if (sub.filter(isSub).length < 2) return { headers: top, dataStart: headerIdx + 1 };
  const headers = [];
  let carry = "";
  const width = Math.max(top.length, sub.length);
  for (let c = 0; c < width; c++) {
    if (top[c]) carry = top[c];
    headers.push(isSub(sub[c]) ? `${carry} ${sub[c]}`.trim() : (top[c] || ""));
  }
  return { headers, dataStart: headerIdx + 2 };
}

function matrixToObjects(matrix, headerIdx) {
  const { headers, dataStart } = buildHeaders(matrix, headerIdx);
  const out = [];
  for (let r = dataStart; r < matrix.length; r++) {
    const vals = matrix[r];
    if (!vals || !vals.some((v) => String(v || "").trim())) continue;
    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      const h = headers[c];
      if (!h) continue;
      const v = String(vals[c] || "").trim();
      if (!(h in obj) || (!obj[h] && v)) obj[h] = v;
    }
    out.push(obj);
  }
  return out;
}

// Prefer the CURRENT value ("terkini"), fall back to the old one ("dahulu"), then the plain column.
function pickTD(obj, base) {
  const entries = Object.entries(obj);
  for (const suffix of ["terkini", "dahulu"]) {
    const f = entries.find(([h, v]) => h.startsWith(base) && h.endsWith(suffix) && String(v || "").trim());
    if (f) return String(f[1]).trim();
  }
  const plain = entries.find(([h, v]) => h.startsWith(base) && String(v || "").trim());
  return plain ? String(plain[1]).trim() : "";
}

function pickField(obj, keys) {
  for (const k of keys) if (obj[k] && String(obj[k]).trim()) return String(obj[k]).trim();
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
    const item = isApplTab
      ? pickField(r, ["deskripsi produk", "deskripsi produk terkini", "deskripsi produk dahulu"])
      : pickField(r, ["item", "nama ubat di dalam phis", "nama ubat", "nama produk"]);
    const itemAlt = isApplTab ? pickField(r, ["deskripsi produk dahulu"]) : "";
    const kodProduk = pickField(r, ["kod produk", "kod_produk"]);
    const notes = pickField(r, ["catatan", "notes"]);
    const refNo = pickField(r, [
      "nombor rujukan kelulusan bpps, kkm dan tarikh", "nombor rujukan", "no kontrak", "no. kontrak"
    ]);
    return {
      id: isApplTab ? `APPL-LIVE-${idx + 1}` : `KONTRAK-LIVE-${idx + 1}`,
      item,
      itemAlt,
      brand: pickTD(r, "jenama") || pickField(r, ["brand"]),
      mal: pickField(r, ["no. pendaftaran produk", "no. pendaftaran", "no pendaftaran", "no. mal", "mal"]),
      kodProduk,
      kodLama: pickField(r, ["kod lama", "kod_lama"]),
      packaging: pickTD(r, "deskripsi pembungkusan") || pickTD(r, "pembungkusan") || pickField(r, ["packaging"]),
      sku: pickField(r, ["unit penyimpanan (sku)", "unit penyimpanan", "sku"]),
      moq: pickTD(r, "kuantiti pesanan minima") || pickField(r, ["moq"]),
      priceRm: pickField(r, ["harga jualan per sku (rm)", "harga terkini", "harga", "harga (rm)", "price"]),
      country: pickField(r, ["negara", "country"]),
      applCategory: isApplTab ? (pickField(r, ["kategori appl", "kategori"]) || "Category A - Medicinal Products") : "",
      expected: pickField(r, ["jangkaan kontrak"]) || pickTD(r, "jangkaan kontrak") || pickField(r, ["jangkaan"]),
      supplyDate: pickField(r, ["tarikh bekalan", "tarikh pembekalan"]),
      updatedOn: pickField(r, ["tarikh kemas kini"]),
      changeNote: pickField(r, ["catatan perubahan", "catatan pindaan"]),
      notes,
      contractNo: refNo,
      contractStart: pickField(r, ["kontrak mula", "tarikh mula"]),
      contractEnd: pickField(r, ["kontrak tamat", "tarikh tamat"]) || (isApplTab ? "APPL 2023-2026" : ""),
      status: pickField(r, ["status kontrak semasa", "status pembaharuan (indikator warna)", "status"]) || (isApplTab ? "APPL" : "ACTIVE"),
      supplier: pickTD(r, "pembekal") || pickField(r, ["supplier"]),
      manufacturer: pickTD(r, "pengilang") || pickField(r, ["buatan/ pengilang", "buatan/pengilang", "manufacturer"]),
      fukkmGroup: pickField(r, ["fukkm system/group", "status pool", "fukkm"]) || (isApplTab ? "Category A - Medicinal Products" : ""),
      risk: notes
    };
  }).filter((x) => x.item);
}

async function fetchCsvOnce(url) {
  const res = await fetch(url, { cache: "no-store", redirect: "follow" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const txt = await res.text();
  const head = txt.trim().slice(0, 200).toLowerCase();
  if (!txt.trim()) throw new Error("empty response");
  if (head.startsWith("<!doctype") || head.startsWith("<html")) {
    throw new Error("received an HTML page (sheet is not shared as 'Anyone with the link can view', or sign-in is required)");
  }
  return txt;
}

async function loadLiveTab(sourceType, sheetId, gid, name) {
  const attempts = [];
  if (gid !== "") {
    attempts.push({ label: "export+gid", url: buildExportCsvUrl(sheetId, gid) });
    attempts.push({ label: "gviz+gid", url: buildGvizCsvUrl(sheetId, { gid }) });
  }
  if (name) attempts.push({ label: "gviz+tab name", url: buildGvizCsvUrl(sheetId, { name }) });
  if (gid !== "") {
    attempts.push({ label: "proxy", url: `https://corsproxy.io/?${encodeURIComponent(buildExportCsvUrl(sheetId, gid))}` });
  }
  const errors = [];
  for (const a of attempts) {
    try {
      const matrix = parseCsvMatrix(await fetchCsvOnce(a.url));
      const headerIdx = findHeaderRow(matrix, sourceType);
      if (headerIdx < 0) {
        const want = sourceType === "APPL" ? `"Deskripsi Produk" (header on row ${APPL_HEADER_ROW})` : `"Item"`;
        throw new Error(`header ${want} not found`);
      }
      const rows = mapLiveTabRowsToEntries(matrixToObjects(matrix, headerIdx), sourceType);
      if (rows.length === 0) throw new Error("header found but no data rows");
      return { rows, via: a.label, headerRow: headerIdx + 1 };
    } catch (e) {
      const msg = e && e.message === "Failed to fetch"
        ? "request failed (blocked by CORS / network / sheet not public)"
        : (e && e.message) || String(e);
      errors.push(`${a.label}: ${msg}`);
    }
  }
  const err = new Error(errors.join(" | "));
  err.details = errors;
  throw err;
}

function setLivePill(id, text, ok) {
  const el = $(id);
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
    if (manualClick) alert("Please enter the Google Sheet ID in the menu first.");
    return;
  }
  liveState.busy = true;
  setLivePill("liveSyncPill", "Live Sheet: syncing...", false);

  const jobs = [
    { key: "KONTRAK", label: "Contract tab", pill: "kontrakPill", gid: cfg.kontrakGid, name: cfg.kontrakName },
    { key: "APPL", label: "APPL tab", pill: "applPill", gid: cfg.applGid, name: cfg.applName }
  ].filter((j) => j.gid !== "" || j.name);

  const settled = await Promise.allSettled(jobs.map((j) => loadLiveTab(j.key, cfg.sheetId, j.gid, j.name)));
  const failures = [];
  let okCount = 0;
  settled.forEach((res, i) => {
    const j = jobs[i];
    if (res.status === "fulfilled") {
      okCount++;
      liveState[j.key] = res.value.rows;
      setLivePill(j.pill, `${j.label}: ${res.value.rows.length} records (header row ${res.value.headerRow})`, true);
    } else {
      failures.push(`• ${j.label}: ${res.reason.message}`);
      const prev = liveState[j.key].length;
      setLivePill(j.pill, `${j.label}: failed${prev ? ` (using saved ${prev})` : ""}`, false);
    }
  });

  if (okCount > 0) {
    liveState.lastSync = Date.now();
    await saveLiveCache();
    for (let i = 0; i < jobs.length; i++) if (settled[i].status === "fulfilled") await detectChanges(jobs[i].key, liveState[jobs[i].key]);
    refreshFeed();
    rebuildContractsFromLive();
  }
  loadSharedIndications(cfg); // shared indication cache (non-blocking)
  loadMdar(cfg);
  loadSharedChanges(cfg); // shared what's-new feed (non-blocking)
  const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  if (!failures.length) setLivePill("liveSyncPill", `Live Sheet: synced (${nowStr})` + (liveState.cacheErr ? " - could not save a copy on this device (storage full)" : ""), !liveState.cacheErr);
  else if (okCount > 0) setLivePill("liveSyncPill", `Live Sheet: partly synced (${nowStr})`, false);
  else setLivePill("liveSyncPill", "Live Sheet: failed (see details)", false);

  if (failures.length && manualClick) {
    alert(
      "Some or all tabs could not be loaded from Google Sheets:\n\n" + failures.join("\n") +
      "\n\nCheck: (1) sharing is 'Anyone with the link can view', (2) Sheet ID and GIDs are correct, (3) the tab has the expected header."
    );
  }
  liveState.busy = false;
}

function startAutoRefresh() {
  const cfg = getLiveConfig();
  if (liveState.timer) clearInterval(liveState.timer);
  liveState.timer = null;
  if (cfg.sheetId && cfg.autoRefreshMs >= MIN_REFRESH_MS) {
    liveState.timer = setInterval(() => syncFromGoogleSheets(false), cfg.autoRefreshMs);
  }
}

// When the phone/browser comes back to the foreground, refresh if data is stale
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  const cfg = getLiveConfig();
  if (cfg.sheetId && Date.now() - liveState.lastSync > Math.max(cfg.autoRefreshMs, MIN_REFRESH_MS)) {
    syncFromGoogleSheets(false);
  }
});

function fillLiveForm() {
  const cfg = getLiveConfig();
  const set = (id, v) => { const el = $(id); if (el) el.value = v; };
  set("cfgSheetId", cfg.sheetId);
  set("cfgKontrakGid", cfg.kontrakGid);
  set("cfgApplGid", cfg.applGid);
  set("cfgScriptUrl", cfg.scriptUrl);
}

function saveLiveForm() {
  const get = (id) => ($(id)?.value || "").trim();
  let sid = get("cfgSheetId");
  const m = sid.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (m) sid = m[1];
  saveLiveConfig({ ...getLiveConfig(), sheetId: sid, kontrakGid: get("cfgKontrakGid"), applGid: get("cfgApplGid"), scriptUrl: get("cfgScriptUrl") });
  fillLiveForm();
  startAutoRefresh();
  syncFromGoogleSheets(true);
}

// ---------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------
function renderMoreInfoButton(uid) {
  const label = state.expandedIds.has(uid) ? "Hide Info" : "More Info";
  return `<button class="btn btn-secondary btn-sm more-info-btn" data-uid="${escapeHtml(uid)}" type="button">${label}</button>`;
}

function renderCompactCard({ uid, titleHtml, mfrType, statusLabel, simpleIndication, codeLabel, detailHtml, extraRows = "" }) {
  const isOpen = state.expandedIds.has(uid);
  return `
    <article class="card">
      <div class="card-top">
        <div class="card-main">
          <h3 class="card-title">${titleHtml}</h3>
          <div class="compact-lines">
            <div class="compact-row"><span class="row-label">Manufacturer :</span> <strong>${escapeHtml(mfrType)}</strong></div>
            <div class="compact-row"><span class="row-label">Status :</span> <strong>${escapeHtml(statusLabel)}</strong></div>
            ${extraRows}
            <div class="compact-row"><span class="row-label">Indication :</span> <span>${escapeHtml(simpleIndication)}</span></div>
          </div>
        </div>
        <div class="card-side">
          <span class="reg-code">${escapeHtml(codeLabel || "-")}</span>
          ${renderMoreInfoButton(uid)}
        </div>
      </div>
      ${isOpen ? `<div class="more-info-panel">${detailHtml}</div>` : ""}
    </article>`;
}

function field(label, valueHtml) {
  return `<div><span class="detail-k">${escapeHtml(label)}:</span> ${valueHtml}</div>`;
}

function renderRecord(rec, level) {
  const isAppl = isApplRecord(rec);
  const src = isAppl ? "APPL" : "Contract";
  const rows = [];
  if (isAppl) {
    if (rec.kodProduk) rows.push(field("Product code", `<strong>${escapeHtml(rec.kodProduk)}</strong>`));
    if (rec.contractNo) rows.push(field("Approval reference", escapeHtml(rec.contractNo.replace(/\r?\n/g, " "))));
    rows.push(field("Period", `<strong>${escapeHtml(rec.contractStart ? `${rec.contractStart} → ${rec.contractEnd || "-"}` : (rec.contractEnd || "APPL 2023-2026"))}</strong>`));
  } else {
    rows.push(field("Contract no.", `<strong>${escapeHtml(rec.contractNo || "-")}</strong>`));
    if (rec.kodProduk) rows.push(field("Product code", `<strong>${escapeHtml(rec.kodProduk)}</strong>`));
    if (rec.contractStart || rec.contractEnd) {
      rows.push(field("Period", `<strong>${escapeHtml(rec.contractStart || "-")}</strong> → <strong>${escapeHtml(rec.contractEnd || "-")}</strong>`));
    }
  }
  if (rec.supplier) rows.push(field("Supplier", `<strong>${escapeHtml(rec.supplier.replace(/\r?\n/g, " • "))}</strong>`));
  if (rec.manufacturer) rows.push(field("Manufacturer", `<strong>${escapeHtml(cleanCompanyOnly(rec.manufacturer))}</strong>`));
  if (rec.brand) rows.push(field("Brand", escapeHtml(rec.brand.replace(/\r?\n/g, " • "))));
  if (rec.mal) rows.push(field("Registration no.", escapeHtml(rec.mal)));
  if (rec.expected) rows.push(field("Expected contract", `<strong>${escapeHtml(rec.expected.replace(/\r?\n/g, " "))}</strong>`));
  rows.push(field("Status", `<strong>${escapeHtml(rec.status || "-")}</strong>`));
  if (rec.packaging || rec.sku || rec.moq || rec.priceRm) {
    rows.push(field("Packaging / Price", `<strong>${escapeHtml(rec.packaging || "-")}</strong> (${escapeHtml(rec.sku || "-")}, MOQ: ${escapeHtml(rec.moq || "-")}) • <strong>${escapeHtml(rec.priceRm ? "RM " + rec.priceRm : "-")}</strong>`));
  }
  if (rec.supplyDate) rows.push(field("Supply date", escapeHtml(rec.supplyDate)));
  if (rec.updatedOn) rows.push(field("Last updated", escapeHtml(rec.updatedOn)));
  if (rec.changeNote) rows.push(field("Change note", escapeHtml(rec.changeNote)));
  if (rec.risk) rows.push(field("Note", escapeHtml(rec.risk.replace(/\r?\n/g, " "))));
  const warn = level === "unverified" ? ` <span class="tag tag-warn">strength not stated</span>` : "";
  return `
    <div class="rec">
      <div class="rec-head"><span class="tag ${isAppl ? "tag-appl" : "tag-contract"}">${src}</span> ${escapeHtml(rec.item || rec.brand || "-")}${warn}</div>
      <div class="detail-grid">${rows.join("")}</div>
    </div>`;
}

function relatedNote(related) {
  if (!related.length) return "";
  const k = related.filter((r) => !isApplRecord(r)).length;
  const a = related.length - k;
  const parts = [];
  if (k) parts.push(`${k} in Contract`);
  if (a) parts.push(`${a} in APPL`);
  const ing = escapeHtml(extractIngredient(related[0].item || ""));
  return `<div class="related-note">Not shown: ${parts.join(" and ")} for other strengths / forms of the same ingredient.
    ${ing ? `<button type="button" class="link-btn" data-search="${ing}">Search “${ing}”</button>` : ""}</div>`;
}

function linksPanel(fukkmLabel) {
  return `
    <div class="panel panel-links">
      <strong>FUKKM &amp; NPRA:</strong>
      <span class="badge badge-cat" title="Taken from the FUKKM System/Group column of your Google Sheet; not verified against the FUKKM portal">${escapeHtml(fukkmLabel)}</span>
      <span class="drawer-note" style="margin:0">(class from Contract sheet)</span>
      <a class="ref-link" href="${FUKKM_URL}" target="_blank" rel="noopener noreferrer">Open FUKKM Portal ↗</a>
      <a class="ref-link" href="${QUEST3_URL}" target="_blank" rel="noopener noreferrer">Check Quest3+ NPRA ↗</a>
    </div>`;
}

function formularyPanel(bb) {
  const r = bb.formulary;
  const same = bb.level === "exact"
    ? "Same ingredient, strength and form"
    : bb.level === "unverified" ? "Same ingredient (strength or form not stated)" : "Same ingredient, but a different strength or form. Check the dose";
  const sec = (title, txt) => (txt ? `<details class="mini"><summary>${title}</summary><div class="pre-line">${escapeHtml(txt)}</div></details>` : "");
  const doseShort = r.dose.length > 420 ? clipAtWord(r.dose, 420) : r.dose;
  return `
    <div class="panel panel-bb panel-formulary detail-block">
      <div class="detail-heading">Clinical Indication (MOH Formulary)</div>
      <div class="pre-line">${escapeHtml(r.ind || "Not stated.")}</div>
      <div class="detail-heading dose-heading">Recommended dose (MOH Formulary)</div>
      <div class="pre-line">${escapeHtml(doseShort || "Not stated.")}</div>
      ${doseShort !== r.dose ? `<details class="mini"><summary>Full dosing text</summary><div class="pre-line">${escapeHtml(r.dose)}</div></details>` : ""}
      ${r.psx ? `<div class="detail-heading dose-heading">Prescriber restriction</div><div class="pre-line">${escapeHtml(r.psx)}</div>` : ""}
      <div class="detail-meta">${[bb.category, r.neml ? "On NEML" : "Not on NEML", r.sg.length ? r.sg.join(" > ") : ""].filter(Boolean).map(escapeHtml).join(" • ")}</div>
      ${sec("Contraindications", r.ci)}${sec("Precautions", r.pre)}${sec("Adverse reactions", r.adr)}${sec("Interactions", r.int)}
      <div class="detail-meta">Formulary entry: <strong>${escapeHtml(r.n)}</strong> (${escapeHtml(same)}${r.mdc ? ", MDC " + escapeHtml(r.mdc) : ""})</div>
      <div class="detail-meta">Source: ${escapeHtml(bb.source)}${formulary.meta ? ", dated " + escapeHtml(formulary.meta.date) : ""}</div>
    </div>`;
}

// ---- Registered products on Quest3+ (looked up through your Apps Script, cached in the "Quest3" tab) ----
const q3Mem = new Map();
function editDistance(a, b) {
  const m = a.length, n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
let q3Vocab = null;
function q3Query(text) {
  let t = ingTokens(text, 3)[0];
  if (!t || t.length < 5) return "";
  // complete a clipped word (e.g. "chlorhexida" -> "chlorhexidine") from the formulary vocabulary
  if (!q3Vocab && formulary.ready) {
    q3Vocab = new Set();
    for (const r of formulary.items) for (const w of String(r.n).toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/)) if (w.length >= 5) q3Vocab.add(w);
  }
  if (q3Vocab && !q3Vocab.has(t)) {
    // 1) a correctly spelled ingredient word elsewhere in the text (e.g. inside the brackets)
    const all = canonDrug(text).replace(STRENGTH_RE, " ").replace(/[^a-z\s]/g, " ").split(/\s+/).filter((w) => w.length >= 5 && q3Vocab.has(w) && !GENERIC_WORDS.has(w));
    if (all.length) t = all[0];
    else {
      // 2) closest formulary word (clipped or misspelled, e.g. "chlorhexida")
      let best = "", bd = 3;
      for (const w of q3Vocab) {
        if (w[0] !== t[0] || Math.abs(w.length - t.length) > 3) continue;
        const d = w.startsWith(t) ? 0 : editDistance(w, t);
        if (d < bd || (d === bd && best && w.length < best.length)) { bd = d; best = w; }
      }
      if (best) t = best;
    }
  }
  return t;
}

function q3Box(text, force) {
  const cfg = getLiveConfig();
  if (!cfg.scriptUrl || (!force && !isDrugLike(text))) return "";
  const q = q3Query(text);
  if (!q) return "";
  const strengths = [...parseStrengths(text)].join("|");
  return `<div class="panel panel-q3 detail-block q3-box" data-q="${escapeHtml(q)}" data-str="${escapeHtml(strengths)}"><div class="detail-heading">Registered products (Quest3+)</div><div class="q3-body">Loading from Quest3+...</div></div>`;
}

function q3Load(q) {
  if (q3Mem.has(q)) return q3Mem.get(q);
  const p = (async () => {
    const key = "q3:" + q;
    try { const c = await idbGet(key); if (c && Date.now() - c.ts < 7 * 864e5) return c.data; } catch {}
    const url = getLiveConfig().scriptUrl;
    let data = null;
    for (let i = 0; i < 6; i++) { // each call fetches up to 20 product pages; repeat until all are cached
      const r = await fetch(`${url}?action=quest&q=${encodeURIComponent(q)}`);
      data = await r.json();
      if (!data.ok) throw new Error(data.error || "Quest3+ lookup failed");
      if (!data.pending) break;
    }
    if (!data.pending) { try { await idbSet(key, { ts: Date.now(), data }); } catch {} }
    return data;
  })();
  q3Mem.set(q, p);
  p.catch(() => q3Mem.delete(q));
  return p;
}

function q3CopyText(items) {
  const n = (arr) => arr.map((x, i) => `${i + 1}. ${x}`).join("\n");
  return `Brand:\n${n(items.map((r) => r.brand))}\n\nReg. No:\n${n(items.map((r) => r.mal))}\n\nManufacturer:\n${n(items.map((r) => (r.manufacturer || "-") + (r.country ? " / " + r.country : "")))}`;
}

async function fillQ3(el) {
  const body = el.querySelector(".q3-body");
  try {
    const d = await q3Load(el.dataset.q);
    const strs = new Set(el.dataset.str ? el.dataset.str.split("|").filter(Boolean) : []);
    const items = (d.items || []).map((it) => ({ ...it, match: strs.size > 0 && [...parseStrengths(it.brand)].some((k) => strs.has(k)) }));
    if (!items.length) { body.textContent = `No registered product found for "${el.dataset.q}" on Quest3+.`; return; }
    const matched = items.filter((i) => i.match);
    const shown = matched.length ? matched : items;
    el._q3items = shown;
    const row = (i) => `<div class="q3-row"><strong>${escapeHtml(i.brand)}</strong><div>${escapeHtml(i.mal)} • ${escapeHtml(i.holder || "-")}</div><div>Manufacturer: ${escapeHtml(i.manufacturer || (i.detail ? "-" : "(loading)"))}${i.country ? " / " + escapeHtml(i.country) : ""}</div></div>`;
    const rest = items.filter((i) => !shown.includes(i));
    body.innerHTML = `
      <div class="detail-meta">${items.length} registered product(s) with "${escapeHtml(el.dataset.q)}"${matched.length ? `; ${matched.length} with the same strength shown first` : (strs.size ? "; none with the exact same strength in the name, showing all" : "")}.</div>
      ${shown.slice(0, 15).map(row).join("")}
      ${shown.length > 15 ? `<details class="mini"><summary>Show ${shown.length - 15} more</summary>${shown.slice(15).map(row).join("")}</details>` : ""}
      ${rest.length ? `<details class="mini"><summary>Other strengths or forms (${rest.length})</summary>${rest.map(row).join("")}</details>` : ""}
      ${d.pending ? `<div class="detail-meta">${d.pending} product(s) still loading. Close and reopen to continue.</div>` : ""}
      <button class="btn btn-secondary btn-sm q3-copy" type="button">Copy brand / MAL / manufacturer</button>
      <div class="detail-meta">Source: Quest3+ (NPRA), read through your Apps Script and saved in the Quest3 tab.</div>`;
  } catch (e) {
    body.textContent = "Could not load from Quest3+ (" + (e && e.message ? e.message : "error") + "). Check the Apps Script deployment.";
  }
}

function hydrateQ3() {
  document.querySelectorAll(".q3-box:not([data-done])").forEach((el) => { el.dataset.done = "1"; fillQ3(el); });
}

function indicationPanel(bb) {
  if (bb && bb.official) return formularyPanel(bb);
  if (bb && bb.loading) {
    return `<div class="panel panel-bb detail-block"><div class="detail-heading">Clinical Indication &amp; Dose</div><div>Looking up indication and dose (openFDA)...</div></div>`;
  }
  const ind = bb ? String(bb.indication || "") : "";
  const simple = simplifyIndication(ind);
  const doseFull = bb ? String(bb.dose || "") : "";
  const dose = summariseDose(doseFull);
  const doseBody = dose
    ? escapeHtml(dose)
    : (bb && bb.fetching ? "Looking up dose (openFDA)..." : "Not available. Refer to the product insert or MOH formulary.");
  return `
    <div class="panel panel-bb detail-block">
      <div class="detail-heading">Clinical Indication (simple)</div>
      <div>${simple ? escapeHtml(simple) : "No indication found (local reference &amp; openFDA)."}</div>
      ${ind && ind !== simple ? `<details class="mini"><summary>Full label text</summary><div>${escapeHtml(ind)}</div></details>` : ""}
      <div class="detail-heading dose-heading">Typical dose (US label)</div>
      <div>${doseBody}</div>
      ${doseFull && doseFull !== dose ? `<details class="mini"><summary>Full dosing text</summary><div>${escapeHtml(doseFull)}</div></details>` : ""}
      ${dose ? `<div class="detail-meta dose-warn">Reference only, taken from the US FDA label (openFDA). Verify with the MOH formulary or product insert before use.</div>` : ""}
      ${bb && bb.source ? `<div class="detail-meta">Source: ${escapeHtml(bb.source)}</div>` : ""}
    </div>`;
}

function codeOf(p) {
  return String(p.malNo || p.regNo || "-").replace(/^Semak\s+/i, "");
}

function productCard(item, cardIdx, terms) {
  const uid = item._uid;
  const m = matchContractsForProduct(item);
  const hits = [...m.exact, ...m.unverified];
  const kHits = hits.filter((x) => !isApplRecord(x));
  const aHits = hits.filter((x) => isApplRecord(x));
  const parts = ["Local"];
  if (kHits.length) parts.push(`Contract (${kHits.length})`);
  if (aHits.length) parts.push(`APPL (${aHits.length})`);
  const statusLabel = parts.join(" • ");

  const bb = findIndication(`${item.title} ${item.subtitle}`, item.subtitle || item.title, cardIdx < 10 || state.expandedIds.has(uid));
  const simpleIndication = bb && bb.loading ? "Looking up indication (openFDA)..." : (bb ? toSimpleIndication(bb.indication) : "Not available");
  const fullName = item.subtitle && item.subtitle !== item.title ? `${item.title} (${item.subtitle})` : item.title;
  const fukkmLabel = (hits[0] && hits[0].fukkmGroup) || (bb && bb.formulary && bb.formulary.sg.join(" > ")) || (bb && bb.fukkmStatus) || "Check FUKKM Portal";

  let detailHtml = "";
  if (state.expandedIds.has(uid)) {
    const contractsHtml = hits.length
      ? [...m.exact.map((r) => renderRecord(r, "exact")), ...m.unverified.map((r) => renderRecord(r, "unverified"))].join("")
      : `<div>No Contract or APPL record for this product (same ingredient, strength and form).</div>`;
    detailHtml = `
      <div class="panel panel-mfr detail-block">
        <div class="detail-heading">Local Manufacturer</div>
        <div class="detail-grid">
          ${field("Product", `<strong>${escapeHtml(fullName)}</strong>`)}
          ${field("Manufacturer", `<strong>${escapeHtml(cleanCompanyOnly(item.manufacturer) || "-")}</strong> (Local)`)}
          ${item.holder ? field("Registration holder", escapeHtml(item.holder)) : ""}
          ${item.address ? field("Address", escapeHtml(item.address)) : ""}
          ${item.phone ? field("Phone", escapeHtml(item.phone)) : ""}
          ${field("Registration no.", `<strong>${escapeHtml(codeOf(item))}</strong>`)}
        </div>
      </div>
      ${indicationPanel(bb)}
      ${q3Box(`${item.title} ${item.subtitle}`)}
      <div class="panel panel-contract detail-block">
        <div class="detail-heading">Contract &amp; APPL records for this product</div>
        ${contractsHtml}
        ${relatedNote(m.related)}
      </div>
      ${linksPanel(fukkmLabel)}`;
  }

  return renderCompactCard({
    uid, titleHtml: highlight(fullName, terms), mfrType: "Local", statusLabel, simpleIndication, codeLabel: codeOf(item), detailHtml
  });
}

function contractCard(c, cardIdx, terms) {
  const uid = c._uid;
  const isAppl = isApplRecord(c);
  const srcLabel = isAppl ? "APPL" : "Contract";
  const lm = matchProductsForContract(c);
  const local = [...lm.exact, ...lm.unverified];
  const mfrType = local.length ? "Local" : "Import";
  const statusLabel = local.length ? `${srcLabel} • Local match (${local.length})` : `${srcLabel} • No local manufacturer match`;
  const bb = findIndication(`${c.item} ${c.brand}`, c.item, cardIdx < 10 || state.expandedIds.has(uid));
  const simpleIndication = bb && bb.loading ? "Looking up indication (openFDA)..." : (bb ? toSimpleIndication(bb.indication) : "Not available");
  const cleanBrand = c.brand ? c.brand.replace(/\r?\n/g, " • ") : "";
  const fullName = cleanBrand && cleanBrand !== c.item ? `${c.item} (${cleanBrand})` : c.item;
  const fukkmLabel = c.fukkmGroup || (bb && bb.fukkmStatus) || "Check FUKKM Portal";

  let detailHtml = "";
  if (state.expandedIds.has(uid)) {
    const shown = local.slice(0, 5);
    const localHtml = local.length
      ? shown.map((p) => `
          <div class="rec">
            <div class="rec-head"><span class="tag tag-local">Local</span> ${escapeHtml(p.subtitle && p.subtitle !== p.title ? `${p.title} (${p.subtitle})` : p.title)}
              ${lm.unverified.includes(p) ? `<span class="tag tag-warn">strength not stated</span>` : ""}</div>
            <div class="detail-grid">
              ${field("Manufacturer", `<strong>${escapeHtml(cleanCompanyOnly(p.manufacturer) || "-")}</strong>`)}
              ${p.holder ? field("Registration holder", escapeHtml(p.holder)) : ""}
              ${p.address ? field("Address", escapeHtml(p.address)) : ""}
              ${p.phone ? field("Phone", escapeHtml(p.phone)) : ""}
              ${field("Registration no.", escapeHtml(codeOf(p)))}
            </div>
          </div>`).join("") + (local.length > 5 ? `<div class="related-note">… and ${local.length - 5} more local products with the same ingredient, strength and form.</div>` : "")
      : `<div>No local manufacturer found for this exact ingredient, strength and form. Treated as Import.</div>`;
    const relLocal = lm.related.length
      ? `<div class="related-note">Not shown: ${lm.related.length} local products with the same ingredient but a different strength / form.</div>` : "";

    detailHtml = `
      <div class="panel panel-contract detail-block">
        <div class="detail-heading">${srcLabel} record</div>
        ${renderRecord(c, "exact")}
      </div>
      <div class="panel panel-mfr detail-block">
        <div class="detail-heading">Local manufacturers (same ingredient, strength &amp; form)</div>
        ${localHtml}${relLocal}
      </div>
      ${indicationPanel(bb)}
      ${q3Box(c.item)}
      ${linksPanel(fukkmLabel)}`;
  }

  return renderCompactCard({
    uid, titleHtml: highlight(fullName, terms), mfrType, statusLabel, simpleIndication, codeLabel: c.mal || c.kodProduk || "-", detailHtml,
    extraRows: c.supplier ? `<div class="compact-row"><span class="row-label">Supplier :</span> <strong>${escapeHtml(c.supplier.replace(/\r?\n/g, " • "))}</strong></div>` : ""
  });
}

function bbRefCard(bb, idx) {
  const uid = `BB-${idx + 1}`;
  const title = String(bb.drugKey || "").toUpperCase();
  const key = String(bb.drugKey || "").toLowerCase();
  const localList = state.products.filter((p) => (p._nameHay || "").includes(key));
  const localCount = localList.length;
  const localRowHtml = (p) => `
      <div class="rec">
        <div class="rec-head"><span class="tag tag-local">Local</span> ${escapeHtml(p.subtitle && p.subtitle !== p.title ? `${p.title} (${p.subtitle})` : p.title)}</div>
        <div class="detail-grid">
          ${field("Manufacturer", `<strong>${escapeHtml(cleanCompanyOnly(p.manufacturer) || "-")}</strong>`)}
          ${p.holder ? field("Registration holder", escapeHtml(p.holder)) : ""}
          ${p.address ? field("Address", escapeHtml(p.address)) : ""}
          ${p.phone ? field("Phone", escapeHtml(p.phone)) : ""}
          ${field("Registration no.", escapeHtml(codeOf(p)))}
        </div>
      </div>`;
  let detailHtml = "";
  if (state.expandedIds.has(uid)) {
    const head = localList.slice(0, 10).map(localRowHtml).join("");
    const rest = localList.slice(10, 80);
    detailHtml = `
      <div class="panel panel-mfr detail-block">
        <div class="detail-heading">${localCount ? `Local products containing "${escapeHtml(key)}" (${localCount})` : "Manufacturer"}</div>
        ${localCount ? `<div class="related-note">Matched by name only. Strength and form are not compared here.</div>${head}` : "<div>Import (no local product found)</div>"}
        ${rest.length ? `<details class="mini"><summary>Show ${rest.length}${localCount > 80 ? " of " + (localCount - 10)  : ""} more</summary>${rest.map(localRowHtml).join("")}</details>` : ""}
      </div>
      ${indicationPanel(bb)}
      ${q3Box(key, true)}
      <div class="panel panel-contract"><strong>Status:</strong> None (not in current Contract or APPL records)</div>
      ${linksPanel(bb.fukkmStatus || "Check FUKKM Portal")}`;
  }
  return renderCompactCard({
    uid, titleHtml: escapeHtml(title), mfrType: localCount ? "Local" : "Import", statusLabel: "Reference only (no Contract / APPL)",
    simpleIndication: toSimpleIndication(bb.indication), codeLabel: title, detailHtml
  });
}

function formularyRefCard(r, idx) {
  const uid = "FM-" + String(r.mdc || r.n).replace(/\W+/g, "") + "-" + idx;
  const bb = formularyAsIndication({ rec: r, level: "exact" });
  const detailHtml = `${formularyPanel(bb)}${q3Box(r.n, true)}
      <div class="panel panel-contract"><strong>Status:</strong> None (not in current Contract, APPL or Local records)</div>
      ${linksPanel(r.sg.join(" > ") || "Check FUKKM Portal")}`;
  return renderCompactCard({
    uid, titleHtml: escapeHtml(r.n), mfrType: "Not in local lists", statusLabel: "MOH Formulary only" + (bb.category ? " • " + bb.category : ""),
    simpleIndication: toSimpleIndication(r.ind || "") || "See More Info", codeLabel: r.mdc || "Formulary", detailHtml
  });
}

function render() {
  const q = normalizeQuery(state.query);
  renderWhatsNew();
  els.clearBtn.classList.toggle("hidden", !state.query);
  els.showMoreBtn.classList.add("hidden");

  const isContractTab = state.cat === "APPL_KONTRAK";

  if (!q) {
    const poolSize = state.products.filter((p) => state.cat === "ALL" || p.cat === state.cat).length;
    if (isContractTab) {
      els.statusTitle.textContent = `${state.contractsList.length.toLocaleString()} APPL & Contract records available`;
      els.statusDesc.textContent = "Type a keyword to search APPL and Contract records.";
    } else {
      els.statusTitle.textContent = `${poolSize.toLocaleString()} manufacturer records available (${state.contractsList.length.toLocaleString()} APPL & Contract records searchable)`;
      els.statusDesc.textContent = "Search by drug name, active ingredient, strength (e.g. “cefuroxime 500mg”), MAL / APPL code, supplier or manufacturer. Tap More Info on a result to see details for that exact product only.";
    }
    els.resultsList.innerHTML = "";
    return;
  }

  const terms = q.split(" ").filter(Boolean);
  const qNorm = normKey(q);
  const wantProducts = !isContractTab && (state.source === "ALL" || state.source === "LOCAL");
  const wantContracts = state.source !== "LOCAL" && (isContractTab || state.cat === "ALL" || state.cat === "Farmaseutikal");

  const prodMatches = wantProducts
    ? state.products.filter((p) => (state.cat === "ALL" || p.cat === state.cat) &&
        (terms.every((t) => p._search.includes(t)) || (qNorm.length >= 4 && p._malNorm && p._malNorm.includes(qNorm))))
    : [];
  const contractMatches = wantContracts
    ? state.contractsList.filter((c) => {
        const appl = isApplRecord(c);
        if (state.source === "KONTRAK" && appl) return false;
        if (state.source === "APPL" && !appl) return false;
        return terms.every((t) => c._search.includes(t)) || (qNorm.length >= 4 && c._malNorm && c._malNorm.includes(qNorm));
      })
    : [];

  const entries = [
    ...prodMatches.map((x) => ({ kind: "p", x })),
    ...contractMatches.map((x) => ({ kind: "c", x }))
  ];
  const total = entries.length;
  const applCount = contractMatches.filter(isApplRecord).length;
  const kontrakCount = contractMatches.length - applCount;

  const bbDirectMatches = total === 0
    ? state.bluebookList.filter((bb) => {
        const k = String(bb.drugKey || "").toLowerCase().trim();
        return k && (q.includes(k) || k.includes(q));
      })
    : [];

  els.statusTitle.textContent = `${total.toLocaleString()} result${total === 1 ? "" : "s"} for “${state.query.trim()}”`;
  if (total > 0) {
    els.statusDesc.textContent = `Local ${prodMatches.length.toLocaleString()} • Contract ${kontrakCount.toLocaleString()} • APPL ${applCount.toLocaleString()}. Tap More Info to see details for that exact product only.`;
  } else {
    const dym = didYouMean(q);
    const base = bbDirectMatches.length
      ? "Not found in manufacturer or APPL/Contract lists; showing the indication reference."
      : "No matching records found.";
    els.statusDesc.innerHTML = escapeHtml(base) + (dym.length
      ? `<div class="dym">Did you mean: ${dym.map((k) => `<button type="button" class="chip" data-search="${escapeHtml(k)}">${escapeHtml(k)}</button>`).join(" ")}</div>`
      : "");
  }

  const visible = entries.slice(0, state.limit);
  const html = visible.map((e, i) => (e.kind === "p" ? productCard(e.x, i, terms) : contractCard(e.x, i, terms))).join("");
  // MOH Formulary entries that have no Contract / APPL / Local record (e.g. mirtazapine)
  let fmCards = "";
  const fmWanted = state.source === "ALL" && !isContractTab && (state.cat === "ALL" || state.cat === "Farmaseutikal");
  let fmCount = 0;
  if (fmWanted && formulary.ready) {
    const fm = formulary.items.filter((r) => {
      const hay = canonDrug(r.n).toLowerCase();
      if (!terms.every((t) => hay.includes(t))) return false;
      const w = ingTokens(r.n, 1)[0];
      return !(w && entries.some((e) => (e.x._search || "").includes(w)));
    });
    fmCount = fm.length;
    if (fm.length) {
      fmCards = `<div class="fm-heading">In MOH Formulary only (no Contract / APPL / Local record): ${fm.length}</div>` +
        fm.slice(0, 8).map(formularyRefCard).join("") +
        (fm.length > 8 ? `<div class="detail-meta">${fm.length - 8} more. Add strength or form to the search to narrow down.</div>` : "");
    }
  }
  if (total === 0 && fmCount) els.statusDesc.textContent = "Not in Local, Contract or APPL lists. Found in the MOH Formulary (reference only).";
  let mdaCards = "";
  if (mdar.ready && state.source === "ALL" && !isContractTab && state.cat !== "Farmaseutikal") {
    const md = mdar.items.filter((d) => terms.every((t) => d._s.includes(t)));
    if (md.length) {
      mdaCards = `<div class="fm-heading">Registered with MDA (medical device register): ${md.length}</div>` + md.slice(0, 10).map(mdarCard).join("") +
        (md.length > 10 ? `<div class="detail-meta">${md.length - 10} more. Add more words to narrow down.</div>` : "");
      if (total === 0) els.statusDesc.textContent = "Not in Local, Contract or APPL lists. Found in the MDA device register.";
    }
  }
  let q3Card = "";
  const q3q = terms.length === 1 ? terms[0] : "";
  if (total === 0 && !fmCount && !mdaCards && !bbDirectMatches.length && q3q.length >= 5 && getLiveConfig().scriptUrl) {
    q3Card = state.q3Search === q3q
      ? `<div class="fm-heading">Quest3+ lookup</div><div class="card"><div class="card-main">${q3Box(q3q, true)}</div></div>`
      : `<div class="fm-heading">Nothing found in the lists above.</div><button type="button" class="btn btn-secondary q3-search-btn" data-q="${escapeHtml(q3q)}">Search Quest3+ for “${escapeHtml(q3q)}”</button>`;
  }
  els.resultsList.innerHTML = html + fmCards + mdaCards + bbDirectMatches.slice(0, 10).map(bbRefCard).join("") + q3Card;
  hydrateQ3();

  if (total > visible.length) {
    els.showMoreBtn.textContent = `Show more (${(total - visible.length).toLocaleString()} remaining)`;
    els.showMoreBtn.classList.remove("hidden");
  }
}

// ---------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------
els.resultsList.addEventListener("click", (e) => {
  const qb = e.target.closest(".q3-search-btn");
  if (qb) { state.q3Search = qb.dataset.q; render(); return; }
  const cp = e.target.closest(".q3-copy");
  if (cp) {
    const box = cp.closest(".q3-box");
    const text = q3CopyText((box && box._q3items) || []);
    const done = () => { cp.textContent = "Copied. Paste into your sheet cell."; };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => window.prompt("Copy:", text));
    else window.prompt("Copy:", text);
    return;
  }
  const sb = e.target.closest("[data-search]");
  if (sb) { runSearch(sb.dataset.search); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
  const btn = e.target.closest(".more-info-btn");
  if (!btn || !btn.dataset.uid) return;
  const uid = btn.dataset.uid;
  if (state.expandedIds.has(uid)) state.expandedIds.delete(uid); else state.expandedIds.add(uid);
  render();
});

els.statusDesc.addEventListener("click", (e) => {
  const sb = e.target.closest("[data-search]");
  if (sb) runSearch(sb.dataset.search);
});

els.showMoreBtn.addEventListener("click", () => { state.limit += PAGE_SIZE; render(); });

els.importContractBtn.addEventListener("click", () => els.contractFileInput.click());
els.contractFileInput.addEventListener("change", (e) => {
  const f = e.target.files?.[0];
  if (f) handleContractImport(f);
  e.target.value = "";
});

let _searchTimer = null;
els.searchInput.addEventListener("input", (e) => {
  state.query = e.target.value;
  state.limit = PAGE_SIZE;
  els.clearBtn.classList.toggle("hidden", !state.query);
  renderSuggest();
  clearTimeout(_searchTimer);
  _searchTimer = setTimeout(render, 120);
});

els.searchInput.addEventListener("focus", () => { if (els.searchInput.value.trim().length >= 2) renderSuggest(); });
els.searchInput.addEventListener("keydown", (e) => {
  const items = els.suggestBox.querySelectorAll(".suggest-item");
  const open = !els.suggestBox.classList.contains("hidden") && items.length;
  if (e.key === "ArrowDown" && open) {
    e.preventDefault();
    suggestActive = (suggestActive + 1) % items.length;
  } else if (e.key === "ArrowUp" && open) {
    e.preventDefault();
    suggestActive = (suggestActive - 1 + items.length) % items.length;
  } else if (e.key === "Enter") {
    if (open && suggestActive >= 0) { e.preventDefault(); runSearch(suggestItems[suggestActive].text); return; }
    runSearch(els.searchInput.value);
    els.searchInput.blur();
    return;
  } else if (e.key === "Escape") { hideSuggest(); return; }
  else return;
  items.forEach((el, i) => el.classList.toggle("active", i === suggestActive));
});

// pointerdown (not click) so the input does not lose focus first
els.suggestBox.addEventListener("pointerdown", (e) => {
  const it = e.target.closest(".suggest-item");
  if (!it) return;
  e.preventDefault();
  runSearch(suggestItems[Number(it.dataset.i)].text);
});
document.addEventListener("pointerdown", (e) => {
  if (!e.target.closest(".search-wrap")) hideSuggest();
});

els.clearBtn.addEventListener("click", () => {
  state.query = "";
  els.searchInput.value = "";
  state.limit = PAGE_SIZE;
  hideSuggest();
  els.searchInput.focus();
  render();
});

els.catFilterGroup.addEventListener("click", (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  els.catFilterGroup.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
  chip.classList.add("active");
  state.cat = chip.dataset.cat;
  state.limit = PAGE_SIZE;
  render();
});

els.sourceFilterGroup.addEventListener("click", (e) => {
  const chip = e.target.closest(".chip");
  if (!chip) return;
  els.sourceFilterGroup.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
  chip.classList.add("active");
  state.source = chip.dataset.source;
  state.limit = PAGE_SIZE;
  render();
});

$("searchBtn").addEventListener("click", () => runSearch(els.searchInput.value));
$("saveCfgBtn").addEventListener("click", saveLiveForm);
$("testScriptBtn").addEventListener("click", async () => {
  const msg = $("testScriptMsg");
  const url = ($("cfgScriptUrl").value || "").trim() || getLiveConfig().scriptUrl;
  if (!url) { msg.textContent = "No Apps Script URL entered. Paste the web app URL (ends with /exec) above, press Save & Sync, then test again."; return; }
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec/.test(url)) { msg.textContent = "This does not look like a web app URL. It must start with https://script.google.com/macros/s/ and end with /exec."; return; }
  msg.textContent = "Testing...";
  try {
    const r = await fetch(url, { method: "GET" });
    const t = await r.text();
    if (!/indication cache/.test(t)) { msg.textContent = "The URL answered, but not with the indication-cache script. Check that you deployed Code.gs and that 'Who has access' is Anyone."; return; }
  } catch (e) {
    msg.textContent = "Could not reach the script. In Apps Script use Deploy > Manage deployments, check 'Who has access' = Anyone, and copy the /exec URL again.";
    return;
  }
  saveLiveConfig({ ...getLiveConfig(), scriptUrl: url });
  let n = 0;
  for (const [key, v] of Object.entries(bbAuto.cache)) {
    if (v && v.indication && !v.shared && !/glove|latex|wash|examination|mask|syringe|needle|catheter|gauze|swab|wipe/.test(key)) { postIndication(key, v.indication, v.dose); bbAuto.sharedKeys.add(key); n++; }
  }
  const sentCh = pushLocalChanges(new Set(sharedChanges.map(chId)));
  msg.textContent = `Connected OK. Sent ${n} saved drug(s) to the Indikasi tab and ${sentCh} change(s) to the Perubahan tab. Refresh the Sheet in a few seconds to see them.`;
});
$("liveSheetBtn").addEventListener("click", () => syncFromGoogleSheets(true));
$("clearCacheBtn").addEventListener("click", () => {
  if (!confirm("Clear saved Google Sheet data and the indication cache on this device?")) return;
  try { localStorage.removeItem(LIVE_CACHE_KEY); localStorage.removeItem(LIVE_CACHE_V2); localStorage.removeItem(BB_CACHE_KEY); } catch {}
  try { idbOpen().then((db) => db.transaction("kv", "readwrite").objectStore("kv").clear()); } catch {}
  location.reload();
});

// Drawer
const drawerMenuEl = $("drawerMenu");
const drawerBackdropEl = $("drawerBackdrop");
const menuToggleBtnEl = $("menuToggleBtn");
function setDrawerOpen(open) {
  drawerMenuEl.classList.toggle("hidden", !open);
  drawerBackdropEl.classList.toggle("hidden", !open);
  menuToggleBtnEl.setAttribute("aria-expanded", String(open));
}
menuToggleBtnEl.addEventListener("click", () => setDrawerOpen(drawerMenuEl.classList.contains("hidden")));
$("closeDrawerBtn").addEventListener("click", () => setDrawerOpen(false));
drawerBackdropEl.addEventListener("click", () => setDrawerOpen(false));


// ---------------------------------------------------------------------
// Shared indication cache (Google Sheet tab "Indikasi" + Apps Script)
//   READ : tab "Indikasi" (columns: key | indication | source | updated), public CSV
//   WRITE: POST to the Apps Script web app URL (optional), only for NEW drugs
// ---------------------------------------------------------------------
function postIndication(key, ind, dose) {
  const url = getLiveConfig().scriptUrl;
  if (!url) return;
  fetch(url, {
    method: "POST",
    mode: "no-cors",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ key, indication: ind, dose: dose || "", source: "openFDA drug label" })
  }).catch(() => {});
}

function shareIndication(key, ind, dose) {
  if (!getLiveConfig().scriptUrl || bbAuto.sharedKeys.has(key)) return;
  bbAuto.sharedKeys.add(key);
  postIndication(key, ind, dose);
}

async function loadSharedIndications(cfg) {
  try {
    const txt = await fetchCsvOnce(buildGvizCsvUrl(cfg.sheetId, { name: "Indikasi" }));
    const m = parseCsvMatrix(txt);
    const h = (m[0] || []).map(normHeader);
    const ki = h.indexOf("key");
    const ii = h.indexOf("indication");
    const di = h.indexOf("dose");
    if (ki < 0 || ii < 0) return; // tab missing (Google returns another sheet) -> ignore
    let n = 0;
    for (let r = 1; r < m.length; r++) {
      const key = String(m[r][ki] || "").toLowerCase().trim();
      const ind = String(m[r][ii] || "").trim();
      if (!key || !ind) continue;
      const sheetDose = di >= 0 ? String(m[r][di] || "").trim() : "";
      const prevDose = bbAuto.cache[key] && bbAuto.cache[key].dose;
      bbAuto.cache[key] = { indication: ind, dose: sheetDose || prevDose || undefined, ts: Date.now(), shared: true }; // the sheet is the source of truth
      bbAuto.sharedKeys.add(key);
      n++;
    }
    bbAuto.sharedCount = n;
    bbSaveCache();
    // contribute what this device already looked up but the shared tab does not have yet
    let pushed = 0;
    for (const [key, v] of Object.entries(bbAuto.cache)) {
      if (v && v.indication && !bbAuto.sharedKeys.has(key) && pushed < 40) { shareIndication(key, v.indication, v.dose); pushed++; }
    }
    if (n) render();
  } catch { /* shared cache is optional */ }
}

// ---------------------------------------------------------------------
// "What's new" feed (last 7 days) — shown under the search bar, hidden while searching
//   1) Rows whose "Tarikh Kemas kini" (update date) is within 7 days  -> same for every user
//   2) Tabs without update dates: changes detected against the previous sync on this device
// ---------------------------------------------------------------------
const FEED_DAYS = 7;
const FEED_LOG_KEY = "med_changes_log_v4";
const FEED_SNAP_KEY = "med_snapshot_v2";
const FEED_LIMIT = 15;
const MONTHS = {
  januari: 0, jan: 0, january: 0, februari: 1, feb: 1, february: 1, mac: 2, mar: 2, march: 2, april: 3, apr: 3,
  mei: 4, may: 4, jun: 5, june: 5, julai: 6, jul: 6, july: 6, ogos: 7, ogo: 7, aug: 7, august: 7,
  september: 8, sep: 8, sept: 8, oktober: 9, okt: 9, oct: 9, october: 9, november: 10, nov: 10,
  disember: 11, dis: 11, dec: 11, december: 11
};
let feedItems = [];
let feedExpanded = false;

function parseDateLoose(str) {
  const t = String(str || "").toLowerCase().trim();
  if (!t) return null;
  let m = t.match(/(\d{1,2})[\s\-]+([a-z]+)\.?,?[\s\-]+(\d{4})/);
  if (m && MONTHS[m[2]] !== undefined) return new Date(+m[3], MONTHS[m[2]], +m[1]);
  m = t.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  m = t.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1]); // dd/mm/yyyy
  return null;
}

function loadFeedLog() {
  try { return JSON.parse(localStorage.getItem(FEED_LOG_KEY) || "[]") || []; } catch { return []; }
}
function saveFeedLog(log) {
  const cut = Date.now() - FEED_DAYS * 864e5;
  try { localStorage.setItem(FEED_LOG_KEY, JSON.stringify(log.filter((e) => e.ts >= cut))); } catch {}
}

// Every field below is compared between syncs; any change is listed in "What's new".
const TRACKED = [
  ["item", "Item name"], ["packaging", "Packaging"], ["supplier", "Supplier"], ["manufacturer", "Manufacturer"],
  ["brand", "Brand"], ["priceRm", "Price"], ["status", "Status"], ["contractNo", "Reference"],
  ["contractStart", "Start date"], ["contractEnd", "End date"], ["moq", "MOQ"], ["sku", "SKU"],
  ["mal", "Reg. no."], ["notes", "Note"], ["expected", "Expected contract"]
];
const clip = (v) => String(v || "").replace(/\s+/g, " ").trim().slice(0, 120);
const short = (v) => (v.length > 110 ? v.slice(0, 107) + "…" : v);

function snapOf(list) {
  const seen = new Map();
  const out = {};
  for (const r of list) {
    const base = r.kodProduk ? "k:" + normKey(r.kodProduk) : "i:" + normKey(r.item) + "|" + normKey(r.mal);
    const n = (seen.get(base) || 0) + 1;
    seen.set(base, n);
    out[n > 1 ? `${base}#${n}` : base] = TRACKED.map(([f]) => clip(r[f]));
  }
  return out;
}

// Ignore drift of formula-driven columns: a days-remaining counter in "End date",
// or an "Expected contract" date that only shifts by a few days.
function realChange(i, a, b) {
  if (a === undefined || a === b) return false;
  const f = TRACKED[i][0];
  if (f === "contractEnd" && /^-?[\d,]+(\.\d+)?$/.test(a) && /^-?[\d,]+(\.\d+)?$/.test(b)) return false;
  if (f === "expected") {
    const da = parseDateLoose(a), db = parseDateLoose(b);
    if (da && db) return false; // date -> date is a recalculated (formula) value, not an edit
  }
  return true;
}

function describeDiff(p, c) {
  const parts = [];
  TRACKED.forEach(([, label], i) => {
    if (realChange(i, p[i], c[i])) parts.push(`${label}: ${short(p[i]) || "-"} → ${short(c[i]) || "-"}`);
  });
  const shown = parts.slice(0, 4).join("; ");
  return (shown + (parts.length > 4 ? ` (+${parts.length - 4} more)` : "")) || "Details changed";
}

// Compare this tab with the previous successful sync on THIS device.
// The very first sync only sets the baseline (nothing is "new" yet).
// ---- Shared change feed (Google Sheet tab "Perubahan"): every device sees what any device detected ----
let sharedChanges = [];
const chHash = (str) => { let h = 5381; for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
const chId = (e) => chHash([e.src, e.type, normKey(e.item), e.note || ""].join("|"));

function postChange(e) {
  const url = getLiveConfig().scriptUrl;
  if (!url || e.bulk) return;
  fetch(url, {
    method: "POST", mode: "no-cors", headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ action: "change", id: chId(e), ts: e.ts, src: e.src, type: e.type, item: e.item, note: e.note || "" })
  }).catch(() => {});
}

function pushLocalChanges(have) {
  const cut = Date.now() - FEED_DAYS * 864e5;
  let pushed = 0;
  for (const e of loadFeedLog()) if (e.ts >= cut && !e.bulk && !have.has(chId(e)) && pushed < 40) { postChange(e); pushed++; }
  return pushed;
}

// ---- MDA medical device registrations (tab "MDA" or "MDAR", pasted from mdar.mda.gov.my) ----
const mdar = { items: [], ready: false };
async function loadMdar(cfg) {
  for (const name of ["MDA", "MDAR"]) {
    try {
      const m = parseCsvMatrix(await fetchCsvOnce(buildGvizCsvUrl(cfg.sheetId, { name })));
      const h = (m[0] || []).map(normHeader);
      const iN = h.indexOf("device name"), iR = h.indexOf("registration no"), iE = h.indexOf("establishment"), iV = h.indexOf("validity");
      if (iN < 0 || iR < 0) continue; // tab missing: Google returns another sheet
      const seen = new Set(), items = [];
      for (let r = 1; r < m.length; r++) {
        const reg = String(m[r][iR] || "").trim(), nm = String(m[r][iN] || "").trim();
        if (!reg || !nm || seen.has(reg)) continue;
        seen.add(reg);
        const est = iE >= 0 ? String(m[r][iE] || "").trim() : "", val = iV >= 0 ? String(m[r][iV] || "").trim() : "";
        items.push({ nm, reg, est, val, _s: normSearchText([nm, reg, est]) });
      }
      mdar.items = items; mdar.ready = items.length > 0;
      if (state.query) render();
      return;
    } catch { /* optional */ }
  }
}

function mdarCard(d, idx) {
  const uid = "MDA-" + d.reg;
  const exp = (d.val.split("-").pop() || "").trim().match(/(\d{2})\/(\d{2})\/(\d{4})/);
  const expired = exp && new Date(+exp[3], +exp[2] - 1, +exp[1]) < new Date();
  const detailHtml = `<div class="panel panel-contract detail-block">
      <div class="detail-grid">${field("Device", escapeHtml(d.nm))}${field("Registration no.", `<strong>${escapeHtml(d.reg)}</strong>`)}${field("Establishment (registration holder)", escapeHtml(d.est || "-"))}${field("Validity", escapeHtml(d.val || "-"))}</div>
      <div class="detail-meta">Source: Medical Device Authority register (MDAR), copied into the MDA tab of your Sheet. Check mdar.mda.gov.my for the current status.</div></div>`;
  return renderCompactCard({
    uid, titleHtml: escapeHtml(d.nm), mfrType: d.est || "-", statusLabel: "MDA registered" + (expired ? " (validity ended)" : ""),
    simpleIndication: "Medical device (no drug indication)", codeLabel: d.reg, detailHtml
  });
}

async function loadSharedChanges(cfg) {
  let out = [];
  try {
    const txt = await fetchCsvOnce(buildGvizCsvUrl(cfg.sheetId, { name: "Perubahan" }));
    const m = parseCsvMatrix(txt);
    const h = (m[0] || []).map(normHeader);
    const ix = (n) => h.indexOf(n);
    const cut = Date.now() - FEED_DAYS * 864e5;
    // tab not created yet: Google then returns another sheet. Treat it as empty so the first changes still get sent.
    if (ix("id") >= 0 && ix("item") >= 0 && ix("ts") >= 0) {
      for (let r = 1; r < m.length; r++) {
        const ts = Number(String(m[r][ix("ts")] || "").replace(/[^0-9]/g, ""));
        const item = String(m[r][ix("item")] || "").trim();
        if (!ts || ts < cut || !item) continue;
        out.push({ ts, src: String(m[r][ix("src")] || "").trim() === "APPL" ? "APPL" : "KONTRAK", type: String(m[r][ix("type")] || "Updated").trim(), item, note: String(m[r][ix("note")] || "").trim() });
      }
    }
  } catch { return; /* network problem: shared feed is optional */ }
  sharedChanges = out;
  pushLocalChanges(new Set(out.map(chId))); // contribute what this device detected but the shared tab does not have yet
  refreshFeed();
}

async function detectChanges(tabKey, list) {
  if (!list.length) return;
  let snaps = {};
  try { snaps = (await idbGet(FEED_SNAP_KEY)) || null; } catch { snaps = null; }
  if (!snaps) { try { snaps = JSON.parse(localStorage.getItem(FEED_SNAP_KEY) || "{}") || {}; } catch { snaps = {}; } } // also migrates the old localStorage copy
  const cur = snapOf(list);
  const prev = snaps[tabKey];
  if (prev) {
    const ts = Date.now();
    const found = [];
    for (const [id, c] of Object.entries(cur)) {
      const p = prev[id];
      if (!p) found.push({ ts, src: tabKey, type: "New", item: c[0], note: "" });
      else if (c.some((v, i) => realChange(i, p[i], v))) found.push({ ts, src: tabKey, type: "Updated", item: c[0], note: describeDiff(p, c) });
    }
    for (const [id, p] of Object.entries(prev)) if (!cur[id]) found.push({ ts, src: tabKey, type: "Removed", item: p[0], note: "" });
    const log = loadFeedLog();
    const total = Object.keys(cur).length;
    if (found.length > Math.max(60, total * 0.4)) {
      // looks like the sheet structure changed, not real edits: do not flood the list
      log.push({ ts, src: tabKey, type: "Updated", bulk: true, item: `${found.length} records`, note: "Bulk change (sheet structure changed or many rows edited)" });
    } else {
      for (const f of found) {
        if (!log.some((e) => e.src === f.src && e.item === f.item && e.type === f.type && e.note === f.note)) { log.push(f); postChange(f); }
      }
    }
    saveFeedLog(log);
  }
  snaps[tabKey] = cur;
  try { await idbSet(FEED_SNAP_KEY, snaps); try { localStorage.removeItem(FEED_SNAP_KEY); } catch {} }
  catch { try { localStorage.setItem(FEED_SNAP_KEY, JSON.stringify(snaps)); } catch { /* quota: baseline not saved, no false alerts */ } }
}

function refreshFeed() {
  const now = Date.now();
  const cut = now - FEED_DAYS * 864e5;
  const out = [];
  const byDate = new Map();
  // 1) rows with an update date inside the window (same for every user)
  for (const [key, list] of [["APPL", liveState.APPL], ["KONTRAK", liveState.KONTRAK]]) {
    for (const r of list) {
      const d = parseDateLoose(r.updatedOn);
      if (!d) continue;
      const ts = d.getTime();
      if (ts >= cut && ts <= now + 864e5) {
        const e = { ts, src: key, type: /baharu|\bnew\b|tambah/i.test(r.changeNote) ? "New" : "Updated", item: r.item, note: r.changeNote || "" };
        out.push(e);
        byDate.set(key + "|" + normKey(r.item), e);
      }
    }
  }
  // 2) value changes detected by any device (shared sheet) or this one; merged into the dated entry when both exist
  const seenCh = new Set();
  for (const e of [...sharedChanges, ...loadFeedLog()]) {
    if (e.ts < cut) continue;
    const cid = chId(e);
    if (!e.bulk) { if (seenCh.has(cid)) continue; seenCh.add(cid); }
    const de = byDate.get(e.src + "|" + normKey(e.item));
    if (de && e.type === "Updated" && e.note) de.note = (de.note ? de.note + " — " : "") + e.note;
    else if (!de) out.push(e);
  }
  out.sort((a, b) => b.ts - a.ts);
  feedItems = out;
  renderWhatsNew();
}

function wnChanges(e) {
  if (e.type === "New") return `<div class="wn-chg wn-chg-new">New item added to the ${e.src === "APPL" ? "APPL" : "Contract"} sheet</div>`;
  if (!e.note) return "";
  const parts = String(e.note).split("; ").map((p) => {
    const m = p.match(/^([^:]+): (.*) → (.*)$/);
    if (!m) return `<div class="wn-chg">${escapeHtml(p)}</div>`;
    const oldV = m[2] === "-" ? "(empty)" : m[2];
    const newV = m[3] === "-" ? "(empty)" : m[3];
    return `<div class="wn-chg"><strong>${escapeHtml(m[1])}</strong><span class="wn-old">${escapeHtml(oldV)}</span><span class="wn-arrow">→</span><span class="wn-new">${escapeHtml(newV)}</span></div>`;
  });
  return `<div class="wn-changes">${parts.join("")}</div>`;
}

function renderWhatsNew() {
  const box = $("whatsNew");
  if (!box) return;
  const searching = Boolean(normalizeQuery(state.query));
  if (searching || !feedItems.length) { box.classList.add("hidden"); return; }
  const shown = feedExpanded ? feedItems : feedItems.slice(0, FEED_LIMIT);
  $("wnSub").textContent = `${feedItems.length} change${feedItems.length === 1 ? "" : "s"} in the last ${FEED_DAYS} days`;
  $("wnList").innerHTML = shown.map((e) => {
    const srcTag = e.src === "APPL" ? "tag-appl" : "tag-contract";
    const typeTag = e.type === "New" ? "tag-new" : e.type === "Removed" ? "tag-rem" : "tag-upd";
    const when = new Date(e.ts).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    const q = extractIngredient(e.item) || e.item;
    return `<li class="wn-row">
      <span class="tag ${srcTag}">${e.src === "APPL" ? "APPL" : "Contract"}</span>
      <span class="tag ${typeTag}">${escapeHtml(e.type)}</span>
      ${e.bulk ? `<strong>${escapeHtml(e.item)}</strong>` : `<button type="button" class="wn-item" data-search="${escapeHtml(q)}">${escapeHtml(e.item)}</button>`}
      ${wnChanges(e)}
      <span class="wn-date">${escapeHtml(when)}</span>
    </li>`;
  }).join("");
  const more = $("wnMore");
  if (feedItems.length > FEED_LIMIT) {
    more.textContent = feedExpanded ? "Show fewer" : `Show all ${feedItems.length}`;
    more.classList.remove("hidden");
  } else more.classList.add("hidden");
  box.classList.remove("hidden");
}

$("whatsNew").addEventListener("click", (e) => {
  const sb = e.target.closest("[data-search]");
  if (sb) { runSearch(sb.dataset.search); return; }
  if (e.target.id === "wnMore") { feedExpanded = !feedExpanded; renderWhatsNew(); }
});

// ---------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------
async function init() {
  try {
    const [prodRes, bbRes, fmRes] = await Promise.all([
      fetch("./data/products.json"),
      fetch("./data/open_bluebook_indications.json"),
      fetch("./data/formulary.json").catch(() => null)
    ]);
    if (fmRes && fmRes.ok) {
      try {
        const f = await fmRes.json();
        formulary.items = f.items || [];
        formulary.meta = { version: f.version, date: f.date };
        formulary.ready = formulary.items.length > 0;
        const pill = document.getElementById("formularyPill");
        if (pill) { pill.textContent = `MOH Formulary: ${formulary.items.length} entries (v${f.version})`; pill.classList.remove("hidden"); }
      } catch { /* formulary is optional */ }
    }
    if (!prodRes.ok) throw new Error("Failed to load data");
    state.products = await prodRes.json();
    if (bbRes && bbRes.ok) {
      state.bluebookList = await bbRes.json();
      els.bbPill.textContent = `Indication reference: ${state.bluebookList.length} entries`;
    }
  } catch {
    els.statusTitle.textContent = "Failed to load data";
    els.statusDesc.textContent = "Please make sure data/products.json exists in the repository.";
    return;
  }
  fillLiveForm();
  updateBbCachePill();
  await loadLiveCache(); // show last saved Google Sheet data instantly
  indexContracts([...liveState.KONTRAK, ...liveState.APPL]);
  prepareSearchIndex();
  render();
  startAutoRefresh();
  syncFromGoogleSheets(false); // then refresh in the background
}

init();
