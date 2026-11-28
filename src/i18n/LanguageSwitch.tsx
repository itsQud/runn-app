import { LANGS, setLang, t, useLang, type Lang } from './i18n';

/** LT | EN toggle. `onChange` lets signed-in users save the choice to their account. */
export function LanguageSwitch({ onChange, className = '' }: { onChange?: (lang: Lang) => void; className?: string }) {
  const lang = useLang();
  return (
    <div role="group" aria-label={t('Language')} className={`inline-flex rounded-full bg-surface-container p-0.5 ${className}`}>
      {LANGS.map((l) => (
        <button
          key={l.code}
          type="button"
          lang={l.code}
          title={l.name}
          aria-pressed={lang === l.code}
          onClick={() => {
            setLang(l.code);
            onChange?.(l.code);
          }}
          className={`px-2.5 py-1 rounded-full text-xs font-label font-semibold transition-colors ${
            lang === l.code ? 'bg-surface-container-lowest text-on-surface shadow-sm' : 'text-on-surface-variant hover:text-on-surface'
          }`}
        >
          {l.label}
        </button>
      ))}
    </div>
  );
}
