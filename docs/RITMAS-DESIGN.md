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
- Dark pine surfaces, clear warm-white text, and lime for the main action. Dark is the first-visit default across public and signed-in pages; a deliberate light or alternate theme choice is kept on the device. Cards, inputs, charts, and status badges use semantic color tokens in src/index.css. Photographs retain their original colors, and only the map tile layer is darkened; route markers and attribution stay intact. Accent is never the only status cue.
- Dense support labels use the existing legible Manrope; large Lexend headlines and strong line spacing for action hierarchy. Tabular figures for week/progress. Focus outlines and min-height on primary interactive elements.
- Original generated pine-forest editorial photo; use atmospheric crops and a quiet solid fallback. Race-specific images remain the event data's official or supported assets; a decorative fallback must not be presented as an official race photo.
- Motion should communicate a state transition, not delay the next step. Public explanatory sections are on demand instead of trapping long mobile scrolls; honor reduced motion.
- Production changes are front-end only. Keep role routing, existing calendars/goals, supported locales, authentication, plans, event sourcing, caches, data flows and integration boundaries.

## Local brand assets
- The editorial image embeds an optimized WebP in public/landing/ritmas-dawn.svg; the graphic is generated for RUNN and is not an event photograph.
- Fonts are served first-party to avoid blank labels, raw ligature text and remote font requests. Lexend/Manrope ship Latin and Latin Extended (including Lithuanian); see public/fonts for licenses. Material Symbols Outlined is a subset covering the app's current icon names. When adding an icon, regenerate the subset against the current frontend strings or use the existing inline SVG pictogram component.
