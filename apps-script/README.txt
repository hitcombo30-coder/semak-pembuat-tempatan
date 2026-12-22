SHARED INDICATION CACHE - SETUP (one time, about 3 minutes)

1. Open your Google Sheet (the same one the app reads).
2. Extensions > Apps Script. Delete the sample code and paste the contents of Code.gs. Save.
3. Deploy > New deployment > gear icon > Web app.
   - Execute as: Me
   - Who has access: Anyone
   Click Deploy and authorise when asked.
4. Copy the Web app URL (ends with /exec).
5. In the app: Menu > Google Sheet settings > paste it into "Shared indication cache" > Save & Sync.

How it works
- When anyone searches a drug whose indication is not known yet, the app looks it up once (openFDA)
  and the Apps Script saves it in the "Indikasi" tab (key | indication | source | updated | dose).
- Everyone else reads that tab, so no one repeats the lookup.
- You can EDIT or ADD rows in the "Indikasi" tab yourself (e.g. to correct an indication or write
  the MOH wording). The sheet is the source of truth and overrides openFDA text.
- "key" must be the lowercase active-ingredient name (e.g. empagliflozin).

Note: anyone who opens the app can add NEW drugs through this URL (the script only accepts
ingredient-like keys, limits text length, never overwrites existing rows, and stops at 5000 rows).
If it is ever abused, delete rows in the tab or create a new deployment to get a new URL.

UPDATING AN EXISTING SETUP: paste the new Code.gs over the old one, then Deploy > Manage deployments > pencil icon >
Version: New version > Deploy. The URL stays the same. The "dose" column is added automatically.

SHARED WHAT'S NEW (v59+): Code.gs also creates a tab "Perubahan" automatically and stores every change any device detects, so all users see the same list. Redeploy as a NEW VERSION after pasting the new Code.gs.
