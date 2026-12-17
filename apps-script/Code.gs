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

function doGet() {
  return reply({ ok: true, service: "indication cache" });
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
