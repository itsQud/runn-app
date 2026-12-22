---
name: runn-shared-work
description: Load before creating a branch, merging main, opening or updating a pull request, or touching files another open PR changes in Runn. Two people (Paulius and Ignas) and their agents work in the repo at once; this keeps them from undoing each other. Server deploys use runn-deploy.
---

# Working on Runn alongside another person's agents

Two people change Runn at the same time, each with their own AI agents: **Paulius** (`itsQud`, owner; his agents use `claude/...` branches) and **Ignas** (`ignasandriukevicius-pixel`; `feature/...` and `fix/...` branches). Both deploy to the same VPS. Anything you do on shared ground (`main`, hot files, the server) can silently undo the other person's work. Follow these steps every time.

## 1. Before you start a change

1. `git fetch origin` and branch from the latest `origin/main`. Never work on `main`, never on someone else's branch.
2. List open pull requests and the files they touch:
   ```bash
   gh api "repos/itsQud/runn-app/pulls?state=open&per_page=50" --jq '.[]|[.number,.user.login,.head.ref,.title]|@tsv'
   gh api "repos/itsQud/runn-app/pulls/<n>/files?per_page=100" --jq '.[].filename'
   ```
   If another person's open PR changes the same feature or the same functions you need, stop and tell your user which PR overlaps and how. Do not build a competing version of the same thing.
3. Open your PR early as a **draft** once you have a first commit. The draft is how the other side sees that you are working there.

## 2. While you work

- **Stay in your lane.** Change only what your task needs. No drive-by reformatting, renames or "cleanups" of files another open PR touches.
- **Shared hot files** get edits from both sides almost every day. Keep your edits small and additive, and when merging keep both sides:
  | File | How to edit |
  |---|---|
  | `server/db.ts` | Add new tables and `ALTER TABLE` steps at the end of the migration list; never reorder or edit existing ones |
  | `src/i18n/lt.ts`, `server/lt.ts` | Add new keys in your own block; never rewrite others' translations in the same PR |
  | `CHANGELOG.md` | One line under `## [Unreleased]`; on conflict keep both lines |
  | `package.json` `test:server` | Append your test file at the end of the list |
  | `docs/README.md` | Update only the status row of the spec you changed |
- **Keep up with main.** Before you push for review, `git fetch origin && git merge origin/main`, then rerun the checks. Merge, do not rebase or force-push a branch that is already on GitHub.
- **Specs decide disagreements.** If your task conflicts with a spec in `docs/specs/` or with what the other person's merged code does, point it out to your user instead of overwriting it.

## 3. Merging

- Only merge through a pull request with green CI. Merging is the human's call: an agent never merges or approves unless its own user explicitly asks for that PR.
- After a merge, nothing is live until someone deploys. Say so in your summary.

## 4. Deploying and staging

Server work has its own skill: **`runn-deploy`** (`.claude/skills/runn-deploy/SKILL.md`). Load it before you deploy, stage, restart or edit anything on the VPS. The short version: live is `/opt/runn` on `main` only, deploy only with `deploy/oracle/update.sh` (it locks, backs up and logs to `/var/lib/runn/deploy.log`), never repoint `runn.service` with a drop-in, test unmerged work as a separate `runn-stage-<name>` unit on its own port and database, and production changes need your user's go-ahead.

How that ties to git:

- Only merged `main` goes live. If you want the other person to see your unmerged branch, stage it; don't merge early to get it live.
- Name a stage after your branch (`runn-stage-<branch-slug>`) so the deploy log shows whose work it is.
- After a deploy, tell your user which commit is live, so the other person's agent can see it in the deploy log and in your PR.

## 5. When something already went wrong

If a merge, a deploy or a stage seems to have undone the other person's work: do not "fix" it by reverting, force-pushing or rewriting their files. Collect what you see (the PR or commit, `git log --oneline -5 origin/main`, and for the server the last lines of `/var/lib/runn/deploy.log` and `systemctl cat runn`) and hand it to your user so the two people can decide.
