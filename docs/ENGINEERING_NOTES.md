# Engineering Notes — Glean

Project-specific rules and gotchas. Each entry: what happened, the date, and the rule. When a gotcha recurs in a second project, propose promoting it to the `vardan-engineering-standards` skill.

## Workflow (as of 2026-12-19)
1. `git pull`
2. Build in Claude Code; `npm run build` and `npm test` before committing.
3. Push, let Lovable sync, check the preview loads, then Publish in Lovable.
4. Test on https://glean-wisdom-from-books.lovable.app, on a phone too (it is used as a PWA).

## Versioning (from 2026-12-19)
**Rule:** the app version is the service worker cache name in `public/sw.js` (`CACHE_NAME = 'glean-vN'`, currently `glean-v43`). Each approved change that ships bumps N by one, in the same commit as the change. The CHANGELOG entry records the new `glean-vN`, and the commit message ends with `(vN)`, e.g. `fix: log each search once (v44)`. Docs-only commits and commits that don't ship to users don't bump. Bumping also makes installed PWAs drop the old cache. The profile dropdown (Navbar.tsx, below Sign out) shows a version, but it is hardcoded `v21` and out of step with `CACHE_NAME`; fixing that is in BACKLOG.md.

## Gotchas

### Search logged on every remount (discovered 2026-12-19)
**What happened:** the search page logged a search each time the results were rebuilt from cached results (e.g. Back from a book page), producing duplicate `search_logs` rows (a16b6c2).
**Rule:** log where the search actually runs (the query function), never in a component effect.

### Commit with only deletions (discovered 2026-12-19)
**What happened:** commit 77f744d went out as deletions only; a BACKLOG.md character was also saved in the wrong encoding.
**Rule:** run `git show --stat HEAD` before pushing; save Markdown as UTF-8.

### Drizzle migration SQL was the only copy of two functions (discovered 2026-12-19)
**What happened:** removing drizzle would have deleted the only repo copy of `backlog_items` and `merge_books`.
**Rule:** keep hand-run SQL as records in `docs/sql/` before deleting its source.

## Manual SQL steps
### 2026-12-19: search_logs duplicates check
File: none yet (read-only query). Status: not yet run. Until run: duplicate rows from the old remount logging remain, and the cleanup decision is open.
