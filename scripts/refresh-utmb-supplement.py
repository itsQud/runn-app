#!/usr/bin/env python3
"""Read the public official UTMB series overview (no personal data or login)."""
import argparse
import datetime as dt
import json
from pathlib import Path
import re
from runpy import run_path
from urllib.parse import quote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
common = run_path(str(ROOT / "scripts/refresh-race-calendar.py"))
SOURCE = "https://utmb.world/en/utmb-world-series-events"
IMAGE = "https://img.utmb.world/image/upload/q_auto/f_auto/c_fill,g_auto/if_w_gt_1920/c_scale,w_1920/if_end/v1/"

def https_series_url(value):
    p = urlsplit(value or "")
    return p.scheme == "https" and bool(p.hostname) and p.hostname.endswith(".utmb.world")

def year_day(value, year):
    if not value:
        return None
    d = dt.date.fromisoformat(value)
    return d.isoformat() if d.year == year else None

def parse(raw, year):
    data = json.loads(re.search(r'<script[^>]+id="__NEXT_DATA__"[^>]*>(.*?)</script>', raw, re.S)[1])["props"]["pageProps"]
    rows = []
    for event in data["eventsTopBar"]:
        name = event["title"].strip()
        date = year_day(event["dateBegin"], year)
        url = event["url"]
        if not date or not name or not https_series_url(url):
            continue
        row = dict(name=name, date=date, place=event["placeName"] or event["country"], source="UTMB", officialUrl=url)
        end = event["dateEnd"]
        if end and end > date:
            row["endDate"] = dt.date.fromisoformat(end).isoformat()
        rows.append(row)
    for s in data["slices"]:
        if s["type"] != "eventsWorldSeriesRaceList":
            continue
        for race in s["data"]["searchRaceResultView"]["races"]:
            url = race.get("slug")
            if not https_series_url(url):
                continue
            iso = dt.datetime.strptime(re.sub(r"(\d)(st|nd|rd|th) ", r"\1 ", race["startDate"]), "%d %B %Y").date().isoformat()
            if not year_day(iso, year):
                continue
            distance = next((v for v in race["details"]["statsUp"] if v["name"]=="distance" and v["postfix"]=="km"), None)
            if not distance:
                continue
            m = common["distance_metres"](f"{distance['value']} km")
            if not m:
                continue
            info = dict(name=race["name"], date=iso, place=race["startLocation"], source="UTMB", officialUrl=url, distancesM=[m])
            pic = race.get("media") or {}
            image_id = pic.get("publicId","").lstrip("/")
            if pic.get("type") == "image" and image_id and re.search(r'[^/]\Z',image_id):
                info["photoUrl"] = IMAGE + quote(image_id, safe="/")
            rows.append(info)
    return common["dedup"](rows, f"{year}-01-01")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--year", type=int, required=True)
    parser.add_argument("--fixture", type=Path, help="saved copy of the public event overview for validation")
    args = parser.parse_args()
    data = parse(args.fixture.read_text() if args.fixture else common["download"](SOURCE), args.year)
    if len(data) < 20:
        raise RuntimeError("Too few events; refusing to replace the supplement")
    (ROOT / "src/data/race-calendar-utmb.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":"))+"\n")
    print(f"{len(data)} UTMB festival and individual race entries")
