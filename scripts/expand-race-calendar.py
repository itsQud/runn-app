#!/usr/bin/env python3
"""Build a broadly distributed, dated supplement from public organizer listings."""
import argparse
import calendar
import datetime as dt
import json
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from runpy import run_path
from urllib.parse import urlencode

ROOT = Path(__file__).resolve().parents[1]
common = run_path(str(ROOT / "scripts/refresh-race-calendar.py"))

def is_placeholder(row):
    # Public does not always mean real: some organizer listings are test data.
    return bool(re.search(r'\b(test|testing|demo|sample|placeholder)\b', row["name"], re.I)
                or re.match(r"^test[, ]", row["place"], re.I))


def scrape_month(year_month):
    year, month = year_month
    start = dt.date(year, month, 1)
    end = dt.date(year, month, calendar.monthrange(year, month)[1])
    rows = []
    for page in range(1, args.pages + 1):
        params = dict(format="json", events="T", results_per_page=100, page=page,
                      start_date=start.isoformat(), end_date=end.isoformat(),
                      search_start_date_only="T", event_type="running_race", sort="date ASC")
        data = json.loads(common["download"](common["RSU"] + "?" + urlencode(params)))
        raw = data["races"]
        for item in raw:
            race = item.get("race", {})
            # Require at least one dated physical running race from this edition.
            physical = []
            for event in (race.get("events") or []):
                if event.get("event_type") not in ("running_race", "trail_run", "ultra_run"):
                    continue
                if any(term in str(event.get("name", "")).casefold() for term in ("virtual", "remote", "mail-in")):
                    continue
                try:
                    day = dt.datetime.strptime(event["start_time"].split()[0], "%m/%d/%Y").date()
                except (ValueError, KeyError, AttributeError, IndexError):
                    continue
                if start <= day <= end:
                    physical.append((day, event))
            if not physical:
                continue
            physical.sort(key=lambda pair: pair[0])
            first_day = physical[0][0]
            updated = {**race, "next_date": first_day.strftime("%m/%d/%Y"),
                       "events": [event for day, event in physical if day == first_day]}
            for row in common["parse_rsu"]({"races": [{"race": updated}]}):
                if not row.get("officialUrl") or not row["place"] or "virtual" in row["name"].casefold() or is_placeholder(row):
                    continue
                rows.append(row)
        if len(raw) < 100:
            break
    return rows

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--year", type=int, required=True)
    parser.add_argument("--pages", type=int, default=3, choices=range(1, 7))
    args = parser.parse_args()
    base = json.loads((ROOT / "src/data/race-calendar.json").read_text())
    know = {(common["normalized"](r["name"]), r["date"]) for r in base}
    with ThreadPoolExecutor(max_workers=5) as pool:
        result = list(pool.map(scrape_month, ((args.year, month) for month in range(1, 13))))
    rows = common["dedup"]([r for batch in result for r in batch], f"{args.year}-01-01")
    rows = [r for r in rows if (common["normalized"](r["name"]), r["date"]) not in know]
    if len(rows) < 100:
        raise RuntimeError("Too few results; refusing to replace the supplement")
    # Keep the optional public supplement small; cover photos are verified separately.
    for r in rows:
        r.pop("imageUrl", None)
        r.pop("source", None)
    (ROOT / "src/data/race-calendar-registration.json").write_text(json.dumps(rows, ensure_ascii=False, separators=(",", ":"))+"\n")
    print(f"{len(rows)} additions")
