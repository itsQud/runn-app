import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');

// The icon font holds only some of the Material icons. A name it lacks shows up as text ("EMOJI_EVENTS").
// icon-font-names.txt lists what public/fonts/icons.css has; update both together.
test('every icon name in the app has a glyph or its own drawing', () => {
  const known = new Set(read('scripts/tests/icon-font-names.txt').trim().split('\n'));
  const drawn = read('src/components/ui.tsx').match(/RITMAS_LEGACY_ICONS[^{]*\{([\s\S]*?)\n\};/)![1];
  for (const m of drawn.matchAll(/^ {2}([a-z0-9_]+):/gm)) known.add(m[1]);
  // The record button draws its own icon (RecordingGlyph).
  known.add('record');

  const files = (readdirSync(new URL('src/', root), { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f));
  const used = /\bicon(?:=|: ?)\{?['"]([a-z0-9_]+)['"]|<Icon name="([a-z0-9_]+)"|<Icon name=\{[^}]*\? '([a-z0-9_]+)' : '([a-z0-9_]+)'/g;
  const missing = files.flatMap((f) => [...read(`src/${f}`).matchAll(used)].flatMap((m) => m.slice(1).filter((n) => n && !known.has(n)).map((n) => `${f}: ${n}`)));
  assert.deepEqual(missing, []);

  // A name from a variable goes through <Icon>, which knows the drawings; a bare span would show it as text.
  const bare = files.filter((f) => f !== 'components/ui.tsx' && /material-symbols-outlined[^>]*(?:\{\{[^}]*\}\})?[^>]*>\s*\{/.test(read(`src/${f}`)));
  assert.deepEqual(bare, []);
});
