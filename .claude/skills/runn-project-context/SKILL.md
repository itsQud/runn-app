---
name: runn-project-context
description: Load before any coding, review or planning task in the Runn repo. Points to the specs, product docs and house rules an agent must read before changing code.
---

# Runn project context

Do these steps before you write or review code in this repo.

1. Read `AGENTS.md` at the repo root if it is not already in your context. It has the code map and the rules (translations, database, data safety, AI calls, tests).
2. Open `docs/README.md`. Find every row whose spec or code touches your task.
3. Read each matching spec in `docs/specs/` in full, including its rules table, phasing and open questions. Do not build a later phase than the task asks for, and do not answer an open question silently: name it in your reply or PR.
4. Check the spec's **Status** column. If it says "Not started", confirm in the code (`server/db.ts`, the listed files) before assuming anything exists.
5. Skim `docs/product/OVERVIEW.md` when the task crosses more than one area (for example web page + API + job).

## Which other skill to load

| Task touches | Load |
|---|---|
| Training plans, the catalog, plan switching, Runn trainer plan writing, levels, missed sessions | `runn-training-plans` |
| Garmin, Strava, Suunto, WHOOP, Oura, calendar feed, Google/Apple sign-in | `runn-integrations` |
| Branches, PRs, shared files (another person's agents work here too) | `runn-shared-work` |
| Deploying, staging or changing the VPS | `runn-deploy` |
| Getting a change ready for a pull request | `runn-ship-change` |

## Words the product uses

- **Runner**, **trainer** (a human coach; the code sometimes says `coach`), **admin**.
- **Runn trainer**: the paid AI coach. Not "AI coach" in user-facing text.
- **Plan**: in the catalog, a training *style*. The dated weeks in the calendar are the runner's **workouts** or **block**.
- **Level**: beginner, recreational, intermediate, advanced. Scales volume, never style.
- User-facing copy is short, plain and translated to Lithuanian (the default language).
