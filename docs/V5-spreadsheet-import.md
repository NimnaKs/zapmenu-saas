# Spreadsheet import
- CSV or XLSX first sheet (up to 5 MB, 2,000 rows). CSV supports Excel-compatible quoted text and comma/semicolon/tab-delimited files.
- Required headers: Item name, Category, Price. Optional: Item ID (MenuTap numeric ID, for update mode), Description, Available, Image URL, Image filename, Dietary labels, Currency.
- HTTPS public images are linked, not imported to storage. External hosts receive image requests (no referrer). Upload actual photos alongside the file using matching filenames for storage-managed photos. No image required; Excel embedded pictures are not extracted.
- Up to 100 selected photos, 100 MB total, 5 MB each, JPG/PNG/WebP. Matching is case-insensitive; duplicate filenames rejected. Missing photos warn and preserve current image or remain blank.
- Updates match Item ID or name + category. Blank descriptions clear the description; blank availability, dietary labels and images preserve existing values. Existing translations are preserved. Imported rows are reviewed and confirmed before one optimistic-lock menu update; currently published menus update immediately. No separate import history table or XLSX export.
- Existing database ownership, RLS, Starter entitlement checks and suspension rules remain authoritative. Spreadsheet files stay in the browser; only matched local food pictures and menu JSON are sent to Supabase. Uploaded photo objects may remain if the final write fails after an ambiguous network response.
- Build the pinned XLSX library bundle using npm ci and npm run build:import.
