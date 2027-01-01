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

Every merge to `main` deploys itself once its checks pass (see [DEPLOY-oracle.md](DEPLOY-oracle.md), section 11); by hand: `deploy/oracle/update.sh`. The version at the bottom of Admin confirms what is live.

Releases are not needed for every merge: release when a set of changes goes to users, or at least once a week while working actively.
