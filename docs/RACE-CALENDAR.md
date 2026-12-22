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

### International 2027 supplements

- `race-calendar-registration.json`: RunSignup public physical running events sampled separately for all 12 months. This provider is predominantly American. Refresh with `python3 scripts/expand-race-calendar.py --year 2027` (three pages per month by default; optional `--pages`). Excludes virtual listings, known test titles, conflicting years and duplicates against the base.
- `race-calendar-utmb.json`: dated festival entries from the [official UTMB World Series overview](https://utmb.world/en/utmb-world-series-events), plus single-day races and distances from its published race list. Refresh with `python3 scripts/refresh-utmb-supplement.py --year 2027`. A festival may show dates as a range and require manual details when the source has not provided the exact distance or race date.
- `race-calendar-official.json`: verified organizer and federation announcements, including the London double, Rimi Riga, Lithuanian road and trail events, Athletics Canada road labels and individual marathon majors. Verify the edition before adding distances or availability.

All sources are public and have independently varying geographic coverage. The app combines the supplements at first use of race search and deduplicates matching names and dates. It does not claim to index every race worldwide.

### Federation coverage (2027)

`python scripts/refresh-federation-calendar.py` imports the French FFA running
calendar (the season changes in September), the Italian FIDAL national public
calendar for road, trail and cross (excluding track, walking and canceled
fixtures), and the Spanish RFEA national road, cross and trail draft. Packages:
Python `lxml`, `curl` and `pdftotext`. Use a fresh cache when updating. Review
a diff and rerun catalog tests before shipping. The Spain draft dates are
explicitly marked provisional and take lower precedence than direct organizer
entries; the RFEA PDF does not supply structured distance options. FFA/FIDAL
confirm inclusion in their calendars, not eligibility, registration or remaining
slots. Only distance values explicitly published by the source are copied.

Elche–Alicante uses the provisional 2027 date listed in the [ADESP calendar
entry](https://calendario.adesp.es/competicion/3-maraton-internacional-elche-alicante-c27-3029/).
The cover is a photograph from the organizer's December 2026 edition, and
the official course is [42.195 km](https://maratonelchealicante.com/en/the-race/).
No 2027 registration status or headcount is inferred. This is not a worldwide
registry: additions require published calendar dates and locally published
races may never appear in a national source.

The [Abbott World Marathon Majors qualifying calendar](https://www.worldmarathonmajors.com/races)
adds events beyond the federation feeds, including Africa, Asia, Oceania,
and Latin America. The importer follows its public pagination, excludes
rows marked canceled, postponed or TBD, and uses the organizer link shown
on each card. A qualification listing is not a registration listing.

### Additional organizer covers

Catalog photos can come from the event's dated RunSignup hero, the website
linked from the AIMS or AbbottWMM calendar, an UTMB event page, or the organizer
website named in an FFA event's practical information. Every addition is
attached to a known name and edition date. Review the picture before publishing:
federation and partner logos, other events, generic templates and banners that
advertise a conflicting date are not event covers. A linked photo of an earlier
edition can illustrate the same event, but does not confirm this year's details.

`photoSourceUrl` distinguishes the page that published the cover from the
catalog or event link, and is displayed when different in selected-race details.
Covers are linked rather than copied. A missing or blocked image still uses the
standard same-size Runn fallback without relabeling a sponsor logo as a photo.

### Country filter

The race page filters by country and starts with Lithuania. Sources publish only a free-text
place, so `src/lib/raceCountry.ts` derives the country from its last part, plus a short list of
places published without one. After a refresh, the catalog test fails and lists any new place
that needs an entry there.
