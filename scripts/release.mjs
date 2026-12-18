// Cuts a release: bumps package.json, moves CHANGELOG "Unreleased" under the new version,
// commits "Release vX.Y.Z" and tags it. Push with: git push --follow-tags
//   npm run release:patch   0.1.0 → 0.1.1  fixes only
//   npm run release:minor   0.1.0 → 0.2.0  new features
//   npm run release:major   0.1.0 → 1.0.0  big or breaking changes
// Add --dry-run to see what would happen. Steps: docs/RELEASING.md

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const ROOT = new URL('..', import.meta.url).pathname;
const [bump] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const dryRun = process.argv.includes('--dry-run');
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const fail = (msg) => {
  console.error(`release: ${msg}`);
  process.exit(1);
};

if (!['patch', 'minor', 'major'].includes(bump)) fail('say which part to bump: patch, minor or major');
if (!dryRun) {
  // The main branch is whatever GitHub's default branch is (origin/HEAD), normally "main".
  let main = 'main';
  try {
    main = git('symbolic-ref', '--short', 'refs/remotes/origin/HEAD').replace(/^origin\//, '');
  } catch {
    // No origin/HEAD in this clone: ask GitHub.
    try {
      main = git('ls-remote', '--symref', 'origin', 'HEAD').match(/ref: refs\/heads\/(\S+)/)?.[1] ?? main;
    } catch {
      /* offline: assume main */
    }
  }
  if (git('rev-parse', '--abbrev-ref', 'HEAD') !== main) fail(`releases are cut from ${main} (git checkout ${main} && git pull)`);
  if (git('status', '--porcelain')) fail('commit or stash your changes first');
}

const pkgPath = `${ROOT}package.json`;
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
const [maj, min, pat] = pkg.version.split('.').map(Number);
const next = bump === 'major' ? `${maj + 1}.0.0` : bump === 'minor' ? `${maj}.${min + 1}.0` : `${maj}.${min}.${pat + 1}`;
const tag = `v${next}`;
if (git('tag', '--list', tag)) fail(`tag ${tag} already exists`);

const clPath = `${ROOT}CHANGELOG.md`;
const cl = readFileSync(clPath, 'utf8');
const m = cl.match(/## \[Unreleased\]\n([\s\S]*?)(?=\n## \[|\n\[Unreleased\]:)/);
if (!m || !/^- /m.test(m[1])) fail('CHANGELOG.md has nothing under [Unreleased]: add what changed first');

const today = new Date().toISOString().slice(0, 10);
const repo = 'https://github.com/itsQud/runn-app';
const updated = cl
  .replace('## [Unreleased]\n', `## [Unreleased]\n\n## [${next}] - ${today}\n`)
  .replace(/^\[Unreleased\]: .*$/m, `[Unreleased]: ${repo}/compare/${tag}...HEAD\n[${next}]: ${repo}/compare/v${pkg.version}...${tag}`)
  .replace(/\n{3,}/g, '\n\n');

console.log(`${pkg.version} → ${next}`);
if (dryRun) {
  console.log(updated.split('\n').slice(0, 30).join('\n'));
  process.exit(0);
}

writeFileSync(clPath, updated);
// npm keeps package.json and package-lock.json in step; we commit and tag ourselves.
execFileSync('npm', ['version', next, '--no-git-tag-version'], { cwd: ROOT, stdio: 'inherit' });
git('add', 'package.json', 'package-lock.json', 'CHANGELOG.md');
git('commit', '-m', `Release ${tag}`);
git('tag', '-a', tag, '-m', `Release ${tag}`);
console.log(`\nCommitted and tagged ${tag}. Publish it with:\n  git push --follow-tags\nGitHub then creates the release from CHANGELOG.md.`);
