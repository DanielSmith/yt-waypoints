# What’s New in YT Waypoints 3.0

YT Waypoints 3.0 is a big update!

The core philosophy hasn’t changed: **everything stays local in your browser, there are no accounts or tracking, no new permissions, and every feature is free and open source.**

---

## Everyday and Expanded modes

Waypoints 3.0 ships as one extension with two ways to work:

- **Everyday (default):** Keeps the toolbar popup clean, compact, and fast—just like 2.x.
- **Expanded:** Unlocks inline video details, tags, saved descriptions, deeper search filters, and full-page editors for saved searches and custom themes.

Switch any time in **Settings → Appearance → Tools shown**, or press **`Shift+E`** in the popup (outside text fields). Both modes share the exact same library and backup format.

---

## Custom themes — no CSS required

Want Waypoints to match your terminal, wallpaper, or favorite color scheme? Open **Settings → Appearance → Manage themes** (in Expanded mode) to launch the **Themes** workspace:

- **Import Ghostty or iTerm2 themes:** Drop in an existing Ghostty file or XML `.itermcolors` preset—that alone gets you most of the way there.
- **Or start from any image:** Drag in a PNG/JPEG/WebP, or paste a screenshot right into the tab (`Command+V` / `Ctrl+V`).
- **Fine-tune live:** Adjust overall **Lightness spread** and **Saturation**, pick any swatch on the color wheel, and watch a real popup preview update immediately. Waypoints checks contrast automatically so text and chapter/personal markers stay readable.
- **Back up and share:** Export a single theme (`.waypoints-theme.json`) or your whole theme library (`.waypoints-themes.json`) as portable files.

---

## Tags, saved descriptions, and inline Video info

In Expanded mode, hover or focus any bookmark and click the circled **`i`** (or press **`i`**) to slide open **Video info** right beneath the row:

- **Fast inline tagging:** Type or paste tags separated by spaces or commas—they save automatically as you go, with case-insensitive matching that preserves your original capitalization.
- **Saved YouTube descriptions:** When you bookmark a video, Waypoints captures its description in the background so you can read and search it later—even after the YouTube tab is closed. Missing a description on an older bookmark? Click **Get info** to fetch and save it directly.
- **Automatic hashtags:** Hashtags in a video’s description (like `#synth` or `#tutorial`) are imported as tags the first time it’s processed. If you remove one and change your mind, **Add hashtags from description** brings it back.
- **Creator keywords:** In the Search workspace, **Get YouTube tags** pulls creator keywords from an open watch tab—or fetches them directly from YouTube when the tab is closed—straight into your tag draft.

---

## Deeper search, simple or power-user

- **Opt-in search fields:** Open **Search fields** in the Expanded search bar (or **Settings → Bookmarks & search → Also search in**) to include **Tags**, **Saved descriptions**, or **Annotations** in plain-text search. Your checkboxes are remembered locally.
- **Tag queries and saved searches (Alap):** Filter by tag (`.research`), combine with `+` (and), `|` (or), `-` (exclude), and parentheses, or save reusable searches as `@macros` (works in both Everyday and Expanded modes).
- **Inline regular expressions & refiners:** Use bounded regexes directly in any search or saved macro (e.g. `/(token|runs|acula)/`, field-specific `/(token|runs)/l` for titles or `/.../d` for descriptions, or combined like `.ai + /(token|claude)/ *limit:5*`) and refine results with `*sort:*`, `*reverse*`, `*limit:*`, `*skip:*`, and `*shuffle*`. Bare regex patterns in **Saved searches** wrap automatically.

---

## A dedicated Workspace for Search, Themes, and Backup

Instead of cramming heavy editors into a small toolbar popup, 3.0 adds a full-page **Workspace** tab with three sections:

- **Search:** Filter your library with plain text, tags, macros, or inline regexes, organize tags, pull creator keywords, and build and preview saved searches in one unified editor (with a built-in `?` examples guide).
- **Themes:** Import, edit, preview, export, and back up custom themes.
- **Backup:** Open via **Settings → Backup & files → Import or export backup** to drag-and-drop or browse `.json` backup files, paste backup JSON, download a backup file, or copy JSON to your clipboard—with clear conflict choices (**Keep saved**, **Replace**, **Rename**) when importing saved searches.

---

## Built to scale (IndexedDB + Backup v3/v4)

- **IndexedDB bookmark storage:** Primary bookmark storage now runs on IndexedDB managed by a background owner, giving larger libraries and saved descriptions plenty of room while keeping multi-tab autosaves safe and serialized.
- **Richer backups:** Exports now carry your tags and saved searches (JSON v3) and saved descriptions (JSON v4), while still importing older 1.x and 2.x backups cleanly.
- **Polish:** `[` and `]` now jump cleanly to the start/end of a video when no further marker exists, and the popup opens with a subtle 1-second entrance animation (respecting Reduced Motion).

---

## Upgrading from 2.x

Your existing 2.x bookmarks migrate automatically to the new local storage on update—no action needed.

