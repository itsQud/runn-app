// Which screen each app text appears on, worked out from where the source code uses it. Loaded only
// when the admin opens Translations (each source file is its own small chunk).
import { t } from '../../i18n/i18n';

export type TextPage = 'landing' | 'auth' | 'today' | 'calendar' | 'activities' | 'progress' | 'trainerApp' | 'runnTrainer' | 'settings' | 'admin' | 'shared';

export const TEXT_PAGES: { id: TextPage; label: () => string }[] = [
  { id: 'landing', label: () => t('Landing page') },
  { id: 'auth', label: () => t('Sign in and sign up') },
  { id: 'today', label: () => t('Today') },
  { id: 'calendar', label: () => t('Calendar') },
  { id: 'activities', label: () => t('Activities') },
  { id: 'progress', label: () => t('Progress') },
  { id: 'runnTrainer', label: () => t('Runn trainer') },
  { id: 'trainerApp', label: () => t('Trainer screens') },
  { id: 'settings', label: () => t('Settings') },
  { id: 'admin', label: () => t('Admin') },
  { id: 'shared', label: () => t('Shared (menus, buttons, labels)') },
];

function pageOf(path: string): TextPage {
  if (path.includes('/pages/landing/')) return 'landing';
  if (path.includes('/pages/AuthPage') || path.includes('/pages/auth/') || path.includes('/pages/runner/Welcome')) return 'auth';
  if (path.includes('/pages/admin/')) return 'admin';
  if (path.includes('/pages/settings/') || path.includes('ThemeCard') || path.includes('RunnerLevelCard') || path.includes('/integrations/') || path.includes('GarminSync') || path.includes('Wizard')) return 'settings';
  if (path.includes('/pages/trainer/')) return 'trainerApp';
  if (path.includes('RunnTrainer') || path.includes('AiCoach')) return 'runnTrainer';
  if (path.includes('RunnerHome') || path.includes('RecoveryCard')) return 'today';
  if (path.includes('Calendar') || path.includes('DayModal')) return 'calendar';
  if (path.includes('Activit')) return 'activities';
  if (path.includes('Progress') || path.includes('GoalCard') || path.includes('charts')) return 'progress';
  return 'shared';
}

let cache: Promise<Map<string, Set<TextPage>>> | null = null;

/** For each text key: the screens whose source mentions it. */
export function loadTextPages(keys: string[]): Promise<Map<string, Set<TextPage>>> {
  cache ??= (async () => {
    const files = import.meta.glob('/src/**/*.tsx', { query: '?raw', import: 'default' });
    const sources = await Promise.all(Object.entries(files).map(async ([path, load]) => [path, (await load()) as string] as const));
    const map = new Map<string, Set<TextPage>>();
    for (const key of keys) {
      const quoted = [`'${key.replace(/'/g, "\\'")}'`, `"${key.replace(/"/g, '\\"')}"`, `\`${key}\``];
      for (const [path, src] of sources) {
        if (quoted.some((q) => src.includes(q))) {
          if (!map.has(key)) map.set(key, new Set());
          map.get(key)!.add(pageOf(path));
        }
      }
    }
    return map;
  })();
  return cache;
}
