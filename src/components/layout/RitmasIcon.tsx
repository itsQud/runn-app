/** Self-contained navigation pictograms; no icon-font loading or ligature fallback. */
const SHAPES: Record<string, string> = {
  sprint: 'M15.5 4a1.5 1.5 0 1 0 0 .01 M10 7l4 2.5 2.5 2.5H21 M14 9.5l-3 5.2 4.1 3.3L15 22 M11 14.7l-4 3.8H3 M10 7 6.5 8.5 5 11',
  today: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM7 3v4m10-4v4M3 10h18m-12 5h5m-5 3h3',
  calendar_month: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM7 3v4m10-4v4M3 10h18m-13 4h.01M12 14h.01M16 14h.01M8 17.5h.01m4 0h.01m4 0h.01',
  record: 'M12 3.25a8.75 8.75 0 1 1 0 17.5 8.75 8.75 0 0 1 0-17.5Zm0 5.5a3.25 3.25 0 1 1 0 6.5 3.25 3.25 0 0 1 0-6.5Z',
  directions_run: 'M15.5 4a1.5 1.5 0 1 0 0 .01 M10 7l4 2.5 2.5 2.5H21 M14 9.5l-3 5.2 4.1 3.3L15 22 M11 14.7l-4 3.8H3 M10 7 6.5 8.5 5 11',
  flag: 'M5 22V3m0 1.5c4.5-4 8.5 3 14.5-.5v11c-6 3.5-10-3.5-14.5.5',
  settings: 'M12 3v3m0 12v3M5.64 5.64l2.12 2.12m8.48 8.48 2.12 2.12M3 12h3m12 0h3m-15.36 6.36 2.12-2.12m8.48-8.48 2.12-2.12M18 12a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-4 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  groups: 'M15.2 7.2a3.2 3.2 0 1 1-6.4 0 3.2 3.2 0 0 1 6.4 0ZM6 20v-1a6 6 0 0 1 12 0v1M6.5 7.5a2.3 2.3 0 1 0 .2 4.4M2 19v-1.5c0-1.7 1-3 2.5-3.5m13-6.5a2.3 2.3 0 1 1-.2 4.4M22 19v-1.5c0-1.7-1-3-2.5-3.5',
  list_alt: 'M6 4h12a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM8 9h.01m3.99 0h4m-8 4h.01m3.99 0h4m-8 4h.01m3.99 0h4',
  admin_panel_settings: 'M12 3 4.5 6v5.5c0 4 3.5 7.5 7.5 9.5 4-2 7.5-5.5 7.5-9.5V6L12 3Zm-3 9 2 2 4-4',
  expand_more: 'm6 9 6 6 6-6',
  person: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm-11 13v-1a7 7 0 1 1 14 0v1',
  logout: 'M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5m-1-8h11m-4-4 4 4-4 4',
  sports: 'M3 12h9a4 4 0 1 1 4 4h-3l-5 4H3v-8Zm4 0V7h5l4 2h3m-9 7h3',
  hub: 'M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM8 6l2 3m6-3-2 3m-6 9 2-3m6 3-2-3M8 5a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm12 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM8 19a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm12 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  verified: 'm5 12 4 4 10-10',
};
export function RitmasIcon({ name, filled, className }: { name: string; filled?: boolean; className?: string }) {
  const shape = SHAPES[name];
  if (!shape) return null;
  return (
    <svg aria-hidden="true" focusable="false" className={className} width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={filled ? 2 : 1.7} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
      <path d={shape} />
    </svg>
  );
}
