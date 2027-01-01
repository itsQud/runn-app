# Versions, changelog and releases

Runn uses [Semantic Versioning](https://semver.org/): `MAJOR.MINOR.PATCH`, e.g. `0.3.1`.

| Bump | When | Example |
|---|---|---|
| **patch** | Only fixes, nothing new for users | `0.3.0 → 0.3.1` |
| **minor** | New features or visible changes | `0.3.1 → 0.4.0` |
| **major** | Big or breaking changes (data migrations that can't be undone, a redesign). `1.0.0` = public launch | `0.9.0 → 1.0.0` |

While the version starts with `0.`, anything can still change; that's expected before launch.

**Where the version lives:** only in `package.json` (and `package-lock.json`, kept in step by npm). Never edit it by hand: the release script does it. Each release has a git tag `vX.Y.Z` and a GitHub Release. Admin shows the version and commit the server runs at the bottom of every Admin page, and the server logs it on start (`Runn 0.3.1 (abc1234) listening…`). A host that deploys without the `.git` folder can set `RUNN_COMMIT` to show the commit.

## Working together

For any UI change, apply [Graphics first, text last](RITMAS-DESIGN.md#graphics-first-text-last-standing-requirement) and check the affected mobile and desktop views.

1. **Never commit straight to `main`.** Start a branch from the latest `main`:
   `git checkout main && git pull && git checkout -b feature/short-name` (or `fix/short-name`).
2. **Add a line to `CHANGELOG.md` under `## [Unreleased]`** in the section that fits (Added, Changed, Fixed, Removed, Security), written for a user, not about code. Small internal changes (refactors, tests) don't need one.
3. **Open a pull request.** CI (`.github/workflows/ci.yml`) runs the build, server tests and the translation check. The other person reviews; merge when CI is green.
4. If two branches both touch `CHANGELOG.md`, keep both lines when resolving the conflict.

## Cutting a release

Anyone can release from an up-to-date `main` with no local changes:

```bash
git checkout main && git pull
npm run release:minor -- --dry-run   # look first (patch | minor | major)
npm run release:minor                # bumps package.json, dates the changelog, commits "Release vX.Y.Z", tags it
git push --follow-tags
```

The tag starts `.github/workflows/release.yml`, which checks that the tag matches `package.json` and creates the GitHub Release with that version's changelog section as notes.

Pushing the release commit to `main` also deploys it (below). The version at the bottom of Admin confirms what is live.

Releases are not needed for every merge: release when a set of changes goes to users, or at least once a week while working actively.

## Deploying

**Merging to `main` deploys.** Nobody has to run anything, and no one's computer has to be on.

1. CI runs on `main`. When everything passes, its `deploy` job moves the `live` branch to that commit. Never push to `live` yourself.
2. The server checks `live` every minute (`runn-deploy.timer`). On a new commit it backs up the database, builds, restarts and checks that the site answers.
3. If the build or the check fails, the server goes back to the previous commit and doesn't retry the broken one. Going back changes the code only, not the database, so keep schema changes additive.
4. The `deploy` job waits for the site to run the commit (`https://runn.holymoly.tech/version.json`). If it fails, GitHub emails whoever merged.

The site can be unavailable for a moment while it builds and restarts, as with a deploy by hand.

On the server:

| What | Command |
|---|---|
| Turn automatic deploys on / off | `bash /opt/runn/deploy/oracle/auto-deploy.sh on` / `off` |
| What was deployed, when | `tail /var/lib/runn/deploy.log` |
| Why a deploy failed | `journalctl -u runn-deploy` |
| Deploy `main` by hand, or retry a failed commit | `DEPLOY_BY="name: what" bash /opt/runn/deploy/oracle/update.sh` |

Automatic deploys stop, and the `deploy` job fails, while the live service runs a staged copy or `/opt/runn` has local changes. Undo a bad change by reverting its pull request on GitHub: the revert deploys itself.
