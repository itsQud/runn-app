// One look for every "do this next" card on Today (connect Garmin, finish the profile, …):
// same padding, icon size and colour, title and text styles, and one quiet button (the screen's one
// accent belongs to its main card).
import { Card } from './ui';
import { btn, btnCompact } from './styles';

export function NoticeCard({ icon, title, text, action }: { icon: string; title: string; text: string; action?: { href: string; label: string } }) {
  return (
    <Card className="p-3.5 md:p-5 flex items-center gap-3 md:gap-4">
      {/* The icon font fixes its own size, so it is set inline. */}
      <span aria-hidden className="material-symbols-outlined shrink-0 text-on-surface-variant" style={{ fontSize: 24 }}>
        {icon}
      </span>
      <div className="flex-1 min-w-0">
        <p className="font-headline text-sm md:text-base text-on-surface">{title}</p>
        <p className="text-xs md:text-sm font-body text-on-surface-variant">{text}</p>
      </div>
      {action && (
        <a href={action.href} className={`${btn.secondary} ${btnCompact} shrink-0`}>
          {action.label}
        </a>
      )}
    </Card>
  );
}
