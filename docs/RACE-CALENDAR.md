# Public race suggestions

The race-name field accepts any text up to the existing 100-character limit. The bundled
catalog lists publicly announced running events, not registration availability or every race
worldwide. Selecting a result fills its listed name and date; users still choose the distance
and surface themselves. Search text stays in the browser.

Sources: [AIMS member calendar](https://aims-worldrunning.org/calendar.html) (public iCalendar),
[RunSignup Get Races API](https://runsignup.com/API/races) (running events),
[LBMA calendar](https://lbma.lt/index.php?kalendorius=&year=2027) and organizer notices
([Vilnius](https://www.vilniausmaratonas.lt/informacija/nuostatai/),
[Kaunas](https://www.kaunasmarathon.lt/puslapis/programa),
[Prague](https://www.runczech.com/en/events/vodafone-prague-marathon-2027/races/vodafone-prague-marathon)).
The bundled data contains event names, dates, places, source labels, and optional search aliases,
not contact information, descriptions, or registration data.

Refresh by checking Lithuanian and organizer listings in `src/data/race-calendar-local.json`,
then running `python3 scripts/refresh-race-calendar.py` and reviewing the generated diff.
The public API is read in at most ten pages by default. Failed source requests do not overwrite
the current catalog; use `--skip-runsignup` only if deliberately making a smaller snapshot.
