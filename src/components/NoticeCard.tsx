// One look for every "do this next" card on Today (connect Garmin, finish the profile, …):
// same padding, icon size and colour, title and text styles, and one quiet button (the screen's one
// accent belongs to its main card).
import { Card, Icon } from './ui';
import { btn } from './styles';

export function NoticeCard({ icon, title, text, action }: { icon: string; title: string; text: string; action?: { href: string; label: string } }) {
  return (
    <Card className="card-pad flex flex-wrap items-center gap-3 md:gap-4">
      {/* The icon font fixes its own size, so it is set inline. */}
      <Icon name={icon} className="shrink-0 text-on-surface-variant" style={{ fontSize: 24 }} />
      <div className="flex-1 basis-48 min-w-0">
        <p className="section-title">{title}</p>
        <p className="mt-1 text-sm font-body text-on-surface-variant">{text}</p>
      </div>
      {action && (
        <a href={action.href} className={`${btn.secondary} shrink-0`}>
          {action.label}
        </a>
      )}
    </Card>
  );
}
