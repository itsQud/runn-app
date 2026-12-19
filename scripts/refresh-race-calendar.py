#!/usr/bin/env python3
"""Refresh the bundled public race index. No user text or credentials leave Runn."""
import argparse
import datetime as dt
import html
import json
from pathlib import Path
import re
import sys
import urllib.parse
import urllib.request
import unicodedata

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "src/data/race-calendar.json"
AIMS = "https://aims-worldrunning.org/events.ics"
RSU = "https://api.runsignup.com/rest/races"


def download(url):
    request = urllib.request.Request(url, headers={"User-Agent": "Runn public race calendar"})
    with urllib.request.urlopen(request, timeout=20) as response:
        return response.read(12_000_000).decode("utf-8-sig")


def parse_aims(raw):
    result = []
    raw = re.sub(r"\r?\n[ \t]", "", raw)
    for block in raw.split("BEGIN:VEVENT")[1:]:
        props = {}
        for line in block.split("END:VEVENT", 1)[0].splitlines():
            key, _, value = line.partition(":")
            props[key.split(";", 1)[0]] = re.sub(r"\\([nN,;\\])", lambda m: " " if m[1].lower() == "n" else m[1], value).strip()
        match = re.match(r"^(\d{4})(\d\d)(\d\d)", props.get("DTSTART", ""))
        if match and props.get("SUMMARY") and props.get("STATUS") != "CANCELLED":
            result.append(dict(name=props["SUMMARY"], date="-".join(match.groups()), place=props.get("LOCATION", ""), source="AIMS"))
    return result


def distance_metres(value):
    match = re.fullmatch(r"\s*(\d+(?:[.,]\d+)?)\s*(km|k|mi|miles?|m|meters?|metres?|yd|yards?)\s*", str(value or ""), re.I)
    if not match:
        return None
    n, unit = match.groups()
    raw = float(n.replace(",", "."))
    unit = unit.lower()
    multiplier = 1000 if unit in ("km", "k") else 1609.344 if unit in ("mi", "mile", "miles") else 0.9144 if unit in ("yd", "yard", "yards") else 1
    metres = round(raw * multiplier)
    return metres if 0 < metres <= 1_000_000 else None


def https_url(value):
    return value if isinstance(value, str) and urllib.parse.urlsplit(value).scheme == "https" else None


def enrich_lbma_count(rows):
    for row in rows:
        snapshot = row.get("registrations")
        if row["source"] != "LBMA" or not snapshot or snapshot["url"] != "https://www.lbmaregistracija.lt/sausio13/dalyviai/":
            continue
        year = row["date"][:4]
        try:
            page = html.unescape(download(snapshot["url"]))
            # The article title may still show last year; check the current-edition menu link.
            edition = rf'<a\b[^>]*href="https://www\.lbmaregistracija\.lt/sausio13/dalyviai/"[^>]*>\s*<span[^>]*>Dalyviai \({year}\)</span>'
            tally = re.search(r"UŽSIREGISTRAVĘ DALYVIAI\s*\(viso\s*[-–:]\s*(\d+)", re.sub(r"<[^>]+>", "", page), re.I)
            if re.search(edition, page) and tally:
                row["registrations"] = {**snapshot, "count": int(tally[1]), "checkedOn": dt.date.today().isoformat()}
        except (OSError, ValueError):
            print("LBMA count could not be refreshed; preserving the dated snapshot", file=sys.stderr)


def parse_rsu(payload):
    result = []
    for item in payload.get("races", []):
        race = item.get("race", {})
        if race.get("is_private_race") == "T" or race.get("is_draft_race") == "T":
            continue
        events = [event for event in (race.get("events") or [])
                  if re.search(r"running|trail.run|ultra", str(event.get("event_type", "")), re.I)
                  and "virtual" not in str(event.get("name", "")).lower()]
        if not events:
            continue
        address = race.get("address") or {}
        match = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{4})", race.get("next_date") or "")
        if match and race.get("name"):
            month, day, year = map(int, match.groups())
            date = dt.date(year, month, day)
            row = dict(name=race["name"], date=date.isoformat(),
                       place=", ".join(address[k] for k in ("city", "state", "country_code") if address.get(k)),
                       source="RunSignup")
            # Only event distances with an explicit unit and the listed edition date.
            datestring = f"{month}/{day}/{year}"
            distances = sorted({m for event in events
                                if str(event.get("start_time", "")).split(" ")[0].lstrip("0").replace("/0", "/") == datestring
                                if (m := distance_metres(event.get("distance")))})
            if distances:
                row["distancesM"] = distances
            for key, value in (("officialUrl", race.get("url")), ("imageUrl", race.get("logo_url"))):
                if https_url(value):
                    row[key] = value
            result.append(row)
    return result


def normalized(value):
    ascii_parts = unicodedata.normalize("NFKD", value.casefold())
    return "".join(char for char in ascii_parts if char.isalnum())


def dedup(rows, start):
    rows = sorted(rows, key=lambda row: {"LBMA": 0, "AIMS": 1, "RunSignup": 2}.get(row["source"], -1))
    unique, known_names = [], set()
    for row in rows:
        row["name"] = " ".join(row["name"].split())
        row["place"] = " ".join(row["place"].split())
        if row["date"] < start or not 1 <= len(row["name"]) <= 100:
            continue
        keys = {(normalized(name), row["date"]) for name in [row["name"], *row.get("aliases", [])]}
        if keys & known_names:
            continue
        known_names |= keys
        unique.append(row)
    return sorted(unique, key=lambda row: (row["date"], row["name"].casefold()))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--from-date", default=dt.date.today().isoformat())
    parser.add_argument("--pages", type=int, default=10)
    parser.add_argument("--skip-runsignup", action="store_true", help="use Lithuanian listings and AIMS only")
    args = parser.parse_args()
    start = dt.date.fromisoformat(args.from_date).isoformat()
    if not 1 <= args.pages <= 30:
        parser.error("--pages must be between 1 and 30")
    rows = json.loads((ROOT / "src/data/race-calendar-local.json").read_text())
    enrich_lbma_count(rows)
    rows += parse_aims(download(AIMS))
    for page in range(1, 1 if args.skip_runsignup else args.pages + 1):
        params = dict(format="json", events="T", results_per_page=100, page=page, start_date=start, sort="date ASC")
        payload = json.loads(download(RSU + "?" + urllib.parse.urlencode(params)))
        if "races" not in payload:
            raise RuntimeError("RunSignup returned no race collection")
        rows += parse_rsu(payload)
        if not payload["races"]:
            break
    value = dedup(rows, start)
    if not value:
        raise RuntimeError("Race catalog is empty")
    OUT.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{len(value)} events", file=sys.stderr)


if __name__ == "__main__":
    main()
