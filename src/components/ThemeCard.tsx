// Settings → Appearance: pick one of the colour themes. Saved on this device.
import { useState } from 'react';
import { t } from '../i18n/i18n';
import { setTheme, storedTheme, type Theme } from '../theme';
import { Card, CardTitle, Icon } from './ui';

/** Preview colours: background, card, accent, text. */
const OPTIONS: { id: Theme; name: () => string; note: () => string; bg: string; card: string; accent: string; ink: string }[] = [
  { id: 'runn', name: () => 'Runn', note: () => t('Violet, like the Runn home page'), bg: '#fbf9ff', card: '#ffffff', accent: '#673de6', ink: '#1c1a23' },
  { id: 'dark', name: () => t('Dark'), note: () => t('Easy on the eyes at night'), bg: '#14121b', card: '#25222f', accent: '#c4b2ff', ink: '#e8e3f1' },
  { id: 'christmas', name: () => t('Christmas'), note: () => t('Red, green and gentle snow'), bg: '#fffaf3', card: '#f5ecdf', accent: '#c8202c', ink: '#231a14' },
  { id: 'minimal', name: () => t('Minimalist'), note: () => t('Black and white, no shadows'), bg: '#ffffff', card: '#f1f1f1', accent: '#111111', ink: '#111111' },
  { id: 'ocean', name: () => t('Ocean'), note: () => t('Calm blues'), bg: '#f6fbfe', card: '#e7f0f5', accent: '#0083b8', ink: '#141c20' },
  { id: 'forest', name: () => t('Forest'), note: () => t('Greens for trail runners'), bg: '#f7faf5', card: '#e9f0e7', accent: '#3d8550', ink: '#181d17' },
];

export function ThemeCard() {
  const [current, setCurrent] = useState<Theme>(storedTheme);
  const pick = (id: Theme) => {
    setTheme(id);
    setCurrent(id);
  };
  return (
    <Card className="p-6">
      <CardTitle>{t('Appearance')}</CardTitle>
      <p className="-mt-2 mb-4 text-sm font-body text-on-surface-variant">{t('Choose a colour theme. It is saved on this device.')}</p>
      <div role="radiogroup" aria-label={t('Colour theme')} className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {OPTIONS.map((o) => {
          const on = current === o.id;
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => pick(o.id)}
              className={`group rounded-2xl border p-2 text-left transition-colors ${on ? 'border-primary ring-2 ring-primary/30' : 'border-outline-variant/60 hover:border-outline'}`}
            >
              {/* Mini screen in the theme's colours */}
              <span className="block rounded-xl p-2.5" style={{ background: o.bg }}>
                <span className="flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded-md" style={{ background: o.accent }} />
                  <span className="h-1.5 w-10 rounded-full" style={{ background: o.ink, opacity: 0.7 }} />
                </span>
                <span className="mt-2 block rounded-lg p-2" style={{ background: o.card }}>
                  <span className="block h-1.5 w-16 rounded-full" style={{ background: o.ink, opacity: 0.55 }} />
                  <span className="mt-1.5 flex items-end gap-1">
                    {[40, 65, 50, 80, 60].map((h, i) => (
                      <span key={i} className="w-2.5 rounded-sm" style={{ height: h / 4, background: o.accent, opacity: i === 3 ? 1 : 0.45 }} />
                    ))}
                  </span>
                </span>
                <span className="mt-2 block h-4 w-14 rounded-md" style={{ background: o.accent }} />
              </span>
              <span className="mt-2 flex items-center gap-1 px-1 font-label font-semibold text-sm text-on-surface">
                {o.name()}
                {on && <Icon name="check_circle" filled className="ml-auto text-base text-primary" />}
              </span>
              <span className="block px-1 pb-1 text-xs font-body text-on-surface-variant">{o.note()}</span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}
