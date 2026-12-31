# Changelog

Notable changes to Glean, newest first. One entry per work session; group by what changed, not by file.

## 2026-12-31 — Tag Overlap: Closeness and Distinct Pairs (glean-v45)

### Shipped
- Changed: the Overlap review ranks by how close two tags are in meaning. Closeness
  now compares each tag's fingerprint centroid without the highlights the two tags
  share (unknown when a side has fewer than 3 other highlights), so heavy overlap no
  longer makes a pair look close. Needs docs/sql/2026-12-31_tag_overlap_distinct.sql
- Added: pairs split into "Likely redundant" (closeness at or above the threshold, or
  unknown) and a collapsed "Probably distinct". The threshold starts at the median
  closeness and is one constant, `DISTINCT_THRESHOLD` in src/lib/tagOverlap.ts.
  "% overlap" and "Most shared" still sort each group
- Added: "Distinct — stop showing" on every pair, with Undo, and a collapsed
  "Hidden pairs" list to restore one. Hiding only removes the pair from the list; no
  highlight and no Keep/Remove decision changes
- Changed: the split threshold is fixed at closeness 0.90 (the median was the
  starting point); the page says "Split at closeness 0.90"
- Changed: service worker cache bumped to glean-v45

## 2026-12-31 — Fuzzy Partial Matches (glean-v44)

### Shipped
- Added: Admin Studio → Find Duplicates now finds a shorter highlight that sits
  inside a longer one of the same book even when the texts differ a little:
  stray list markers ("- "), `[...]` or … where pieces were joined, an inserted
  attribution, or a KOReader soft-hyphen split. Up to about 20% edits, shorter
  text at least 20 characters. They show as "Contained", keep-the-longer default
- Changed: contained matches inside one book now start at 20 characters (was 30);
  other-book matches stay exact-only at 30
- Added: Kindle import flags the same kind of partial for review, against your
  library and within the file. It never skips or auto-resolves it; auto-skip
  stays limited to identical copies and truncated saves
- Added: one shared cleanup for these comparisons (removes elisions and list
  markers, evens out dash spacing, joins hyphenated line breaks) in
  src/lib/kindleImport.ts. normaliseQuote itself is unchanged
- Changed: service worker cache bumped to glean-v44

## 2026-12-19 — Glean's Take Retry, Search Logged Once

### Shipped
- Added: when Glean's take comes back empty or fails, the search page shows
  "Couldn't generate Glean's take — try again" with a Try again button
  (only on tap; disabled while it runs) instead of hiding the card
- Fixed: a search is logged once. It was logged again every time the results
  page was rebuilt from cached results (for example Back from a book page);
  it is now logged where the search actually runs
- Fixed: BACKLOG.md had one character saved in the wrong encoding
- Changed: service worker cache bumped to glean-v43

---

## 2026-12-19 — Cleanup Pass

### Shipped
- Fixed: the Browse by Book list no longer shows books with no visible
  highlights (shown as "0 highlights" when logged out)
- Changed: tag overlap review calls use the generated database types
  instead of a cast (no behaviour change)
- Fixed: Admin Studio's editor effect no longer lists `open` (the browser's
  window.open) as a dependency
- Removed: unused drizzle files and the drizzle-kit and drizzle-orm
  dependencies; nothing imported them
- Changed: service worker cache bumped to glean-v42

---

## 2026-12-19 — Backlog Cleanup

### Shipped
- Changed: BACKLOG.md reorganised into Next up / Later / Ideas / Pending
  checks. Finished and stale items removed (the history is in this file);
  duplicates merged; added the worksheet-with-refined-results, Conversations
  Stage 3, /admin/seed retirement, cover-file cleanup and own-Supabase items

---

## 2026-11-30 — Booked Status and Location in Admin Studio

### Shipped
- Added: Booked and Location columns in the Admin Studio table (long
  locations are cut short, with the full text on hover) and a Booked /
  Concept covered badge on phone cards
- Added: "Booked status" and "Location" columns in the CSV export,
  filled for every exported highlight
- Added: saving in the editor updates them in the list without a
  reload; if they can't be read the list still shows, with a warning
- Fixed: the CSV export reads highlights in a fixed order (by id), so
  paging past 1,000 rows can't repeat or skip one
- Changed: service worker cache bumped to glean-v41

---

## 2026-11-29 — Search Within a Book

### Shipped
- Added: a search box beside the sort control on a book page; it
  filters the highlights already loaded by quote text, ignoring case
  and accents, and needs every word you type (any order)
- Added: the heading shows "N of M" while searching, "No highlights
  match" when nothing does, and an X clears the search
- Changed: service worker cache bumped to glean-v40

---

## 2026-11-29 — Location and Booked Status (admin only)

### Shipped
- Added: Location and Booked status (Not booked / Concept covered /
  Booked) on each highlight, visible to admins only, kept in a new
  highlight_admin_meta table (SQL in docs/sql, run by hand)
- Added: both fields in the highlight editor (full mode) and in Admin
  Studio's edit panel; nothing is written until the stored values
  have loaded
- Added: Admin Studio filter All / Booked / Concept covered / Not
  booked
- Changed: Find Duplicates carries the stronger booked status and the
  location onto the kept highlight before deleting the other
- Added: scripts/import-sheet-meta.ts, a one-time import of both
  fields from the old Google Sheet, matched on quote text
- Changed: service worker cache bumped to glean-v39

---

## 2026-11-16 — Refine Box and Count Fixes

### Shipped
- Fixed: the refine box could be rebuilt while it was showing (sign-in
  state flickering as the phone resumes, or the answer's loading flag),
  which closed the keyboard on the first tap; once shown it now stays
  put, and what was typed survives a rebuild
- Fixed: the "N found" line now always matches the list under it
  (it could say 7 while the list held more), and a repeated highlight
  is listed once
- Changed: "Added after refining" now shows its own count, and those
  highlights appear only there
- Changed: service worker cache bumped to glean-v38

---

## 2026-11-16 — Refine a Search Answer

### Shipped
- Added: under Glean's take on a search, signed-in readers get a box to
  add what's missing or specific to their situation; "Refine" gives a
  conversational follow-up answer that stacks below, with a muted
  "Searched again for: ..." line showing the rewritten question
- Added: a refinement searches the library again with the new context
  folded in, and any new highlights it finds appear in the supporting
  list under "Added after refining"
- Added: up to 3 refinements per search, then "Start a new search to
  go further"; each fires only on the Refine button, is disabled while
  working, and never retries by itself; a failed or cut-off answer
  does not use up a turn
- Added: the refine box also shows on searches the library covers
  poorly; if the new search still finds little, the answer says so
  plainly instead of stretching
- Changed: the synthesise-wisdom edge function has a new "refine" mode
  (needs a deploy); the first answer, search, Idea Forge and Opponent
  paths are untouched
- Changed: service worker cache bumped to glean-v37

---

## 2026-11-16 — Add My Take, Think! Draws from the Whole Library

### Shipped
- Added: an "Add my take" button on every highlight card, for admins
  and for the owner of their own highlights (it reads "Edit my take"
  once a note exists); it opens a compact editor with the quote
  read-only and the note focused, and saving it refreshes the
  highlight's search fingerprint like any other edit
- Added: the editor has a note-only mode (button "Save take") that
  changes nothing but the note; the full editor is unchanged
- Fixed: touches inside that editor on the Inspire Me popup no longer
  count toward the shuffle swipe
- Fixed: Think! picked only from curated highlights and always from
  the same earliest rows; it now picks at random from every public
  highlight in the library
- Changed: service worker cache bumped to glean-v36

---

## 2026-11-16 — Easier-to-Reach Mobile Menu

### Shipped
- Changed: on phones the menu items now sit at the bottom of the
  menu, within thumb reach; the menu still scrolls if there are more
  items than fit, and the close button stays at the top
- Added: swipe left anywhere on the open menu to close it
- Added: the phone's Back button closes the menu
- Changed: choosing a menu item no longer adds an extra step to
  Back

---

## 2026-11-16 — Swipe to Open the Menu, One Studio Name

### Shipped
- Added: on the home page, on a phone, swiping right opens the
  menu. It starts only away from the screen edges (so it never
  fights the phone's own back gesture), needs a clearly sideways
  swipe, and is ignored on buttons, links, scrolling areas, while
  a dialog or menu is open, and when text is selected
- Changed: the admin screen's heading now says "Admin Studio"
  (it said "Glean Studio"), matching the Admin Hub and quick menu
- Fixed: after a Kindle import, the links now open "My Studio",
  where the imported highlights are; they used to send everyone to
  the admin screen, which bounced people without admin access
- Changed: the "books still need author info" note after an import
  now points admins to Admin Books, where authors can be edited,
  and is hidden for people who cannot edit books

---

## 2026-11-16 — Whole-Card Book Links, Multi-Select Books Filter

### Shipped
- Fixed: on the Books page the title and the cover swallowed taps;
  now tapping anywhere on a book card opens the book (the Amazon and
  Goodreads icons still work)
- Changed: in Admin Books, clicking anywhere on a book opens its
  page in every view (phone cards, list rows, detail cards and
  thumbnail tiles); Edit and Delete still do their own thing. On
  thumbnail tiles, Edit is now a small pencil button in the corner
- Changed: Admin Studio's Books filter is now multi-select with a
  search box ("All books", the title, or "Books (3)")

---

## 2026-11-15 — Scan First, Tidier Line Breaks

### Shipped
- Changed: Add highlight now lists Scan text first (then Type it,
  then Dictate) and opens on Scan on phones and on Type on desktop,
  unless you already picked a tab in this session
- Changed: scanned text treats a single line break as a space and
  uses a blank line only for a clearly new paragraph; empty ruled
  lines in notebooks are ignored
- Changed: the scan reader can return longer pages (higher output
  limit) and waits up to 45 seconds for the AI instead of 30
- Added: if reading takes more than 6 seconds, the screen says
  "Still reading. Full pages can take 10 to 20 seconds."

---

## 2026-11-15 — Scan Text Rebuilt

### Shipped
- Changed: Add highlight → Scan now takes a full-resolution
  photo inside the app (or lets you pick an existing image),
  lets you crop it freely (with a 90-degree rotate), and an AI
  reads the text exactly as printed
- Added: highlighted or underlined text only by default; a
  "Read all text" switch reads everything instead
- Added: "Scan another page" adds the next page's text after what
  is already in the box
- Changed: the photo is only ever held in memory and is thrown
  away after reading; it is never saved to your device or to Glean
- Changed: the phone's Back button steps out of the camera or crop
  screen without closing Add highlight
- Removed: the old on-device text recognition (Tesseract) and its
  ~3 MB model download

---

## 2026-11-12 — Book Aliases, Overlap Review Editing

### Shipped
- Added: book aliases (old or alternative titles that point at
  a book). Renaming a book keeps its old title as an alias, and
  merging two books keeps the merged-away title (and its aliases)
  on the kept book
- Changed: the Kindle import now attaches a highlight to the right
  book when the file uses an old title: same title first, then an
  alias, then your choice, and only then a new book
- Added: a "New books" step in the import review. A title that
  matches nothing gets a suggested existing book ("Use existing"
  or "Create new", required before importing), or a "Match to an
  existing book…" search. Choices and confirmed renames are
  remembered as aliases (admin only)
- Added: Admin Books shows "Also known as" under the title, with
  × to remove an alias
- Added: Tag Management → Overlap review: an Edit button on each
  card opens the highlight editor, and the card refreshes after a
  save (or drops out if the highlight no longer has both tags)
- Added: sort the tag pairs by "% overlap" or "Most shared";
  the choice is remembered on that device

---

## 2026-11-12 — Inspire Me: One-Handed Shuffle

### Shipped
- Changed: the "Your daily spark" popup now has one wide
  Shuffle button in a bar at the bottom that never scrolls away,
  instead of a small button in the header; on phones the popup
  sits near the bottom of the screen
- Added: swipe left on the card (or press the right arrow key)
  to shuffle, with a quick slide-out and slide-in; vertical
  scrolling of a long quote never triggers it
- Changed: the phone's Back button closes the popup

---

## 2026-11-05 — Book Covers Kept in Our Own Storage

### Shipped
- Added: a copy of every book cover is now kept in our own
  storage, silently. The original cover link stays as the backup;
  a cover is re-copied when its original link changes
- Added: one shared cover component used everywhere a cover is
  shown (cards, book page, search, saved, Inspire Me, Admin
  Books, lookup dialogs). It shows our copy, then the original
  link, then a soft coloured card with the book's title; a broken
  image icon never appears
- Added: when you (as admin) look at a cover that has no current
  copy, it is copied in the background; opening Admin Books
  fills them all in
- Changed: the offline cache no longer stores error or opaque
  replies, so a broken reply can't replace a good cached copy
- Changed: Admin Hub is tidier. The fingerprint panel shows
  only when something needs refreshing, and the Inspire Me
  coverage moved to one line at the top of Admin Studio

---

## 2026-11-05 — Find Duplicates Catches Near-Identical, Contained and Cross-Book Highlights

### Shipped
- Changed: Admin Studio "Find Duplicates" no longer needs
  byte-identical quotes. It now finds, one pair at a time:
  - near-identical saves in the same book (same text apart from
    case, spacing, punctuation or a few characters)
  - contained saves in the same book (a shorter save sitting
    anywhere inside a longer one)
  - the same text saved under a different book (for information)
- Added: both versions side by side with the shared part
  highlighted; the longer (or, for near-identical, the older)
  one is kept by default and can be flipped
- Added: "Keep selected, delete other" first copies the deleted
  copy's tags and notes onto the kept one and moves your
  bookmark across; "Not a duplicate" hides a pair on that device;
  Skip moves on; deleting across books asks first and names both

---

## 2026-11-05 — Inspire Me No Longer Repeats

### Shipped
- Changed: "Inspire Me" and its Shuffle button now pick the
  public highlight that has been shown the fewest times (random
  among ties), like working through a shuffled deck, and never
  show the same book twice in a row; before, a random position
  in the library was chosen each time, so repeats came early
- Added: each show is counted (global, no user data stored)
- Added: Admin Hub "Inspire Me coverage" card (how many public
  highlights have been shown at least once, and min/max shows)
- Added: Admin Studio "Inspire" column, "Least/Most shown in
  Inspire" sorts and a "Never shown in Inspire" filter
- Changed: if the new pick fails, Inspire Me falls back to the
  old random method instead of showing an error

---

## 2026-11-03 — Admin Quick Menu, Safer Book Deletes

### Shipped
- Added: admin-only floating quick menu (radial shortcuts)
  - a round button you can drag anywhere; on release it snaps to
    the nearer side edge, and the position and side are remembered
    on that device
  - tap to fan out seven shortcuts (Admin Hub, Inbox, Admin
    Studio, Add highlight, Search, Books, Overlap review); the
    fan mirrors to open away from whichever edge it sits on
  - press and hold the button to arrange the shortcut order
    (up/down buttons, "Reset to default"); order is saved per
    device
  - the button is half transparent when idle and fully opaque
    when pressed, hovered, focused or open
  - the pressed icon and its label always paint on top of the
    neighbouring icons
- Added: "Add highlight" opens from the quick menu on any page
- Changed: the phone's Back button now closes the Add highlight
  window instead of leaving the page (the camera and dictation
  stop the same way as on Cancel)
- Changed: /admin/tag-management?tab=overlaps opens the Overlap
  review tab directly
- Changed: every book delete shows which book(s) will go first.
  Find Duplicates "Delete" now opens the same confirmation as
  the row delete, and the "Delete N books with no highlights"
  dialog lists the books (title and author, sorted by title)
- Fixed: before deleting, the highlight count is re-checked, so
  a book that gained highlights since the page loaded is skipped
  (deleting a book also deletes its highlights)

---

## 2026-10-23 — Tag Overlap Review, Highlight Fingerprints

### Shipped
- Added: Overlap review in Tag Management
  - tag pairs ranked by how many highlights share both tags
  - one highlight at a time: Keep both, Remove either tag, Skip
    or Undo last; no bulk actions
  - decisions are remembered and expire after 12 months
- Added: tag counts now come from a database function with no
  1,000-row limit, plus an "Unused & unlisted tags" card; the
  delete button is only offered for taxonomy tags with 0
  highlights
- Changed: a highlight's fingerprint (embedding) is now quote +
  tags + notes; highlights with no tags are never fingerprinted
- Added: a shared helper refreshes a fingerprint in the
  background whenever a tagged highlight's quote, tags or notes
  change (new highlights, edits, tag rename, tag normalise)
- Added: Admin Hub panel showing how many highlights need a
  fingerprint refresh, with a "Refresh now" button
- Changed: six AI functions moved to gemini-3.8-flash with
  resized token limits and timeouts (fixes cut-off search
  answers)
- Changed: "Add tag" only treats taxonomy tags as duplicates
- Removed: the analyse-tags function, the "Analyse with AI" tab
  and the old two-tag overlap picker

---

## 2026-10-21 — Admin Book Links, Smarter Duplicate Finder

### Shipped
- Added: book titles in Admin Books link to their book page, and
  the edit panel has a "View book page" link
- Changed: Find Duplicates now matches near-identical titles
  across subtitles, leading "The/A/An", number words and accents
  (non-Latin titles are kept), and compares author surnames; it
  was matching exact titles only
- Fixed: GitHub and Lovable were out of step on
  previewAuthStorage.ts; main now carries Lovable's version

---

## 2026-10-14 — Book Merge, Find ISBN, Inbox

### Shipped
- Added: merge a book into another from Admin Books (preview of
  what moves, then merge); highlights move first so none are lost
- Added: Find ISBN for a single book in the edit panel (Google
  Books and Open Library, several editions to pick from)
- Added: Inbox (/admin/backlog), a quick-capture to-do list for
  jotting things down while using the app; it is separate from
  BACKLOG.md and not synced with it
- Added: BACKLOG.md in the repo root as the master dev backlog
- Removed: Lovable's leftover test rows from production

---

## 2026-10-13 — Kindle Import Rebuilt

### Shipped
- Removed: the last-import-date filter. Duplicates are now caught
  by comparing text, not dates, so older highlights that were
  never imported are no longer dropped
- Fixed: keystroke-note chains from Kindle (one note typed out
  as dozens of saves) are collapsed into one note
- Changed: duplicate matching ignores book titles and checks your
  own library first, then other users' public highlights (never
  private ones), so renamed books are still caught
- Changed: a trigram pre-filter keeps the matching exact and fast
- Added: new review screen
  - one card per group of versions, with one import button per
    version (importing one skips the others)
  - identical copies of your own highlights and truncated saves
    are resolved automatically
  - a per-book "you renamed X to Y" prompt when 3 or more
    highlights match the same library book under a different title
  - "N left to decide" at the top, with decided cards in a
    collapsed "Decided" section (each keeps Undo)
  - "Books needing attention" lists only books that will actually
    be imported
  - a short reason shown beside a disabled Import button
- Fixed: the book lookup at import now matches titles literally
  (underscores and percent signs no longer act as wildcards),
  trims spaces, and picks the oldest match when titles repeat
- Note: test files live in the gitignored test data/ folder and
  are never committed

---

## 2026-10-02 — Mobile Tag Entry, Admin Taxonomy Prompt, Modal Overflow

### Shipped
- Fixed: tag entry on mobile — some Android keyboards don't
  send a usable Enter key, so tags weren't being added. Added
  an "Add" button next to the tag input (HighlightEditPanel,
  AdminStudioHighlights edit panel, UserStudio edit panel,
  Add highlight modal), plus enterKeyHint="done" and a more
  tolerant key check (Enter, comma, keyCode 13)
- Added: admins now get the "Add to taxonomy?" prompt in the
  Add highlight modal and the My Studio edit panel, not only
  the two admin edit panels. Non-admins never see it, because
  inserts into public.tags are admin-only
- Fixed: Add highlight modal overflowed sideways on mobile —
  visibility buttons now wrap, and long book titles wrap
  instead of truncating
- Changed: build label in the avatar dropdown now shows time
  as well as date

---

## 2026-10-02 — Tag System DB Migration, Admin UX, Bug Fixes

### Shipped
- public.tags table — 66 canonical tags, case-insensitive
  uniqueness, RLS (public SELECT, admin INSERT/DELETE/UPDATE),
  service_role grants
- merge_tags RPC — atomic tag merge with dedup, admin-only,
  transactional, deletes source tag after replacement
- preview_tag_merge RPC — shows impact counts before merge,
  authenticated only, public highlights only
- useAllTags hook — migrated to read from public.tags table,
  React Query cached, tags.ts no longer source of truth
- AdminStudioHighlights allTags — migrated from local
  highlights scan to useAllTags hook
- handleAddTag — real INSERT to public.tags table
- Tag inventory — shows all tags including 0-count ones
- Tag Management tab layout — Inventory / Find Overlaps /
  AI Analysis tabs, controlled tab state
- Tag Management delete — real DELETE from public.tags
- "Add to taxonomy?" prompt — in HighlightEditPanel and
  AdminStudioHighlights when admin adds off-taxonomy tag
- Mobile dialog fix — 1rem gutter on all dialogs (base
  component fix in dialog.tsx)
- Navbar version indicator — build timestamp injected at
  Vite build time via VITE_BUILD_TIME
- normaliseTags.ts — TODO comment pointing to DB migration

### Deferred
- Tag Management Phase 3 (merge UI) — RPCs deployed,
  UI not built yet
- Tag count badge linking to topic page

---

## 2026-09-05 — Search Logging, Find Covers, Tag Fixes, UX

### Shipped
- Search query logging — fire-and-forget INSERT on every
  search, captures query/result_count/coverage, anonymous
- Admin Search Logs page (/admin/search-logs) — stats row
  (total, good coverage %, top query), filterable table,
  CSV export, mobile cards
- Admin Hub — Search Logs card added (6th active tool)
- Admin Books — "Find Covers" replaces auto-fetch:
  multi-source OL candidates, ISBN-first with title+author
  fallback, scale-on-hover preview, Google Books removed
  (429 rate limits without API key)
- find-book-covers edge function — server-side cover search
  using GOOGLE_BOOKS_API_KEY secret, returns up to 8 deduped
  candidates (OL ISBN, Google Books ISBN, OL title+author,
  Google Books title+author), graceful OL-only fallback if
  key missing
- Admin Books Find Covers — now calls find-book-covers edge
  function instead of inline client-side fetches, Google
  Books results now working via server-side key
- OL author format fix — converts "Firstname Lastname" to
  "Lastname, Firstname" for better Open Library search results
- SW cache bumped to glean-v21
- HighlightCard — collapsible notes toggle, collapsed by
  default, ChevronDown/Up icons, covers Inspire Me +
  search results
- Homepage — example queries updated + restyled as muted
  search suggestions (borderless, → suffix), Browse by
  Topic capped to 5 chips single row
- UserStudio addTag() — canonical Title Case lookup +
  filteredSuggestions case-insensitive dedup (4th location)
- WhatsApp distribution — first user-facing post drafted
  and sent to readers group
- Add highlight from Book Detail page — button for all
  logged-in users, book pre-selected and locked, "Change"
  override, auto-refresh highlights list via
  queryClient.invalidateQueries
- Delete highlight button on Book Detail page — visible
  to admin and highlight owner only, optimistic removal
- Duplicate ISBN detection in BookLookup — conflict UI
  shows existing book with "Use this book" / "Use
  different ISBN" options, no silent constraint failure
- Single-click "Change book" fix — was requiring two
  clicks due to stale selectedBook prop on BookLookup

### Deferred
- ISBN-only books Find Covers OL fallback
- Tag Management page — spec complete, ready to build
- BookLookup conflict UI resets on window switch —
  sessionStorage fix needed, low priority

---

## 2026-05-20 — Major Feature Push (Worksheet, Think!, Admin)

### Shipped
- Download Worksheet — jsPDF 2-page PDF, coaching
  reflection questions, Supabase Storage upload,
  OAuth resume via sessionStorage
- generate-reflection-questions edge function
- worksheet_downloads table, worksheets storage bucket
- Reactions system — save/bookmark (all users), thumbs up
  (+0.5 boost), thumbs down admin-only (-0.5 penalty)
- feedback + saved_highlights tables, DB-backed
- HighlightCard mobile redesign — float cover, warm-stone
  notes box, bottom action row
- Inline highlight editing (HighlightEditPanel) — admin
  only, slide-out panel
- Think! open to all authenticated users — permission
  gate removed
- Think! history page (/think/history) — expandable cards,
  Forge/Opponent display, original highlight shown
- Think! daily usage limits — atomic increment via
  increment_think_usage RPC, service role
- AI book summaries — lazy generation, book_summaries
  table, 6-month cache, admin edit/regenerate
- Open Library enrichment — ISBN lookup, background cover
  fetch, FetchCoversDialog, "Have an ISBN?" link
- Admin Hub (/admin) — 6 cards linking all admin tools
- Admin Books (/admin/books) — inline editing, cover fetch,
  duplicate detection, mobile cards
- Admin Worksheets (/admin/worksheets) — signed URL downloads
- Admin Permissions — search filter, scalable layout
- Navbar consolidated — single Admin link replaces all
  individual admin links
- Mobile card layouts — Admin Studio, Books, Worksheets
- suggest-tags (v1) — pgvector semantic similarity
  (later replaced with LLM approach Aug 2026)
- Design Sprint 2 R01 — synthesis card as hero of search
- Design Sprint 2 R04/R06 — example queries differentiated,
  navbar trimmed
- Your Toolkit section — Think! and Import cards on homepage
- Collapsible notes in HighlightCard
- Book pages mobile fixes — title wrapping, responsive font
- Horizontal scroll fix on search results mobile
- SW cache at glean-v20

---

## 2026-08-22 — Tag system overhaul

**Problem:** DB tags were all lowercase, `src/lib/tags.ts` (`ALL_TAGS`) was Title Case, and several off-taxonomy/malformed tags had accumulated. This split tag-frequency counts, broke suggestion dedup, and made tag-based routing rely on a case-insensitive fallback path.

**Database**
- Migrated all highlight tags to Title Case (66 distinct tags, verified 0 duplicates post-migration)
- Merged malformed/duplicate tags: `needs&wants`→`Desires`, `procrastinating`→`Procrastination`, `faith n spirituality`→`Religion & Spirituality`
- Cleaned orphaned rows in `topic_summaries` cache left over from the old casing

**Taxonomy & search (`src/lib/tags.ts`, `src/lib/data.ts`, `src/lib/normaliseTags.ts`)**
- `ALL_TAGS` rewritten to match the live DB exactly (66 tags, alphabetized)
- `normaliseTags.ts` now derives its canonical map from `ALL_TAGS` instead of a hand-maintained duplicate list, plus a small `LEGACY_ALIASES` table for pre-migration spellings — can't drift out of sync again
- Removed 24 dead tag references from `synonymMap` and `getTopicDescription` (tags that never existed or were merged away)

**Tag input consistency — fixed in 4 separate places**
The app has four independent tag-editing implementations (`AddHighlightModal.tsx`, `HighlightEditPanel.tsx`, the local `EditPanel` in `AdminStudioHighlights.tsx`, and the local `EditPanel` in `UserStudio.tsx`). All four had the same bug: free-typed tags were force-lowercased, and suggestion-dedup checks were case-sensitive. Fixed in each:
- `addTag()` now looks up canonical casing from the taxonomy, falling back to `toTitleCase()` for genuinely new tags
- Suggestion-list filtering is now case-insensitive

**New: LLM-based tag suggestion**
- Replaced the old two-step flow (`suggest_tags_for_quote` SQL full-text RPC → `search-semantic` fallback) with a single new edge function, `supabase/functions/suggest-tags`
- Sends the quote + full taxonomy to `google/gemini-2.5-flash` via the Lovable AI gateway, asks for 2-4 tags, validates the response against the taxonomy server-side (case-insensitive, mapped back to canonical casing) — never trusts or hardcodes tags
- Wired into all four tag-editing UIs above, including adding the feature to `UserStudio.tsx`'s edit panel, which didn't have it before
- Old RPC (`suggest_tags_for_quote`) is no longer called from any UI; the SQL function itself still exists in the DB, unused — not dropped this session

**Housekeeping**
- Added `dotenv` as a dev dependency (`scripts/generate-sitemap.mjs` needed it and wasn't installed)
- Regenerated `public/sitemap.xml` — all 66 topic URLs now Title Case

**Explicitly deferred:** embeddings were not regenerated. The `Topics: <tags>` text baked into each highlight's stored embedding still reflects pre-migration tag casing for every row generated before this session, on top of ~250 already-stale rows from an earlier audit. Next session should decide: force-regenerate all embeddings now, or let the normal refresh cycle catch up.
