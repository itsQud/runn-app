# RUNN · Ritmas

## Product direction
Start with the workout, reason and next action, not an analytics dashboard. On an empty day, say what is absent and show the next real workout; never fabricate a workout, score, streak, race status or recovery measurement. Put data in explicit detail views. Separate future plan, completed history and suggestions from one another.

### Reference patterns
These links are first-party product material; not a claim that we tested authenticated competitor experiences or compared every motion interaction.
- [Runna home/navigation](https://support.runna.com/en/articles/18490602-your-quick-guide-to-navigating-the-runna-app) and [training calendar](https://support.runna.com/en/articles/18483746-how-to-use-your-training-calendar): an immediate “what next” view plus longer-range scheduling. Transfer the content hierarchy, not the layout, brand, or rules.
- [Nike Run Club](https://www.nike.com/nrc-app): a coach-led human voice, a real-world running moment before analytics, and personal-best recognition. RUNN uses quieter language and round-trip access to data instead of applause.
- [adidas Running](https://www.adidas.com/us/running-app): goal, calendar and event affordances; leave community points and leaderboards out of the core RUNN loop.
- [Strava progress](https://stories.strava.com/pb/articles/strava-guide-set-goals-to-power-your-next-pr): the weekly overview and activity-level details are distinct; keep that progression without making a social feed the home screen.
- [Peloton Outdoor](https://www.onepeloton.com/classes/outdoor-workout/music-run): sport photography sets the emotional tone; retain a simple textual next action and avoid copying classes or imagery.

## Visual language
- Dark pine surfaces, clear warm-white text, and lime for the main action. Dark is the only theme for now, on public and signed-in pages alike; a light / dark switch in settings is planned, so the light base palette stays in src/index.css. Cards, inputs, charts, and status badges use semantic color tokens in src/index.css. Photographs retain their original colors, and only the map tile layer is darkened; route markers and attribution stay intact. Accent is never the only status cue.
- Dense support labels use the existing legible Manrope; large Lexend headlines and strong line spacing for action hierarchy. Tabular figures for week/progress. Focus outlines and min-height on primary interactive elements.
- Original generated pine-forest editorial photo; use atmospheric crops and a quiet solid fallback. Race-specific images remain the event data's official or supported assets; a decorative fallback must not be presented as an official race photo.
- Motion should communicate a state transition, not delay the next step. Public explanatory sections are on demand instead of trapping long mobile scrolls; honor reduced motion.
- Production changes are front-end only. Keep role routing, existing calendars/goals, supported locales, authentication, plans, event sourcing, caches, data flows and integration boundaries.

## Local brand assets
- The editorial image embeds an optimized WebP in public/landing/ritmas-dawn.svg; the graphic is generated for RUNN and is not an event photograph.
- Fonts are served first-party to avoid blank labels, raw ligature text and remote font requests. Lexend/Manrope ship Latin and Latin Extended (including Lithuanian); see public/fonts for licenses. Material Symbols Outlined is a subset covering the app's current icon names. When adding an icon, regenerate the subset against the current frontend strings or use the existing inline SVG pictogram component.

## One layout for signed-in pages (standing requirement)

Build every signed-in page from `Page`, `PageHeader`, `PageTabs`, `MainCard` and `Card` in `src/components/ui.tsx`.
Widths, gaps, card padding, corners, type sizes and control height are tokens in `src/components/pages.css`; don't set them per page.

- Each page has exactly one lime main card: what the page is about, its key figure and the next step.
- A dialog opened from a main card is rendered outside it, because the card redefines the colour tokens.
- Buttons and fields are at least 44 px high, text at least 12 px.

## Graphics first, text last (standing requirement)

Applies to implementation, review and maintenance on every RUNN screen (phone first), including all new analytical engines. Do not remove calculations, source facts, warnings, actions, or access controls to simplify the view.

- Show the decision or measured change first: brief titles and units, numbers, then the right chart. Use time-series for time, bars for comparable counts/totals, and ranges for forecast bounds. Rings or progress fills need a real denominator. No axes or graphics that imply a score, probability, zero or continuous trend when evidence does not exist.
- Keep the five athlete assessments distinct inside a shared card system; never synthesize one overall score or artificial 0–100 track. A single observed value is a number, not a trend. Missing values are visually distinct from zero and real rest.
- Use RUNN semantic color/type/icon tokens, redundant cues besides color, and locale-aware units. Keep methods and diagnostics out of the signed-in UI. Do not hide removed process copy behind an information icon. Necessary warnings, consent, unknown-data states and actions remain directly visible. Every chart has a text equivalent for assistive technology; interactive plots work with touch and keyboard as well as a pointer.
- Never put demo data in a live account view. A prediction band is not a calibrated probability. Respect privacy, consent, keyboard focus, reduced motion and the dark theme. Review mobile and desktop with rich, partial and empty fixtures; check translations and no horizontal page overflow before approval.
- Review affected screens end to end: home, progress, goal, coach, calendar, activities/detail, recovery, races, profile and onboarding; also check linked coach/admin views for regressions. Use sparse labels rather than adding an explanatory panel for every new capability. Preserve list/table semantics where lookup or editing is the main task.

## Intelligence inside, simplicity outside (standing requirement)

- The presentation contract renders actions, workouts, calendar entries, measured values and clearly labelled estimates. Classification, model names/weights, training methodology, provenance diagnostics and intermediate decisions belong on the server and in repository documentation; never present them as a feature, a badge or a user profile. Withheld values stay unknown.
- Remove redundant text and its container, including obsolete disclosure panels. Do not substitute shorter process copy or a new info icon. Keep consent, privacy, safety, error recovery, measurement units, essential workout/entry instructions and accessible text equivalents.
- Do not silently change a plan, an external coach's calendar, consent or integration behavior when simplifying a surface. Verify dashboard, coach, calendar, progress, goal, activity list/detail, profile, onboarding, public pages and linked role routes. Mark fixture/manual coverage and out-of-scope work in the PR, not the UI.
