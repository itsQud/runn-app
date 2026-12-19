# Public race suggestions

The race-name field accepts any text up to the existing 100-character limit. The bundled
catalog lists publicly announced running events, not registration availability or every race
worldwide. Selecting a result fills its name/date and restricts training goals to published
distances; a lone valid distance is filled automatically. Distances below 1 km are
informational because the training goal endpoint requires at least 1 km. For a listing without
verified distances, users can explicitly switch to manual entry. Search text stays in the browser.

Sources: [AIMS member calendar](https://aims-worldrunning.org/calendar.html) (public iCalendar),
[RunSignup Get Races API](https://runsignup.com/API/races) (running events),
[LBMA calendar](https://lbma.lt/index.php?kalendorius=&year=2027) and organizer notices
([Vilnius](https://www.vilniausmaratonas.lt/informacija/nuostatai/),
[Kaunas](https://www.kaunasmarathon.lt/puslapis/programa),
[Prague](https://www.runczech.com/en/events/vodafone-prague-marathon-2027/races/vodafone-prague-marathon)).
A listing can include the organizer's photo or logo, official distances, or a dated aggregate
registration count. No participant records are stored. The LBMA 2027 remembrance run uses the
organizer registration form's single 9 km distance and aggregate for the 2027 menu entry.
RunSignup distances are copied only from same-date in-person running events with an explicit unit.
Its participant count API is permissioned; do not infer totals from capacity or results.
Missing counts are shown as unavailable. Refreshes update the bundled snapshot, not an in-page live count.

Refresh by checking Lithuanian and organizer listings in `src/data/race-calendar-local.json`,
then running `python3 scripts/refresh-race-calendar.py` and reviewing the generated diff.
The public API is read in at most ten pages by default. Failed source requests do not overwrite
the current catalog; use `--skip-runsignup` only if deliberately making a smaller snapshot.

Registration status is separate from official registrant totals. Organizer-verified photos and dated registration states are in `src/data/race-availability.json` and match the exact edition. Refresh explicit RunSignup open states using `python3 scripts/refresh-race-availability.py`. Do not infer a sellout from a missing registration window or use a platform audience count as total registrations. The card date identifies the edition; the status date identifies when the source was checked.

Race cover photos are distinct from listing logos. `src/data/race-photos.json` is a reviewed list for exact catalog editions; each row retains its organizer or organizer-managed event page. For AIMS records use the official URL in the corresponding calendar event, matching name and date. Review that the event page and image depict the correct event before adding candidates. Use prior-edition images only as illustrative photos of the same annual event, not of a future edition. Exclude generic signup templates, maps, sponsor marks, stock images, and stale posters. Catalog entries without an approved photo retain a functional compact card.
