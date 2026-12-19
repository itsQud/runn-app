---
name: runn-ship-change
description: Use before committing or opening a pull request in the Runn repo, to run the required checks and update the changelog, translations and docs.
---

# Ship a change in Runn

1. **Branch.** Never commit to `main`. Use `feature/short-name` or `fix/short-name` from the latest `main` (agents may use the branch they were given).
2. **Translations.** Every new user-visible string uses `t()`/`tn()` with a Lithuanian entry in `src/i18n/lt.ts` or `server/lt.ts`. Run `npm run i18n:check`.
3. **Checks.** Run, and fix what fails:
   ```bash
   npm run build
   npm run test:server
   npm run lint
   npm run i18n:check
   ```
   A new `*.test.ts` file must be listed in the `test:server` script in `package.json`.
4. **Changelog.** If users will notice the change, add one line under `## [Unreleased]` in `CHANGELOG.md`, in Added, Changed, Fixed, Removed or Security. Write it for a runner or trainer, not about code.
5. **Docs.** If the change implements, alters or contradicts a spec in `docs/specs/`, update the spec or its status row in `docs/README.md` in the same PR. New env vars go in `.env.example` and `docs/product/SETUP.md`.
6. **Pull request.** Fill in `.github/pull_request_template.md` (What changes + checklist). Name the spec you followed and any open question you had to decide.
7. **Never** bump the version, edit `package.json` `version`, commit `.env.local` or files under `server/.data/`.
