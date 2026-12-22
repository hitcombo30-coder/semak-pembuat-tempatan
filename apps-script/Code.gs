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

function doGet() {
  return reply({ ok: true, service: "indication cache" });
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
