# Changelog

## 3.0.0 — 2026-12-07

### Everyday and Expanded modes

- Keep one extension with **Everyday** (default) and **Expanded** tool modes in
  **Settings → Appearance → Tools shown**, or toggle with **Shift+E** outside
  text fields. Both modes share the same local library, backup/transfer formats,
  and typed Alap query support. Expanded reveals inline Video info, search field
  filters, and the full-page Search and Themes tools.

### Workspace (Search, Themes, and Backup)

- Add a packaged **Workspace** options tab (`workspace.html`) with **Search**,
  **Themes**, and **Backup** sections, opened from Settings and reused across
  clicks and browser windows while preserving unsaved drafts.
- **Search tab:** Manage bookmark tags, create and edit saved searches (Alap
  macros and named regular expressions), preview matching bookmarks, and pull
  opt-in creator keywords (**Get YouTube tags**) from a matching open watch tab.
- **Themes tab:** Move custom theme management out of the popup into the
  persistent workspace for both Chrome and Firefox. Import Ghostty palettes,
  supported sRGB XML iTerm `.itermcolors` files, dropped or pasted images and
  screenshots, and native Waypoints theme backups.
- Edit palettes live with lightness spread, saturation, swatch selection, and a
  color wheel against a real read-only popup preview, with contrast checks and
  distinct chapter/personal marker colors. Support **Edit selected theme**,
  **Save copy and use**, single-theme export, full-collection backup/restore
  with conflict handling, removal, and System reset.
- **Backup tab:** Access via **Settings → Backup & files → Import or export
  backup** to drag-and-drop or browse `.json` backup files (up to 10 MB), paste
  backup JSON, **Download JSON file**, or **Copy JSON**, with explicit conflict
  resolution (**Keep saved**, **Replace**, **Rename**, **Cancel**) for saved
  searches.

### Tags, Video info, and saved descriptions

- Hover or focus a bookmark row to reveal delete; in Expanded mode, click the
  circled **i** or press `i` to expand inline **Video info** beneath the row.
- Add or paste tags separated by spaces or commas with immediate autosave and
  one-click removal. Tags accept up to 64 ASCII letters, digits, or underscores
  with case-insensitive matching that preserves the first spelling.
- Capture video descriptions in the background from matching open YouTube tabs
  (preferring the full player response with expanded DOM fallback), repair empty
  entries on revisit, and fetch missing descriptions on demand with **Get info**
  when a video is not open.
- Automatically import description hashtags as tags on first processing, and
  provide **Add hashtags from description** to restore removed hashtags.

### Alap search, refiners, and search fields

- Vendor a pruned, offline, protocol-free Alap query core (`src/vendor/alap-tags-core/`)
  with provenance checks and build-time boundary guards.
- Support tag queries (`.tag`, `+`, `|`, `-`, grouping), nested local macros
  (`@name`, up to 10-definition depth with cycle and size guards), and bounded
  local refiners (`sort`, `reverse`, `limit`, `skip`, `shuffle`) whose result
  order stays stable across background updates until **Refresh**.
- Support named regular expressions (`/name/` and field suffixes `l`, `t`, `u`,
  `k`, `d`, `n`, `a`) with bounded pattern complexity, 100 matches per pattern,
  and a shared 20 ms scan budget.
- Add opt-in plain-text **Search fields** (Tags, Descriptions, Annotations) in
  the Expanded popup, **Settings → Bookmarks & search → Also search in**, and
  the Search workspace, persisted locally across sessions.
- Give exact saved macro names precedence over standalone `@handle` queries;
  wrap a query in quotes (such as `"@Business"`) to force literal text search.

### IndexedDB storage and JSON transfer v3 / v4

- Move primary bookmark storage to IndexedDB (`waypoints-bookmarks`, schema v2
  with `records`, `library`, and `descriptions` stores) managed by a background
  service worker (Chrome) / event page (Firefox) that serializes writes and
  validates watch-tab identity and bookmark lifetimes.
- Migrate and verify legacy journal bookmarks before retiring old keys,
  reconcile delayed journal writes, reinject autosave into open YouTube tabs
  after extension updates, and scrub old payloads on permanent deletion or trash
  expiry. Macros, preferences, and themes remain in browser-local extension
  storage with no new browser permissions.
- Extend JSON transfer with **version 3** (`tags`, `macroLibrary`) and **version
  4** (per-video saved `description` text), while keeping v1/v2, raw maps, and
  arrays readable. Omitted optional fields preserve local data; single-bookmark
  copies include that video's tags and saved description when present.

### Playback and UI polish

- Move to the beginning/end of a video with `[` / `]` when no further marker
  exists, with status text confirming the move. No extra marker indicators.
- Add a subtle 1-second popup entrance animation that respects
  `prefers-reduced-motion`.

### Packaging, documentation, and verification

- Bump release version to `3.0.0` (numeric manifest version, no prerelease
  suffix), add copyright/SPDX headers across authored sources, and emit a
  retained legal banner in generated bundles.
- Update `README.md`, `docs/behavior-reference.md`, `BUILDING.md`, and
  `THEMES.md` for 3.0 features, shortcuts, and Workspace flows.
- Expand automated coverage for IndexedDB migration/concurrency, Alap queries,
  refiners, named regex, JSON v3/v4 transfer, description/hashtag capture, and
  Workspace flows. Full `npm test` (including Alap boundary checks and offline
  reviewer-source ZIP byte-for-byte reproducibility), `keyboard-browser` (60
  real-DOM cases per adapter), and `workspace-browser` (15 scenario groups per
  adapter) pass.

## Unreleased — 2026-11-14

- Include the last segment of a channel URL, such as @Business, when
  channel-name search is enabled. Title-only search remains available when off.

- Rename Settings identifiers, selectors, test references and preview commands
  consistently throughout the implementation and current documentation.

- Reserve space around Settings controls for complete keyboard focus outlines,
  including inside animated groups and scrolling transcript-format choices.

- Move the settings gear into an external SVG asset and use a CSS mask so its
  color follows the current theme. Include the asset in both browser packages.

- Put Edit Annotation and the marker time on one line, with an accessible
  textarea label replacing the redundant visible label. Show the selected
  marker's annotation beside its channel in parentheses, clipped to one line.

- Skip the bookmark scroll container in the Tab sequence. Tabbing past About
  reaches the first bookmark directly, preserving row Up/Down navigation and
  avoiding the browser's default outline around the whole list.

- Separate the optional file-save dialog, filename checks, focus and download URL
  cleanup from clipboard/export orchestration. Preserve clipboard-first offers
  and release allocated URLs even if download anchor setup fails.

- Share the snapshot-bound relative/absolute seek flow while retaining separate
  saved-position calculations, rounding, duration fallback and player status.

- Make bookmark-action snapshots explicit instead of associating videos maps
  through a WeakMap. Capture metadata snapshots before player requests too, so
  late responses respect deletion/import/re-add and preserve unrelated edits.

- Separate keyboard editing/modal/native contexts from global and list commands
  with explicit precedence. Share immutable key/label metadata with Help and
  tooltips without introducing a dispatch engine or changing shortcut behavior.
  Preserve the early Settings asterisk, held Escape and independent paste rules.

- Separate annotation editor DOM/motion/focus lifecycle from marker selection
  and persistence. Pass immutable draft identity and lifetime with a save
  operation bound to its original snapshot. Preserve inline behavior and guard
  newer sessions from late results belonging to an older form.

- Share display timestamp formatting and narrow popup navigation/focus/dialog
  helpers. Keep subtitle precision, Settings control arrows, Help edge entry,
  and file-save cancel-only dismissal intact. Fall back to the live header when
  a previous non-row control has been detached.

- Simplify Settings form synchronization with cached controls/outputs, one scrub
  preview updater and a small plain-checkbox mapping. Use captured-field saving
  consistently for theme/thumbnails while retaining pending-state and shortcut
  toggle semantics. Keep unsaved previews separate from persistence.

- Share pure extension-side video-ID and channel-URL validation. Preserve URL
  normalization, caller-specific errors and strict field/accessor checks. Require
  string IDs in direct transcript formatting calls rather than coercing objects.
  Keep serialized page-reader checks independent and unchanged.

- Consolidate Settings, Help and annotation frame CSS around shared dimension
  and clearance tokens. Remove unused expanded-size tokens and the duplicate
  annotation-input rule. Keep the existing frame, scrolling and focus geometry;
  annotation sizing now reads its pixel bounds from the same CSS tokens.

- Give Settings defaults and numeric ranges one shared policy owner; initialize
  controls from those rules and the annotation limit from its data contract.
  Name owner-specific timers, schema versions, safety limits and reader bounds
  while preserving current values and self-contained injected functions.

- Serialize and coalesce popup refreshes. Discard reads invalidated by newer
  requests, preserve awaited action refreshes, and reuse them for their storage
  notifications. Keep external updates and recovery after read failures working.

- Expand the single on-demand annotation editor beneath its source bookmark
  instead of above the list. Use 500ms easing in both directions and follow
  expansion with list scrolling so the row and editor actions remain visible.
  Preserve drafts/focus during background refreshes, clear the form on close,
  and reserve space around controls so focus outlines are not clipped.

- Add `*` to toggle Settings outside text fields, with repeat protection and
  focus on the first group when opening. Document it in Help and the gear tooltip.

- Ease Help and Settings disclosures over 500ms in both directions. Start opening
  at zero even when a browser reports the natural height of collapsed content;
  preserve smooth reversal during rapid toggles and immediate reduced-motion behavior.

- Arrange the toolbar as search, Settings gear, Help question mark, and the
  YT Waypoints icon for About. Keep labelled tooltips and keyboard activation.

- Name the user-facing panel Settings. Use a theme-aware SVG gear
  to open it and “Hide settings” to close it. Keep the full green group focus
  outline visible above content and dividers.

- Organize Settings into six independently expandable groups with current-setting
  summaries and contextual explanations. Reuse Help's keyboard navigation,
  reversible eased motion and reduced-motion behavior. Start with all groups
  collapsed and keep the frame fixed while expanded content scrolls internally.
- Keep transcript format choices and examples inside the original popup width.
  Preserve existing preferences, actions, automatic saving and browser permissions.

## 2.3.0 — 2026-11-12

- Compact shortcut help into one-line summaries with independently expandable
  explanations. Add Up/Down focus, 333ms eased toggles, selected-row backgrounds,
  and reduced-motion support. Fix the help frame height and reserve scrollbar
  width so toggles scroll internally without resizing or shifting the popup.
- Add keyboard-driven markers (`m`, `[` / `]`), annotation editing (`a`), and
  visibility toggle (`M`). Thin blue/green lines overlay the existing timeline
  without adding row height or marker buttons/lists. Deleting a marker also
  deletes its annotation. Ctrl/Command+Enter saves the requested note editor.
  Read chapters from supported open YouTube page models and use chapter titles
  as default annotations, preserving personal overrides, clears, and removals.
  No new browser permissions or OAuth flow.
- Add independently versioned marker properties, video-start notes, retained
  chapter-removal identities, and validated version-2 JSON transfer.
- Build readable popup, content-script, and early-theme bundles using pinned
  WXT/Vite and ES-import entry points. Include local source maps, a dependency
  lockfile, and reproducible reviewer-source build instructions.
- Expand compressed JavaScript and test fixtures into consistent readable
  formatting. Clarify private storage/version helpers and subtitle time formatting;
  preserve storage fields, exported data, and playback behavior.
- Split popup coordination into focused player-client, settings, bookmark,
  export, list, input, and dialog modules. Preserve the shared action queue,
  storage lifetime guards, injected-function serialization, and established UI.
- Popup regressions now load the production HTML script order and call the
  owning modules. Existing behavior assertions remain in place.
- Group visible trash below current bookmarks, retaining newest-first ordering
  within each group. Only the focused row has a colored outline: green for
  current bookmarks, red for trash. Inactive rows retain neutral dividers.
- Add space below the visible list so the popup's rounded corners do not clip
  the final row's focus outline.
- Added support for modern YouTube transcript panels without a target ID or
  legacy language footer, using the page's video-bound `/get_panel` request.
- Parse chapter-grouped transcript paragraphs from a fresh terminal response;
  reject incomplete, ambiguous, unsupported, wrong-video, or changed-panel data.
- Modern panels supply start times only. Markdown/plain text/JSON preserve all
  passages; JSON ends remain null and SRT/WebVTT explain the missing cue ends.
- Added reader, response-schema, serializer, and clipboard/file-offer regressions
  based on the reported Firefox layout. Installed-extension retesting is pending.

## Unreleased — 2026-11-11

### Transcript completeness

- Replaced first-mounted-row extraction with a request for YouTube's complete
  selected-language response. Video-bound page tokens and matching language
  selection are required; no default-language guess or third-party API is used.
- Fail clearly on unverified/continued/loading/unknown responses, timeouts,
  oversized payloads, and navigation/language changes. Partial text is never
  copied or offered as a file, across all seven formats.
- Preserve supplied cue ends and millisecond timestamps, clipping overlaps and
  media padding. Final cues no longer extend across trailing video silence.
- Added bounded serialized-reader fixtures, 33 failure cases per adapter, and
  export/clipboard safety regressions. Full automated suite passes; current
  YouTube/native-browser integration remains to be accepted.

### Player data validation

- Added shared extension-side validation for page-derived playback, metadata,
  and transcript results, including video identity, main-frame delivery,
  operation-specific fields, numeric bounds, string/URL limits, and payload size.
- Invalid open-player responses now show an error without changing a bookmark;
  they no longer fall back to a saved-only position change.
- Metadata enrichment/autosave use the same boundary. Valid positions retain
  matching duration, and delayed frame/slider results preserve newer imports.
- Added malformed-result, no-write, empty-error, metadata/autosave, and serialized
  identity/navigation regressions. Transcript completeness was subsequently addressed by the reader changes above.

### Slider keyboard behavior

- Slider Left/Right now queues one absolute seek, without an earlier row-level
  relative seek from the document capture handler. Row arrows retain relative
  scrubbing, and sliders retain their configured step and Shift multiplier.
- Preserved slider focus after updates and left modified/composition keys to
  native handling. Added capture/target and repeat regressions.
- Added an optional headless Chrome real-DOM regression with 15 cases per built
  adapter. Full automated checks pass; installed-extension acceptance is pending.

### Bookmark data integrity

- Replaced full-map bookmark writes with shared versioned mutations so saves
  from different tabs preserve unrelated bookmarks and fields.
- Added deletion/lifetime handling so delayed saves cannot restore deleted
  bookmarks or overwrite a deliberately re-added/imported record.
- Kept JSON transfer format v1 and per-video imported-position adoption,
  including identical reimports. Settings and permissions are unchanged.
- Added safe journal checkpointing and independent-context tests for save,
  delete, re-add, import, cleanup, and storage-failure races.
- Legacy bookmarks migrate into durable checkpoints before old keys are removed.
  Export current JSON before downgrading; older builds cannot read new changes.
- Automated checks pass for both browser packages; native acceptance is pending.

### Deletion modes and trash

- Added Timed (default) and Permanent deletion modes in Options. Timed moves
  rows to hidden trash; Permanent removes stored row content immediately.
- Added persistent Show trash, searchable red-tinted trash rows, a Restore
  checkbox, and Empty trash. Current bookmarks remain in the normal list.
- Added configurable trash retention from 1–365 days, defaulting to one week.
  Expiry runs at the next active popup/YouTube-tab check; no worker or new
  permission is required. Retention changes apply to existing trash too.
- Permanent deletion/expiry also removes old journal and migration payloads,
  retaining only identity/version guards. Permanent deletion has no Undo.
- Trash stops autosaving and is excluded from bookmark JSON exports. Trash and
  permanent deletions are not silently recreated by auto-bookmark on reopening.
- Added restore-versus-expiry/bulk-delete race coverage, retention and payload
  erasure checks, popup tests, and trash color contrast checks for both themes.
- Fixed delayed settings saves discarding later checkbox/retention changes.
- Visually inspected light/dark list and Options in headless Chrome fixtures;
  corrected the narrow Options header. Native extension acceptance is pending.

## 2.2.0 — 2026-11-07

### Themes and CSS organization

- Added complete light and dark palettes in separate, self-contained theme
  files: `src/shared/themes/light.css` and `src/shared/themes/dark.css`.
- Added a persistent **System / Light / Dark** selector at the top of Options.
  System is the default and follows device appearance changes while the popup
  is open; an explicit choice overrides the device setting.
- Extracted all component colors into semantic CSS custom properties for
  surfaces, text, borders, buttons, positive actions, selection, focus, sliders,
  errors, and dialog backdrops. Native form controls use the selected theme's
  `color-scheme`.
- Moved shared typography, radii, popup dimensions, and common sizing into
  `src/shared/styles/tokens.css`. Component layout and interaction rules remain
  in `popup.css`, formatted with one declaration per line and section comments.
- Consolidated common secondary-button and select styling. Light/dark themes
  cover bookmarks, Options, transcript format explanations, help, and filename
  dialogs. Focused rows use a full outline and themed selection background.
- Added an early theme initializer, including protection against a delayed
  settings read overwriting a newer theme selection. Unknown preferences fall
  back to System; a failed initial theme read retains system styling.
- Added [THEMES.md](THEMES.md) with the CSS contract and instructions for adding
  another theme. Theme documentation and this changelog are included in the
  reviewer-source archive.
- Added automated checks for theme selection/persistence, live system changes,
  startup races, complete palette coverage, text/button/control contrast, and
  native select keyboard behavior.
- Bumped the version to 2.2.0 for this substantial theme refactor. Earlier
  2.1.0 packages remain available separately; no store submission is recorded.

## 2.1.0 — 2026-11-07

Changes since **2.0.4**, covering the local development builds 2.0.5 through
2.0.8. Version 2.1.0 packages have been built for Firefox and Chrome/Brave;
store submission and publication of this version have not been confirmed.

### Playback shortcuts

- Replaced the comma/period and angle-bracket scrub aliases with controls
  matching YouTube's shortcut layout:

  | Shortcut | Action |
  | --- | --- |
  | `,` | Previous frame |
  | `.` | Next frame |
  | `<` / Shift + comma | Decrease playback speed |
  | `>` / Shift + period | Increase playback speed |

- Frame stepping automatically pauses a playing video before seeking and
  leaves it paused afterward. There is no request to pause manually.
- Frame steps use the video's reported frame rate rather than assuming 30 fps.
  The lookup supports player statistics, selected stream formats, video data,
  and an unambiguous match to the displayed video resolution. If the frame
  rate cannot be determined, the action reports an error without pausing.
- Speed changes use YouTube's available playback rates when accessible. If
  that API is unavailable, the video element provides quarter-speed steps
  within the standard 0.25×–2× range, preserving an already higher current speed
  as the upper bound.
- These controls operate on an already-open video and respect missing-player,
  loading, changed-video, and ad states. They do not open closed videos.
- Left/Right arrows retain the configured scrub distance; Shift + Left/Right
  retains the configured multiplier.

### Transcript copying and formats

- Added uppercase `T` (Shift + t) to copy the selected video's transcript.
  Lowercase `t` continues to toggle thumbnails.
- Added **Copy transcript** in Options, targeting the previously selected
  bookmark or the current YouTube video.
- Reads timed segments from YouTube's native transcript panel in an open tab,
  using its displayed language. Opens **Show transcript** when available and
  waits up to eight seconds for content. Handles both classic and newer
  transcript segment markup, and checks for navigation during loading.
- Added seven output formats:

  | Format | Best use | Extension |
  | --- | --- | --- |
  | **Markdown with linked timestamps — default** | Obsidian notes with links back to each moment | `.md` |
  | Markdown with bold timestamps | Notes in the style of Obsidian Web Clipper | `.md` |
  | Plain text with timestamps | Text editors, email, and general clipboard use | `.txt` |
  | Plain text without timestamps | Continuous reading and text processing | `.txt` |
  | SRT subtitles | Subtitle editors and video players | `.srt` |
  | WebVTT subtitles | Web video captions and browser players | `.vtt` |
  | JSON with timed segments | Scripts, indexing, and structured processing | `.json` |

- Markdown and timed plain-text exports include the video title and source
  URL. Untimed plain text contains only transcript text. JSON includes video
  metadata and segment start/end times in seconds; it is separate from the
  existing bookmark backup format.
- Subtitle cue ends are derived from the next segment's start, with the final
  cue ending at the video duration. Timing has the precision shown in
  YouTube's transcript panel; these exports are not original caption files.
- Joined segments sharing a displayed start time to avoid zero-length cues.
  SRT/WebVTT export requires valid end times and a known final video duration;
  JSON permits an unknown final end as `null`.
- Added timing validation, Markdown escaping, Unicode support, and suggested
  transcript filenames based on the video title and ID. Failed transcript
  retrieval or formatting does not replace the clipboard with empty output.

### Options interface

- Added a persistent **Transcript format** dropdown. Hovering or focusing a
  choice displays its best use, a fuller explanation, and an example in a
  panel to the right. The popup widens while the dropdown is open.
- Added keyboard preview and selection: arrows navigate, Enter/Space select,
  and Escape cancels where the browser permits it. Previewing alone does not
  change the saved preference.
- Moved **Transcript format** and **Offer to save to file** to the bottom of
  Options, below **Export saved videos**.
- Updated shortcut help and documentation for the new controls and formats.

### Optional file saving

- Added one shared **Offer to save to file** preference, **off by default**.
  It applies to transcript copies and all-bookmark JSON exports through
  **Copy JSON** or uppercase `C`.
- Copying to the clipboard happens first. When the preference is enabled and
  copying succeeds, a small dialog asks **“Also save to file?”**
- Choosing **Yes** reveals a filename field with a suggested name. The correct
  extension is appended if needed; empty names and folder paths are rejected.
- **No thanks**, **Cancel**, and download failures preserve the clipboard copy.
  Clipboard failures do not open a save offer. Single-row JSON copy (`c`) and
  URL copy (`u`) do not trigger the offer.
- Saved files contain the same output as the clipboard and follow browser
  download settings. File-saving dialogs isolate filename typing and paste
  from background popup shortcuts and import handling.

### Player access and diagnostics

- Changed playback actions to request the page's MAIN execution world in
  current Firefox and Chromium. Firefox versions before 128 can retry in the
  isolated world when the world option is explicitly rejected.
- Guarded private player-method access and removed page-array callbacks from
  the older Firefox compatibility path.
- Added a video-element fallback for playback-speed changes.
- Replaced swallowed script failures with specific messages for injection
  errors, rejected access, empty results, and unavailable player states.

### Privacy, packaging, and verification

- No additional extension permissions, external transcript service, API key,
  or speech-recognition service were added. Transcript content is not saved
  in extension storage; pending file output is held in popup memory.
- Updated the README, privacy policy, and local handoff notes.
- Added automated coverage for player controls and failures, automatic
  pausing, all seven transcript formats, dropdown interaction, saved
  preferences, clipboard-first save offers, filename validation, cancellation,
  and downloaded content.
- The full automated suite passed for both browser flavors before the final
  version-only bump. Version 2.1.0 build/package checks also passed, including
  shared-source parity and reproducible reviewer-source builds.
- Native-browser confirmation of the reported frame-step/speed issue and
  acceptance checks for transcript extraction, dropdown layout, clipboard
  access, and file downloads remain outstanding. Automated browser/DOM mocks
  do not establish successful integration with the live YouTube page.

### Development version history

These were local development versions, not confirmed store releases:

| Version | Changes introduced |
| --- | --- |
| 2.0.5 | YouTube-style frame/speed shortcuts and initial transcript copying |
| 2.0.6 | Seven transcript formats, format explanations, and the shared optional file-save flow |
| 2.0.7 | Revised player access, compatibility fallbacks, clearer failure messages, and relocation of transcript/file options |
| 2.0.8 | Automatic pausing before frame stepping |
| 2.1.0 | Version bump and rebuilt Firefox, Chrome/Brave, and reviewer-source packages |

The shortcut-help dialog and `u` / `c` / `C` copy commands already existed in
2.0.4. This release extends them rather than introducing those commands anew.
