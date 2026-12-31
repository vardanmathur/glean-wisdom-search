# Backlog — Glean

The master backlog. Lists only what is genuinely outstanding; shipped items move to CHANGELOG.md. The in-app Inbox (/admin/backlog) is an inbox, not a second backlog: it is my own to-do list and is not synced with BACKLOG.md.

Last updated: 2026-12-31
Status: `[ ]` todo · `[~]` in progress / partial · `[x]` done (prune at session close) · `[-]` deferred / won't do
Priority: P1 high · P2 · P3 low

## Next up
Small, ready to pick up.
- [ ] P1 — Settings "From Kindle" counts source = kindle, but import writes source = user, so imports are never counted
- [ ] P2 — "Access requested ✓" stays after a revoke
- [ ] P2 — **Profile dropdown version is stale** (shows "v21 · 30 Nov 26, 14:28:56", live cache is glean-v43)
  - Finding: `src/components/Navbar.tsx:310` hardcodes `v21`; only the date/time comes from `VITE_BUILD_TIME` (set in `vite.config.ts`). `public/sw.js` `CACHE_NAME` is the version we now bump, so the two have drifted.
  - Risk: low. The label misleads when checking which build is live.
  - Direction: one source for the version. Make the dropdown show the same number as `CACHE_NAME` (e.g. inject it at build time from `sw.js`, or one constant both read). The `vite.config.ts` route is a protected file, needs approval first.
  - Next step: Vardan picks the approach; then build and compare the dropdown with `sw.js` on the live site.

## Bugs
Small items stay one line. Bugs and non-trivial items use finding / risk / direction / next step.
- [ ] P2 — **search-books has no timeout**
  - Finding: the search-books function has no timeout
  - Risk: not stated in the backlog
  - Direction: add a timeout
  - Next step: clarify with Vardan
- [ ] P2 — **Kindle import quirks**
  - Finding: the malformed counter counts empty bookmarks; "--" is wrongly garbled; ", The - Author" gets swapped
  - Risk: not stated in the backlog
  - Direction: not stated in the backlog
  - Next step: clarify with Vardan
- [ ] P2 — **A highlight whose last tag is removed keeps its old fingerprint**
  - Finding: removing a highlight's last tag leaves the old fingerprint in place (highlights with no tags are otherwise never fingerprinted)
  - Risk: a stale fingerprint stays in the data
  - Direction: clear the fingerprint when the last tag is removed
  - Next step: clarify with Vardan
- [ ] P2 — **/admin/seed writes to columns that no longer exist**
  - Finding: AdminSeed.tsx calls seed-highlights, which writes to columns that no longer exist
  - Risk: not stated in the backlog
  - Direction: retire /admin/seed
  - Next step: clarify with Vardan
- [ ] P3 — **BookLookup conflict UI resets on window switch**
  - Finding: the duplicate-ISBN conflict UI resets when the window is switched (logged 2026-09-05, marked low priority)
  - Risk: the conflict choice is lost
  - Direction: sessionStorage fix (from the 2026-09-05 changelog)
  - Next step: clarify with Vardan
- [ ] P3 — **BookLookup locked view truncates long titles**
  - Finding: the locked view truncates long titles
  - Risk: not stated in the backlog
  - Direction: not stated in the backlog
  - Next step: clarify with Vardan

## Later
### Books
- [ ] P3 — Fuzzy title + author conflict detection
- [ ] P2 — Merging books copies across quotes that already exist in the target book, leaving duplicates. Add an option to skip or remove them (the merge preview already warns about them)
- [ ] P3 — Delete a book's cached cover files from the covers bucket when the book is deleted or merged away
### Kindle import
- [ ] P3 — Carry a note from a skipped duplicate to the kept copy
- [ ] P3 — Keep "Not a duplicate" decisions in the database instead of this browser's localStorage, so they follow you across devices and Kindle import can respect them
- [ ] P3 — Find Duplicates shows no highlighted overlap for fuzzy "Contained" pairs (the marker only works on verbatim text). Could mark the best-fitting stretch
- [ ] P3 — Try the cleaned master clippings file after a few more small imports
- [ ] P3 — Review screen: "will be added to existing book" line and author-mismatch warning
### Tags
- [ ] P3 — Once the SQL has run and Lovable has regenerated types.ts: switch fetchDismissedPairs / dismissPair / restorePair in src/lib/tagOverlap.ts from the loose rpc call to typed supabase.rpc
- [ ] P2 — Shared addTag() hook to replace the four copies
- [ ] P3 — Tag closeness experiment: mean-centre highlight fingerprints before computing tag centroids in tag_overlap_pairs (subtract the average fingerprint of all highlights), so the shared 'wisdom' flavour stops bunching closeness scores at 0.87–0.94. SQL-only change; compare with the preview query before switching, then re-pick the threshold. Try if review often misplaces pairs.
- [ ] P2 — Make src/lib/normaliseTags.ts read from the public.tags table instead of tags.ts
- [ ] P3 — Drop the unused database functions merge_tags, preview_tag_merge and suggest_tags_for_quote (no code calls them)
- [ ] P2 — Work through the Overlap review pairs (Tag Management) one highlight at a time
- [ ] P3 — Find quotes where a tag may be relevant (e.g. after creating a new tag like Feedback, suggest untagged highlights it fits, using embeddings) — review one by one, never auto-apply
### Search and conversations
- [ ] P2 — Download worksheet on search results should include refined results (the refine turns and the "Added after refining" highlights)
- [-] P3 — Conversations Stage 3 (Spar with this + save conversation as note). On hold. See docs/design/2026-11-16-conversations-design.md
### Housekeeping
- [ ] P3 — Regenerate bun.lock and bun.lockb: they still list tesseract.js and lack react-image-crop (bun is not installed on the dev machine; Lovable's build may do it)
- [ ] P2 — **Move Glean's backend off Lovable's Supabase to my own Supabase project**
  - Finding: Glean's backend runs on Lovable's Supabase; it needs to move to my own project: database (schema, data, RLS, functions), storage (covers bucket), edge functions and secrets
  - Risk: Glean can't run without Lovable until this is done
  - Direction: migrate all of the above so Glean runs entirely without Lovable. Important
  - Next step: plan before starting
### Ideas
- [ ] P3 — Remember the "Read all text" setting between scans
- [ ] P3 — Widen the swipe-to-open-menu area
- [ ] P3 — Admin config screen for tunable numbers (staleness periods, overlap decision expiry, min shared highlights, AI token limits, timeouts) so they change without code edits
- [ ] P3 — Share to Glean from other apps (idea only)
- [ ] P3 — New-user highlight notification
- [ ] P3 — synonymMap gaps; getTopicDescription for ~20 tags
- [ ] P3 — Plausible analytics
- [ ] P3 — If search feels slow, move only rerank-highlights to gemini-3.1-flash-lite (faster, cheaper; output is just a list of scores)
- [ ] P3 — Fingerprint "Refresh now" runs in the browser and pauses if the tab is hidden; move it server-side if it becomes a nuisance
- [ ] P3 — Fingerprint refresh only runs for admins; revisit if Glean gets other users
### Offline support
- [ ] P3 — Read-only offline (cached shell + last data, version-derived cache name replacing the manual CACHE_NAME bump), then queued offline changes for tagging a quote, adding/editing a note, adding a quote (normal duplicate checks at sync) — build selectively, stop and estimate if any action gets heavy.

## Questions to decide (Vardan)
- [ ] Bulk Find ISBNs / server-side ISBN search: build it? Build it if Google lookups fail often, if many books need filling at once, or if the Google key should stay on the server
- [ ] Optional: re-embed everything from the quote alone, so tag comparisons aren't circular?

## Manual steps owed
Shipped, needs a look on the live site.
- [ ] Tag overlap, in this order: run docs/sql/2026-12-31_tag_overlap_distinct.sql in the Lovable SQL editor; run docs/sql/2026-12-31_tag_overlap_distinct_preview.sql and check the top 20 and the median closeness; then publish glean-v45. Afterwards check Distinct / Undo / Hidden pairs on the live site
- [ ] After glean-v44: open Admin Studio → Find Duplicates and check the new "Contained" pairs; on the next Kindle import check that fuzzy partials arrive flagged for review, not skipped
- [ ] Check on the next Kindle import: My Studio links and alias suggestions
- [ ] Check Admin Studio "Least shown / Most shown in Inspire" sorts on live data (ordering by the embedded stats column is untested); fall back to a small view if not
- [ ] Check desktop Admin Books clicks (whole-card targets)
