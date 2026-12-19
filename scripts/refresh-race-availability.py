#!/usr/bin/env python3
"""Snapshot explicit open registration from RunSignup, without guessing sold-out status."""
import datetime as dt
import json
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from runpy import run_path

ROOT = Path(__file__).resolve().parents[1]
common = run_path(str(ROOT / "scripts/refresh-race-calendar.py"))
def main():
    data = ROOT / "src/data"
    existing = json.loads((data / "race-calendar.json").read_text())
    known = {(r.get("officialUrl"), r["date"]): r for r in existing if r["source"] == "RunSignup" and r.get("officialUrl")}
    checked = dt.datetime.now(dt.timezone.utc).date().isoformat()
    def load(page):
        params = dict(format="json", events="T", results_per_page=100, page=page, start_date="2026-12-19", sort="date ASC")
        return json.loads(common["download"](common["RSU"] + "?" + urllib.parse.urlencode(params)))["races"]
    result = {}
    with ThreadPoolExecutor(max_workers=4) as pool:
        for batch in pool.map(load, range(1, 11)):
            for item in batch:
                race = item.get("race", {})
                if race.get("is_registration_open") != "T":
                    continue
                rows = common["parse_rsu"]({"races": [item]})
                for current in rows:
                    url, edition = current.get("officialUrl"), current["date"]
                    if edition < checked or (url, edition) not in known:
                        continue
                    # A different edition or a virtual event must not produce an open badge.
                    def is_active(event):
                        if not event.get("distance") or "virtual" in event.get("name", "").lower() or "running" not in event.get("event_type", ""):
                            return False
                        try:
                            day = dt.datetime.strptime(event["start_time"].split()[0], "%m/%d/%Y").date().isoformat()
                            return day == edition and any(
                                dt.datetime.strptime(p["registration_opens"].split()[0], "%m/%d/%Y").date().isoformat()
                                < checked <
                                dt.datetime.strptime(p["registration_closes"].split()[0], "%m/%d/%Y").date().isoformat()
                                for p in (event.get("registration_periods") or []))
                        except (TypeError, ValueError, KeyError, IndexError):
                            return False
                    if any(is_active(event) for event in (race.get("events") or [])):
                        item = known[(url, edition)]
                        result[(edition, item["name"])] = url
    out = [{"name": name, "date": date, "url": url} for (date, name), url in sorted(result.items())]
    (data / "race-runsignup-open.json").write_text(json.dumps({"checkedOn": checked, "races": out}, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{len(out)} confirmed open RunSignup listings")

if __name__ == "__main__":
    main()
