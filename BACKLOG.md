# Glean backlog

This is the master dev backlog. The in-app Inbox (/admin/backlog) is my own to-do list and is not synced with BACKLOG.md.

Last updated: 2026-12-19

## Next up
Small fixes, ready to pick up.
- [ ] Search: when Glean's take is empty or fails, show "Couldn't generate Glean's take — try again" with a retry. Today the card is hidden. The edge function returns error "credits" or "rate_limit"
- [ ] Books with 0 visible highlights still show in the book list when logged out
- [ ] "Access requested ✓" stays after a revoke
- [ ] Settings "From Kindle" counts source = kindle, but import writes source = user, so imports are never counted
- [ ] Switch src/lib/tagOverlap.ts to the generated types in types.ts (it casts supabase to call rpc)
- [ ] Remove `open` from the useEffect dependencies in Admin Studio's EditPanel (it is window.open, not a prop)
- [ ] Keep or remove the drizzle files Lovable added (drizzle.config.ts, drizzle/, drizzle-kit, drizzle-orm). Nothing in src/ imports them

## Later
### Books
- [ ] search-books has no timeout
- [ ] Fuzzy title + author conflict detection
- [ ] BookLookup conflict UI resets on window switch
- [ ] BookLookup locked view truncates long titles
- [ ] Merging books copies across quotes that already exist in the target book, leaving duplicates. Add an option to skip or remove them (the merge preview already warns about them)
- [ ] Delete a book's cached cover files from the covers bucket when the book is deleted or merged away
- [ ] Bulk Find ISBNs / server-side ISBN search. Build it if Google lookups fail often, if many books need filling at once, or if the Google key should stay on the server
### Kindle import
- [ ] Carry a note from a skipped duplicate to the kept copy
- [ ] Try the cleaned master clippings file after a few more small imports
- [ ] Review screen: "will be added to existing book" line and author-mismatch warning
- [ ] Import quirks: malformed counter counts empty bookmarks; "--" wrongly garbled; ", The - Author" swap
### Tags
- [ ] Shared addTag() hook to replace the four copies
- [ ] Make src/lib/normaliseTags.ts read from the public.tags table instead of tags.ts
- [ ] A highlight whose last tag is removed keeps its old fingerprint; clear it
- [ ] Drop the unused database functions merge_tags, preview_tag_merge and suggest_tags_for_quote (no code calls them)
- [ ] Work through the Overlap review pairs (Tag Management) one highlight at a time
- [ ] Optional: re-embed everything from the quote alone, so tag comparisons aren't circular
- [ ] Find quotes where a tag may be relevant (e.g. after creating a new tag like Feedback, suggest untagged highlights it fits, using embeddings) � review one by one, never auto-apply
### Search and conversations
- [ ] Download worksheet on search results should include refined results (the refine turns and the "Added after refining" highlights)
- [ ] Conversations Stage 3 (Spar with this + save conversation as note). On hold. See docs/design/2026-11-16-conversations-design.md
- [ ] Search logs record some searches twice � find out why
### Housekeeping
- [ ] Retire /admin/seed (AdminSeed.tsx → seed-highlights). It writes to columns that no longer exist
- [ ] Regenerate bun.lock and bun.lockb: they still list tesseract.js and lack react-image-crop (bun is not installed on the dev machine; Lovable's build may do it)
- [ ] Move Glean's backend off Lovable's Supabase to my own Supabase project — database (schema, data, RLS, functions), storage (covers bucket), edge functions and secrets — so Glean can run entirely without Lovable. Important; plan before starting.

## Ideas
- [ ] Remember the "Read all text" setting between scans
- [ ] Widen the swipe-to-open-menu area
- [ ] Admin config screen for tunable numbers (staleness periods, overlap decision expiry, min shared highlights, AI token limits, timeouts) so they change without code edits
- [ ] Share to Glean from other apps (idea only)
- [ ] New-user highlight notification
- [ ] synonymMap gaps; getTopicDescription for ~20 tags
- [ ] Plausible analytics
- [ ] If search feels slow, move only rerank-highlights to gemini-3.1-flash-lite (faster, cheaper; output is just a list of scores)
- [ ] Fingerprint "Refresh now" runs in the browser and pauses if the tab is hidden; move it server-side if it becomes a nuisance
- [ ] Fingerprint refresh only runs for admins; revisit if Glean gets other users

## Pending checks
Things that shipped and need a look on the live site.
- [ ] Next Kindle import: My Studio links and alias suggestions
- [ ] Admin Studio "Least shown / Most shown in Inspire" sorts on live data (ordering by the embedded stats column is untested); fall back to a small view if not
- [ ] Desktop Admin Books clicks (whole-card targets)
