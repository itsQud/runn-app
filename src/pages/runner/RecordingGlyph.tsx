const paths = {
  run: 'M13 13l-2.5 3.5H6m7-3.5l4 4v4m-4-8 2-4 3 2h3M15 9l-3-1-3 3H6',
  walk: 'M12 12l-2 5-2.5 4M12 12l3.5 3.5V21M12 12l1-5m0 0 3 4 3 .5M13 7l-4 2-2 3',
  record: 'M12 5a7 7 0 1 1 0 14 7 7 0 0 1 0-14z',
  pause: 'M9 5v14m6-14v14',
  resume: 'M8 5v14l11-7z',
  next: 'm9 6 6 6-6 6',
} as const;

export function RecordingGlyph({ name }: { name: keyof typeof paths }) {
  return <svg className="runn-rec-glyph" aria-hidden="true" focusable="false" width="21" height="21" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} fill={name==='record'?'currentColor':undefined}/>
    {(name==='run'||name==='walk')&&<circle cx="14.8" cy="3.9" r="1.45" fill="currentColor" stroke="none"/>}
  </svg>;
}
