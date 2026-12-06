// One look for every "do this next" card on Today (connect Garmin, finish the profile, …):
// same padding, icon size and colour, title and text styles, and one primary button.
import { Card } from './ui';
import { btn } from './styles';

export function NoticeCard({ icon, title, text, action }: { icon: string; title: string; text: string; action?: { href: string; label: string } }) {
  return (
    <Card className="p-4 md:p-5 flex flex-wrap sm:flex-nowrap items-center gap-x-4 gap-y-3">
      {/* The icon font fixes its own size, so it is set inline. */}
      <span aria-hidden className="material-symbols-outlined shrink-0 text-primary" style={{ fontSize: 28 }}>
        {icon}
      </span>
      <div className="flex-1 min-w-0">
        <p className="font-headline text-on-surface">{title}</p>
        <p className="text-sm font-body text-on-surface-variant">{text}</p>
      </div>
      {action && (
        <a href={action.href} className={`${btn.primary} shrink-0 w-full sm:w-auto`}>
          {action.label}
        </a>
      )}
    </Card>
  );
}
