/**
 * Shared indication cache for the Medicine & Consumable Search app.
 *
 * Stores each drug's indication ONCE in a tab called "Indikasi" of THIS spreadsheet,
 * so every user of the app sees it without looking it up again.
 *
 * Setup: open your Google Sheet > Extensions > Apps Script > paste this file > Deploy >
 * New deployment > type "Web app" > Execute as: Me > Who has access: Anyone > Deploy.
 * Copy the web app URL (ends with /exec) into the app: Menu > Google Sheet settings.
 */
const SHEET_NAME = "Indikasi";
const MAX_ROWS = 5000;

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.action === "change") return handleChange(d);
    const key = String(d.key || "").toLowerCase().trim();
    const ind = String(d.indication || "").trim();

    // Basic validation: ingredient-like key, sensible text length
    if (!/^[a-z][a-z ]{2,59}$/.test(key) || ind.length < 10 || ind.length > 1500) return reply({ ok: false, error: "invalid" });

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let sh = ss.getSheetByName(SHEET_NAME);
    if (!sh) {
      sh = ss.insertSheet(SHEET_NAME);
      sh.appendRow(["key", "indication", "source", "updated"]);
    }
    const dose = String(d.dose || "").trim().slice(0, 1200);
    if (!String(sh.getRange(1, 5).getValue()).trim()) sh.getRange(1, 5).setValue("dose"); // 5th column = recommended dose

    const last = sh.getLastRow();
    if (last > MAX_ROWS) return reply({ ok: false, error: "full" });

    if (last > 1) {
      const keys = sh.getRange(2, 1, last - 1, 1).getValues().flat().map((k) => String(k).toLowerCase().trim());
      const idx = keys.indexOf(key);
      if (idx > -1) {
        // never overwrite existing text; only fill an EMPTY dose cell
        const cell = sh.getRange(idx + 2, 5);
        if (dose && !String(cell.getValue()).trim()) cell.setValue(dose);
        return reply({ ok: true, duplicate: true });
      }
    }
    sh.appendRow([key, ind, String(d.source || "openFDA drug label").slice(0, 80), new Date(), dose]);
    return reply({ ok: true });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

// Shared "What's new" feed: tab "Perubahan" (id | ts | src | type | item | note | logged)
function handleChange(d) {
  const id = String(d.id || "");
  const src = d.src === "APPL" ? "APPL" : "KONTRAK";
  const type = ["New", "Updated", "Removed"].indexOf(d.type) > -1 ? d.type : "";
  const item = String(d.item || "").trim().slice(0, 200);
  const note = String(d.note || "").trim().slice(0, 600);
  const ts = Number(d.ts);
  if (!/^[a-z0-9]{3,20}$/.test(id) || !type || !item || !ts || Math.abs(Date.now() - ts) > 8 * 864e5) return reply({ ok: false, error: "invalid" });
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName("Perubahan");
  if (!sh) { sh = ss.insertSheet("Perubahan"); sh.appendRow(["id", "ts", "src", "type", "item", "note", "logged"]); }
  const last = sh.getLastRow();
  if (last > 1) {
    const ids = sh.getRange(2, 1, last - 1, 1).getValues().flat();
    if (ids.indexOf(id) > -1) return reply({ ok: true, duplicate: true });
  }
  if (last > 3000) sh.deleteRows(2, 1000); // drop the oldest rows
  sh.appendRow([id, ts, src, type, item, note, new Date()]);
  return reply({ ok: true });
}

function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.action === "quest") return reply(questLookup(String(p.q || "")));
  return reply({ ok: true, service: "indication cache" });
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ---------------------------------------------------------------------------
// Quest3+ lookup:  <web app URL>?action=quest&q=sugammadex
// Searches Quest3+ by active ingredient (cat=1 pharmaceutical, searchBy=6), reads the result table,
// then opens each product's detail page for the manufacturer. Details are cached in tab "Quest3"
// (mal | brand | holder | manufacturer | address | updated) so each product is fetched only once.
// ---------------------------------------------------------------------------
const Q3_BASE = "https://quest3plus.bpfk.gov.my/pmo2/";
const Q3_MAX_DETAIL_PER_CALL = 20;

function q3Text(html) {
  return String(html || "")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .replace(/\s+/g, " ").trim();
}

// result table -> [{mal, product, holder}]
function q3ParseSearch(html) {
  const out = [];
  const rows = String(html || "").split(/<tr[\s>]/i);
  rows.forEach(function (row) {
    const m = row.match(/showDetail\((?:&quot;|["'])(MAL[A-Za-z0-9]+)/i);
    if (!m) return;
    const tds = [];
    const re = /<td[^>]*>([\s\S]*?)<\/td>/gi;
    let t;
    while ((t = re.exec(row))) tds.push(q3Text(t[1]));
    out.push({ mal: m[1].toUpperCase(), product: tds[2] || "", holder: tds[3] || "" });
  });
  return out;
}

const Q3_COUNTRIES = ["UNITED STATES OF AMERICA","UNITED KINGDOM","UNITED ARAB EMIRATES","SOUTH KOREA","REPUBLIC OF KOREA","NEW ZEALAND","SOUTH AFRICA","SAUDI ARABIA","CZECH REPUBLIC","SRI LANKA","HONG KONG","TAIWAN","USA","U.S.A","UK","INDIA","CHINA","MALAYSIA","SINGAPORE","INDONESIA","THAILAND","VIETNAM","PHILIPPINES","JAPAN","KOREA","AUSTRALIA","GERMANY","FRANCE","ITALY","SPAIN","PORTUGAL","NETHERLANDS","THE NETHERLANDS","BELGIUM","SWITZERLAND","AUSTRIA","IRELAND","DENMARK","SWEDEN","NORWAY","FINLAND","POLAND","HUNGARY","ROMANIA","BULGARIA","GREECE","TURKEY","SLOVENIA","SLOVAKIA","CROATIA","SERBIA","LITHUANIA","LATVIA","ESTONIA","CANADA","MEXICO","BRAZIL","ARGENTINA","ISRAEL","JORDAN","EGYPT","PAKISTAN","BANGLADESH","NEPAL","IRAN","RUSSIA","UKRAINE","CYPRUS","MALTA","LUXEMBOURG","ICELAND","BELARUS","MACEDONIA","BOSNIA AND HERZEGOVINA","MOROCCO","TUNISIA","KENYA","NIGERIA","GHANA","COLOMBIA","CHILE","PERU","CUBA","BRUNEI","MYANMAR","CAMBODIA","LAOS","MONGOLIA","KAZAKHSTAN","UZBEKISTAN"];
function q3Country(addr) {
  const a = String(addr || "").toUpperCase().replace(/[\s.,;]+$/g, "").trim();
  if (!a) return "";
  for (let i = 0; i < Q3_COUNTRIES.length; i++) {
    const c = Q3_COUNTRIES[i];
    if (a.length >= c.length && a.slice(-c.length) === c && (a.length === c.length || /[^A-Z]/.test(a.charAt(a.length - c.length - 1)))) return c === "THE NETHERLANDS" ? "NETHERLANDS" : c;
  }
  return a.split(",").pop().trim();
}

function q3Grab(t, re) {
  const m = t.match(re);
  return m ? m[1].trim() : "";
}

function q3ParseDetail(html) {
  const t = q3Text(html);
  const mfr = q3Grab(t, /Manufacturer\s*:\s*(.*?)\s*Manufacturer Address\s*:/i);
  const addr = q3Grab(t, /Manufacturer Address\s*:\s*(.*?)(?=\s*(?:Importer\s*:|Importer Address|Ingredients Information|Active Ingredient|$))/i);
  return {
    product: q3Grab(t, /Product Name\s*:\s*(.*?)\s*Registration No\s*:/i),
    holder: q3Grab(t, /Holder\s*:\s*(.*?)\s*Holder Address\s*:/i),
    manufacturer: mfr,
    address: addr,
    country: q3Country(addr)
  };
}

function q3Headers() {
  return { "X-Requested-With": "XMLHttpRequest", "Referer": Q3_BASE + "index.php", "User-Agent": "Mozilla/5.0 (compatible; formulary-lookup)" };
}

function q3FetchDetails(mals) {
  const result = {};
  for (let i = 0; i < mals.length; i += 4) { // small batches: be gentle with the server
    const batch = mals.slice(i, i + 4);
    // the site's own link may use the full number or the number without its last letter: try the full one first
    const reqs = batch.map(function (mal) {
      return { url: Q3_BASE + "detail.php?type=product&id=" + encodeURIComponent(mal), headers: q3Headers(), muteHttpExceptions: true };
    });
    const resp = UrlFetchApp.fetchAll(reqs);
    const retry = [];
    resp.forEach(function (r, k) {
      const d = r.getResponseCode() === 200 ? q3ParseDetail(r.getContentText()) : null;
      if (d && d.product) result[batch[k]] = d; else retry.push(batch[k]);
    });
    retry.forEach(function (mal) {
      const r = UrlFetchApp.fetch(Q3_BASE + "detail.php?type=product&id=" + encodeURIComponent(mal.slice(0, -1)), { headers: q3Headers(), muteHttpExceptions: true });
      const d = r.getResponseCode() === 200 ? q3ParseDetail(r.getContentText()) : null;
      if (d && d.product) result[mal] = d;
    });
    Utilities.sleep(400);
  }
  return result;
}

function q3Sheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName("Quest3");
  if (!sh) { sh = ss.insertSheet("Quest3"); sh.appendRow(["mal", "brand", "holder", "manufacturer", "address", "updated"]); }
  return sh;
}

function questLookup(q) {
  q = q.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9 \-\/(),.]{4,59}$/.test(q)) return { ok: false, error: "Enter 5 to 60 letters or numbers (Quest3+ needs at least 5 characters)." };
  const res = UrlFetchApp.fetch(Q3_BASE + "content.php", {
    method: "post", headers: q3Headers(), muteHttpExceptions: true,
    payload: { func: "search", searchBy: "6", searchTxt: q, cat: "1" }
  });
  if (res.getResponseCode() !== 200) return { ok: false, error: "Quest3+ answered HTTP " + res.getResponseCode() };
  const list = q3ParseSearch(res.getContentText());
  if (!list.length) return { ok: true, q: q, total: 0, items: [], pending: 0 };

  const sh = q3Sheet();
  const last = sh.getLastRow();
  const cache = {};
  if (last > 1) sh.getRange(2, 1, last - 1, 5).getValues().forEach(function (r) { cache[String(r[0])] = { product: r[1], holder: r[2], manufacturer: r[3], address: r[4], country: q3Country(r[4]) }; });

  const missing = list.filter(function (x) { return !cache[x.mal]; }).map(function (x) { return x.mal; }).slice(0, Q3_MAX_DETAIL_PER_CALL);
  if (missing.length) {
    const got = q3FetchDetails(missing);
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      const rows = [];
      Object.keys(got).forEach(function (mal) {
        cache[mal] = got[mal];
        rows.push([mal, got[mal].product, got[mal].holder, got[mal].manufacturer, got[mal].address, new Date()]);
      });
      if (rows.length && sh.getLastRow() < 20000) sh.getRange(sh.getLastRow() + 1, 1, rows.length, 6).setValues(rows);
    } finally { lock.releaseLock(); }
  }
  const items = list.map(function (x) {
    const c = cache[x.mal];
    return { mal: x.mal, brand: (c && c.product) || x.product, holder: (c && c.holder) || x.holder, manufacturer: c ? c.manufacturer : "", country: c ? c.country : "", detail: Boolean(c) };
  });
  return { ok: true, q: q, total: items.length, items: items, pending: items.filter(function (i) { return !i.detail; }).length };
}
