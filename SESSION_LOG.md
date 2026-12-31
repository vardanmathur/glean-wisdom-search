---

## [2026-12-31] Glean — Fuzzy duplicates (v44), tag overlap closeness and distinct pairs (v45)

**Mode**: Claude Code

### What happened
Read-only analysis of both backlog items first, then built them. Find Duplicates now finds partial highlights within ~20% edits (6 new pairs on glean.csv, 0 before) and Kindle import flags the same cases for review only (v44). Tag overlap review now ranks by closeness excluding shared highlights, with a "Probably distinct" section, a per-pair "Distinct — stop showing" with undo, and a Hidden pairs list; threshold fixed at 0.90 (v45).

### Key decisions
- Shared matching lives inside kindleImport.ts: a dry-run test requires that file to have no imports.
- Fuzzy import flags run as a second pass and set fuzzy_match, so original decisions and the auto-skip rules are unchanged.
- normaliseQuote untouched; new normaliseForMatch used for fuzzy matching and Find Duplicates.
- New distinct-pair RPCs go through a loose wrapper until Lovable regenerates types.ts (generated file, not hand-edited).
- Closeness threshold fixed at 0.90 since scores bunch at 0.87–0.94; mean-centring experiment backlogged.

### Open threads
- [ ] Run docs/sql/2026-12-31_tag_overlap_distinct.sql in the Lovable SQL editor, then the _preview.sql; check top 20 and where 0.90 splits
- [ ] Publish glean-v44 and glean-v45 (confirm which is live); not confirmed that v43 ever was
- [ ] Live-check Find Duplicates "Contained" pairs, import fuzzy flags, Distinct / Undo / Hidden pairs
- [ ] Still open from earlier: search_logs duplicates SQL, failed-take retry card, Admin Studio Booked/Location, stale profile-dropdown version (hardcoded v21)

### Artifacts
- Commits 2e78724 (v44), the tag overlap commit (v45), and the 0.90 threshold commit; docs/sql/2026-12-31_*.sql; src/lib/{kindleImport,findDuplicateHighlights,tagOverlap}.ts

---

## [2026-12-19] Glean — CLAUDE.md, engineering notes, versioning rule

**Mode**: Claude Code

### What happened
Added CLAUDE.md and docs/ENGINEERING_NOTES.md (workflow, versioning rule, three gotchas, one pending manual SQL). Found the profile dropdown version is hardcoded `v21` in Navbar.tsx and logged it in BACKLOG.md. No app code changed.

### Key decisions
- Commit directly: yes for this repo.
- App version = `CACHE_NAME` in public/sw.js (glean-v43 now); bump by one per approved change that ships, commit ends `(vN)`, so the next shipped change is v44.
- Dropdown version fix waits for the next dev session; vite.config.ts is protected, so propose the edit and get approval first.

### Open threads
- [ ] Fix stale dropdown version (BACKLOG, P2); needs approval for any vite.config.ts edit
- [ ] Run the read-only search_logs duplicates SQL and decide on cleanup
- [ ] Live-check the failed-take retry card and Admin Studio Booked/Location columns
- [ ] Not confirmed: whether glean-v43 is live on the site

### Artifacts
- CLAUDE.md, docs/ENGINEERING_NOTES.md, BACKLOG.md

---

## [2026-12-19] Glean — Booked/Location in Admin Studio, backlog restructure, cleanup pass, take retry

**Mode**: Claude Code
**Mem0**: not connected

### What happened
Admin Studio now shows and exports Booked status and Location (6576a7f). BACKLOG.md was restructured into Next up / Later / Ideas / Pending checks. A cleanup pass hid books with no visible highlights, typed the tag overlap calls, and removed drizzle (c6b7ef1). The search page got a retry card for a failed Glean's take, and each search is now logged once (a16b6c2).
Backlog converted to the standard format (59c0dd6).

### Key decisions
- Export reads the whole admin table in id order, and drops the two columns with a warning if it can't, since blank would read as nothing booked.
- Search logging moved into the query function: remounts from cached results re-fired the old effect.
- Drizzle migration SQL kept as docs/sql records because it was the only repo copy of backlog_items and merge_books.
- Two slips fixed: a commit that went out with only deletions (77f744d), and a BACKLOG.md byte saved in the wrong encoding.

### Open threads
- [ ] Run the read-only search_logs duplicates SQL and decide on cleanup
- [ ] Live-check the failed-take retry card and Admin Studio Booked/Location columns (not seen in a browser)
- [ ] Next up: Settings "From Kindle" counter; "Access requested" after revoke (code not found); retire /admin/seed
- [ ] Not confirmed: whether glean-v43 is live on the site

### Artifacts
- BACKLOG.md, CHANGELOG.md, docs/sql/2026-10-14_*.sql, src/lib/{highlightCsv,bookList,searchLog}.ts

---

## [2026-11-29] Glean — Admin-only Location and Booked status; search within a book

**Mode**: Claude Code
**Mem0**: not connected

### What happened
Brought Location and Booked status over from the old Google Sheet (ec320da): admin-only table highlight_admin_meta, both fields in both editors, an Admin Studio filter, a Find Duplicates carry-over and a one-time import script matched on quote text (1,334 of 1,360 matched, 21 for review, 5 unmatched). Added a search box on the book page that filters loaded highlights by quote text (3e9c641).

### Key decisions
- A separate table, not columns on highlights: row-level security is per row, so columns on public rows would be readable.
- Matched on quote text (record_id no longer exists); only a single exact match is assigned, near matches and collisions go to review.
- Book search is client-side, quote text only, every word, accent-insensitive.

### Open threads
- [ ] Not confirmed in this session: table SQL and upsert SQL run, publish, and phone checks (booked filter adds up to All; book search row fits)
- [ ] test data/review.csv (21) and unmatched.csv (5) to set by hand where wanted
- [ ] Worksheet download should include refined results; conversations Stage 3 on hold (BACKLOG)

---

## [2026-11-16] Glean — Conversations Stages 1–2 shipped (Add my take, Think! fix, search refinement)

**Mode**: Claude Code
**Mem0**: not connected

### What happened
Shipped the conversations design in two stages. Stage 1 (597917c): "Add my take" on every highlight card via a note-only mode of the edit panel, an Inspire swipe guard, and Think! now picks at random from the whole library. Stage 2 (a1dc5f0, 68e166c): signed-in readers refine a search answer up to 3 times (new refine mode in synthesise-wisdom, rewrite + re-search + merge), also on poor-coverage searches; then fixed the keyboard-on-first-tap and found-count bugs from the phone test.

### Key decisions
- Note-only saves only my_notes, so a card source without visibility can never flip it.
- Refine is one edge call per tap; the rewrite is shown as "Searched again for"; failed turns do not use up a turn.
- The refine box latches once shown and keeps its draft, so a sign-in flicker cannot close the keyboard.
- The found count is the length of the list on screen; added highlights live only under "Added after refining (N)".

### Open threads
- [ ] Phone-test the keyboard-on-first-tap fix and the found-count fix (68e166c, client-only), and a poor-coverage refine
- [ ] Lovable must still deploy read-text-from-image, then try Scan on a phone
- [ ] Worksheet download should include refined results (BACKLOG)
- [ ] Stage 3 (Spar with this, save conversation as note) on hold
- [ ] Phone checks for Add my take, swipes and the mobile menu

## [2026-11-16] Glean — Scan text rebuilt, whole-card links, thumb-friendly mobile menu

**Mode**: Claude Code
**Mem0**: not connected

### What happened
Add highlight → Scan now takes a full-resolution photo (or an existing image), crops it, and an AI reads the text (highlighted text only by default, handwriting supported, "Read all text" switch); Tesseract is gone and nothing is saved. Books and Admin Books cards now open on a tap anywhere, Admin Studio has a multi-select Books filter, and the home page opens the menu with a right swipe. The mobile menu has its items at the bottom and closes on a left swipe or Back. All pushed (last commit 96cc5b3).

### Key decisions
- Scan text: the photo lives only in memory and is discarded after reading; the camera and crop screens are a nested dialog on top of Add highlight, with their own Back marker.
- Swipe rules: start at least 32px from the screen edges (the phone's own Back gesture), 70px sideways and more than twice the vertical, decided on touchend with passive listeners, off while any dialog is open.
- One Studio name: "Admin Studio" for the admin screen and "My Studio" for the personal one; imports link to My Studio.
- Menu links replace the Back marker entry, so one Back returns to the page you were on.

### Open threads
- [ ] Lovable must deploy read-text-from-image (handwriting wording, 3,000 tokens, 45 s timeout), then try Scan on a phone
- [ ] bun.lock and bun.lockb still list tesseract.js and lack react-image-crop; bun is not installed here
- [ ] generate-book-summary is public and trusts highlights sent by the browser; read them server-side (edge function change, keep out of the public repo)
- [ ] Try the right swipe, left swipe and Back on a real phone

### Artifacts
- ScanTextPanel.tsx, read-text-from-image (edge function), useSwipeToOpenMenu.ts, useSwipeToClose.ts, scanText.ts, swipe.ts, multiSelect.ts

---

## [2026-11-12] Glean — Cover cache, one-handed Inspire popup, book aliases

**Mode**: Claude Code
**Mem0**: not connected

### What happened
Book covers are now copied into our own storage silently (shared BookCover component, admin-queued edge function, original link and placeholder as fallbacks) and Admin Hub was decluttered. The Inspire Me popup got a bottom Shuffle bar, swipe-left and right-arrow shuffle, and Back closes it. Book aliases now carry old titles through renames, merges and the Kindle import, with a "New books" review step, "Also known as" in Admin Books, and edit plus sort in the overlap review. All pushed (last commit 7821494).

### Key decisions
- Covers: ids only go to the edge function, the original cover_image_url stays as the backup, and a copy counts only while cached_from matches it.
- useIsAdmin moved onto React Query (keyed by user id, cleared on sign-out) so hundreds of covers share one role check.
- Aliases are written by admins only; a confirmed rename saves one at once, an import choice saves it when the import runs.
- A failed books-and-aliases load shows an amber warning with Retry but never blocks the import.

### Open threads
- [ ] Open Admin Books as admin to fill the cover cache, then reload and confirm covers load from our storage
- [ ] Try a small import using an old book title: it should attach to the existing book or offer it in "New books"
- [ ] Delete a book's cached cover files when the book is deleted or merged (BACKLOG)
- [ ] Check the Studio "Least/Most shown in Inspire" sorts on live data (BACKLOG)

### Artifacts
- BookCover.tsx, cache-book-cover edge function, InspireDialog.tsx, bookAliases.ts, NewBooksSection.tsx, docs/sql/2026-11-05_cover_cache.sql, 2026-11-12_book_aliases.sql

---

## [2026-11-05] Glean — Inspire Me stops repeating, Find Duplicates rebuilt

**Mode**: Claude Code
**Mem0**: not connected

### What happened
Inspire Me now serves the least-shown public highlight (random tie-break, never the same book twice in a row) and counts each show; the Admin Hub has a coverage card and Admin Studio has an Inspire column, sorts and a never-shown filter. Find Duplicates was rebuilt to catch near-identical, contained and cross-book highlights, one pair at a time, merging tags, notes and your bookmark into the kept copy. Everything is pushed (last commit 10c367a).

### Key decisions
- Strict least-shown with global counts: it behaves like a shuffled deck and stores no user data; private highlights stay out for now behind an unused include_private parameter.
- Vardan runs the SQL by hand (docs/sql/2026-11-05_inspire_stats.sql); if the RPC fails the page falls back to the old random method.
- A pair that is both contained and near-identical is treated as contained, so the default keeps the longer text.
- The earlier "narrow subset" hunch was mostly plain random repeats (50% chance of a repeat within ~46 shuffles); the real narrow-slice bug is in Think!, not Inspire.

### Open threads
- [ ] Deploy check: Shuffle a few times, then the Hub card should climb from 0; truncate highlight_inspire_stats before real use
- [ ] Verify the Studio "Least/Most shown in Inspire" sorts (embedded-column ordering untested)
- [ ] Think! picks only from an early slice of the library (BACKLOG)
- [ ] Check pg_policies on highlights has no leftover USING (true) SELECT policy

### Artifacts
- inspire.ts, InspireStatsCard.tsx, findDuplicateHighlights.ts, DuplicateHighlightPairs.tsx, docs/sql/2026-11-05_inspire_stats.sql

---

## [2026-11-03] Glean — Admin quick menu, safer book deletes, docs brought up to date

**Mode**: Claude Code
**Mem0**: not connected

### What happened
Shipped an admin-only floating quick menu: draggable radial shortcuts that snap to the left or right edge, rearrangeable by press-and-hold, half transparent when idle, and Back now closes the Add highlight window. Every book delete now names the book(s) first and re-checks highlights right before deleting. CHANGELOG, README and BACKLOG were stale since 10-13 and are now caught up. All code pushed (last commit 9b34ee7).

### Key decisions
- Quick menu is one ordered array in src/lib/quickMenu.ts; order and side are saved per device in localStorage, so no database change.
- Arrange opens as a plain Dialog, not a drawer, because a drawer can treat the finger's release after a hold as an outside tap.
- Back handling pushes one same-URL history entry and pops it exactly once; Back-close never pops, so no double navigation.
- README's duplicate backlog replaced by a pointer to BACKLOG.md so there is one list.

### Open threads
- [ ] Try the quick menu on the phone: drag and snap, hold to arrange, Back inside Add highlight
- [ ] Work through the Overlap review pairs; deploy generate-embeddings via Lovable and run "Refresh now"
- [ ] Delete the 34 migrated Inbox rows (keep 2 Security rows); drop merge_tags / preview_tag_merge

### Artifacts
- QuickMenu.tsx, QuickMenuArrange.tsx, useCloseOnBack.ts, quickMenu.ts, CHANGELOG.md, README.md, BACKLOG.md

---

## [2026-10-23] Glean — Tag overlap review, fingerprints with notes, backlog sync

**Mode**: Claude Code
**Mem0**: not connected

### What happened
Shipped the Tag Management overlap review (ranked pairs, one highlight at a time: Keep both / Remove / Skip / Undo), correct tag counts with an Unused & unlisted card, and an admin fingerprint panel. Fingerprints are now quote + tags + notes, untagged highlights are skipped, and a shared helper refreshes them in the background when a tagged highlight's quote, tags or notes change. Retired analyse-tags and the old overlap picker; BACKLOG.md updated and pushed (last commit 7bc86cf).

### Key decisions
- Whole-tag merge replaced by per-highlight decisions, every action on exactly one highlight, so a wrong call is always one undo.
- Never fingerprint untagged highlights; a tag reorder is not a change, so it does not trigger a refresh.
- Vardan runs the SQL by hand; the record lives in docs/sql, not supabase/migrations.
- Refresh loop stops when a call rebuilds 0 with rows remaining, so a failing row cannot spin it forever.

### Open threads
- [ ] Work through the Overlap review pairs on the live data
- [ ] A highlight whose last tag is removed keeps its stale fingerprint
- [ ] Drop merge_tags / preview_tag_merge; switch tagOverlap.ts to the generated types
- [ ] CHANGELOG, README and SESSION entries for the 10-21 and 10-23 work

### Artifacts
- tagOverlap.ts, refreshFingerprint.ts, TagOverlapReview.tsx, FingerprintPanel.tsx, docs/sql/2026-10-23_tag_overlap_review.sql

---

## [2026-10-21] Glean — Admin book links, smarter Find Duplicates, repo cleanup

**Mode**: Claude Code
**Mem0**: not connected

### What happened
Admin Books titles now link to their book pages (plus "View book page" in the edit Sheet). Find Duplicates was rewritten as a tested pure function that matches across subtitles, articles, number words and non-Latin scripts. Fixed the Lovable/GitHub split by taking Lovable's previewAuthStorage.ts, deleted the stale branches, and synced BACKLOG.md. Everything is pushed to main (last commit b0307eb).

### Key decisions
- Title prefix match needs a whole-word boundary and an 8-character minimum, so "Dune" never groups with "Dune Messiah".
- Normalisation keeps Unicode letters and marks (\p{L}\p{M}\p{N}), so Hindi titles don't collapse to empty strings.
- Take Lovable's auto-generated file rather than hand-edit it; branches deleted only after checking nothing unique was on them.
- glean-inbox-reference.md stays out of git via .git/info/exclude, not .gitignore.

### Open threads
- [ ] Look through the first real Find Duplicates results for false positives (shared titles by different authors)
- [ ] Delete the 34 migrated Inbox rows, keeping the 2 Security rows (needs go-ahead)
- [ ] Alias table for merged books; first real merge on a small pair
- [ ] Tag work: fix AI tag analysis, tag overlap report (see BACKLOG.md)

### Artifacts
- findDuplicateBooks.ts + tests, AdminBooks.tsx, BACKLOG.md

---

## [2026-10-14] Glean — Book merge, ISBN search, Inbox, BACKLOG.md

**Mode**: Claude Code
**Mem0**: not connected

### What happened
Shipped the admin book merge (preview and merge functions, tested on throwaway books, then the dialog), single-book Find ISBN in the edit Sheet (tested on phone, works), and turned the in-app backlog into a quick-capture Inbox. Created BACKLOG.md as the master list. Removed Lovable's leftover test rows from production (123 books, 1,485 highlights).

### Key decisions
- ISBN search: single book first, in the edit Sheet only, as a bottom drawer on mobile. Bulk is a someday item.
- Search Open Library and Google Books from the browser. Neither existing edge function returned what was needed. A server function is only worth building if Google lookups fail often or bulk is needed.
- GitHub BACKLOG.md is the single master list. The in-app page is an Inbox for jotting things down.
- Security items stay out of the public repo's BACKLOG.md until the repo is private.

### Open threads
- [ ] Delete the 34 migrated rows from the Inbox table, keeping the 2 Security rows (needs go-ahead)
- [ ] Alias table for merged books
- [ ] Hyperlinks from the admin page to each book page
- [ ] Fix "Find duplicate books" (missed Covey 7 Habits and Sagan Demon-Haunted World)
- [ ] Do a first real merge on a small duplicate pair

### Artifacts
- BACKLOG.md, MergeBookDialog.tsx, FindIsbnDialog.tsx, findIsbns.ts, AdminBacklog.tsx (Inbox)

---
---

## [2026-10-13] Glean — Kindle import: no date cutoff, smarter dedupe, clearer review screen

**Mode**: Claude Code  
**Mem0**: not connected

### What happened
Rebuilt the Kindle import into a tested pure lib (`src/lib/kindleImport.ts`): removed the date cutoff, collapsed keystroke note chains, added title-independent duplicate matching against own library and shared highlights (about 2-5 s for 3,000 x 2,000), and a group-aware review card. Later added a rename check, default-skip of identical own copies and truncated saves, a decided/undecided split, an Import-button reason line, and a literal book-title lookup. All pushed; last commit 1905f74.

### Key decisions
- Match pool = own rows + others' exactly `public` rows; any library-load error aborts the import so nothing is half-checked.
- Importing one version of a passage always skips the others; Undo resets the whole group.
- Rename pair needs 3+ matches covering 50%+ of the file book's flagged rows, because 1-2 matches are often shared quotes.
- Nothing from the clippings files goes into committed code; counts only on private data.

### Open threads
- [ ] Click through the review screen in a browser (pair, group of 3+, library match, rename line, Decided section, Undo).
- [ ] Carry a note from a removed exact duplicate over to the kept copy (one note lost today).
- [ ] Optional: "will be added to existing book" line and author-mismatch warning on renamed books.

### Artifacts
- src/lib/kindleImport.ts, kindleImport.test.ts (114 tests repo-wide), src/pages/Import.tsx, src/test/kindleImport.dryrun.test.ts

---
---

## [2026-10-02] Glean — Mobile tag entry fixed, admin taxonomy prompt extended, modal overflow fixed

**Mode**: Claude Code  
**Mem0**: not connected

### What happened
Fixed tag entry on Android soft keyboards (visible Add button + `enterKeyHint` + tolerant key check) across four tag inputs, extended the admin-only "Add to taxonomy?" prompt to the Add highlight modal and My Studio edit panel, and fixed the Add highlight modal scrolling sideways at 360px. Moved `AdminStudioHighlights` onto `useAllTags()`, added a build timestamp to the Navbar version label, and updated CHANGELOG/README (new README `## Backlog` section). Confirmed Glean's dictation already uses `continuous=false` + restart-on-`onend` + a 2.5s silence stop.

### Key decisions
- Taxonomy prompt gated on `useIsAdmin()` at the setter, not the render: `public.tags` INSERT is admin-only and the modal is reachable by any signed-in user.
- Modal overflow fixed at the elements (`min-w-0` grid item, `flex-wrap`, `break-words`), not `overflow-x-hidden` on `dialog.tsx` — that would hide the Add button and break other dialogs.
- Removed the "AdminSeed gate missing" CHANGELOG line — the gate already exists; it came from an unverified spec.

### Open threads
- [ ] Test the mobile tag Add button and the modal at 360px on a real Android device (nothing verified in a browser this session).
- [ ] `handleRename` in AdminTagManagement still doesn't rename the row in `public.tags`.
- [ ] Consolidate the four `addTag()` + taxonomy-prompt copies into one hook/component (in README Backlog).

### Artifacts
- `AddHighlightModal.tsx`, `UserStudio.tsx`, `HighlightEditPanel.tsx`, `AdminStudioHighlights.tsx`; CHANGELOG.md, README.md

---

## [2026-09-30] Glean — Tag taxonomy moved to DB, Admin Tag Management page shipped

**Mode**: Claude Code  
**Mem0**: not connected

### What happened
Migrated the tag taxonomy from a static `ALL_TAGS` array to a real `public.tags` DB table, consolidating four separate tag-fetching implementations into one shared `useAllTags()` hook (React Query, `["tags-table"]`). Built and shipped `/admin/tag-management` — tag inventory, rename, add/delete (now a real DB delete), overlap finder, and AI redundancy analysis via the `analyse-tags` edge function — then redesigned it into a tabbed layout and fixed several mobile issues (tab-bar overflow, new-tag highlight+scroll, a global mobile dialog-sizing fix in the base `Dialog` component). Separately: shipped Add-highlight-from-BookDetail, a delete-highlight button, duplicate-ISBN detection, and a single-click Change-book bug fix in the book-addition flow.

### Key decisions
- 3 rounds of security review on the `merge_tags`/`preview_tag_merge` SQL migration caught: Postgres grants `EXECUTE` to `PUBLIC` by default on new functions (unlike tables) — a narrower `GRANT` alone doesn't close this, needs explicit `REVOKE FROM PUBLIC` too. Now a permanent critical-rules entry.
- Dialog mobile-width gutter fixed once in the base `dialog.tsx` component (`w-full` → `w-[calc(100%-2rem)]`) rather than per-dialog — applies app-wide.

### Open threads
- [ ] `handleRename` in AdminTagManagement updates `highlights.tags` but doesn't rename the row in `public.tags` — orphaned old name lingers (delete was fixed, rename wasn't).
- [ ] README.md is ~3-4 sessions behind actual shipped code (missing edge functions, admin pages, stale RPC list) — audited this session, not yet fixed.
- [ ] No real backlog artifact exists — CHANGELOG's `### Deferred` section is the closest thing; agreed to upgrade it to one-line what/why-not/blocked-on entries.

### Artifacts
- `src/pages/AdminTagManagement.tsx` (new), `src/hooks/useAllTags.ts` (rewritten), `src/components/ui/dialog.tsx` (base fix)

---
