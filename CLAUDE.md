# Glean: notes for Claude Code

Follow the `vardan-engineering-standards` skill. This file holds only what is specific to this project. `docs/ENGINEERING_NOTES.md` holds gotchas and the versioning rule. README.md has the full tables of edge functions, admin pages and DB tables; BACKLOG.md is the master backlog; read the latest SESSION_LOG.md entry at session start.

## The project in one paragraph
Glean is a personal wisdom search app over Vardan's book highlights (100+ books). Readers describe a challenge and get matching highlights, an AI synthesis ("Glean's take"), a reflection worksheet PDF, and Think! (Forge / Opponent modes). Highlights come from Kindle import or manual entry. Stack: React + TypeScript + Tailwind + shadcn/ui (Vite), Supabase (Postgres + pgvector), Google OAuth, Gemini embeddings (768d). Published at https://glean-wisdom-from-books.lovable.app.

## Who owns what
- `supabase/` (migrations, functions, config): Lovable-owned org, so deploys and migrations go through Lovable. Supabase ref `bynjngujlvgcchirmnea`. SQL run by hand outside Lovable is recorded in `docs/sql/` (records, not migrations).
- `src/`: Claude Code builds; Lovable publishes only.
- Generated files (never hand-edit): `src/integrations/supabase/types.ts`.
- Legacy: `src/lib/tags.ts` is bootstrap only; the canonical taxonomy is the `public.tags` table.

## Project-specific conventions
- Never `select("*")` on `highlights`: the 768d `embedding` column kills performance.
- Tags are stored Title Case; display transforms only at render.
- Book rows are inserted at highlight save time only, never during ISBN lookup (prevents orphaned books).
- Versioning: the app version is `CACHE_NAME` in `public/sw.js` (currently `glean-v43`). Bump it by one for each approved change that ships, in the same commit; commit message ends `(vN)`. Details in `docs/ENGINEERING_NOTES.md`.
- `search_logs` is anonymous, fire-and-forget; each search is logged once, inside the query function.
- Google Books key lives in the `GOOGLE_BOOKS_API_KEY` Supabase secret, used server-side only (`find-book-covers`).
- The in-app Inbox (`/admin/backlog`) is a personal inbox, not synced with BACKLOG.md.
- Kindle clippings and test data stay out of git: `test data/` is ignored.

## Protected files (propose and get approval first)
`.gitignore`, `.env.example`, `vite.config.ts`, `supabase/config.toml`, and any file Lovable regenerates.

## Commits
Commit directly: yes — Claude Code commits and pushes approved work to `main`. Migrations, live SQL, protected files and history rewrites always need approval.

## Commands
- Dev: `npm run dev` (http://localhost:8080)
- Build / test / lint: `npm run build | test | lint`
- Sitemap after adding books, tags or topics: `npm run sitemap`
- Migrations and function deploys: show Vardan first, then run through Lovable.

## Publish and test
Push → Lovable sync → preview loads → Publish in Lovable → check on https://glean-wisdom-from-books.lovable.app (and a phone, since it's used as a PWA).
