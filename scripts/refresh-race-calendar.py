#!/usr/bin/env python3
"""Refresh the bundled public race index. No user text or credentials leave Runn."""
import argparse
import datetime as dt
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


def parse_rsu(payload):
    result = []
    for item in payload.get("races", []):
        race = item.get("race", {})
        if race.get("is_private_race") == "T" or race.get("is_draft_race") == "T":
            continue
        if not any(re.search(r"running|trail run|ultra", str(event.get("event_type", "")), re.I) for event in (race.get("events") or [])):
            continue
        address = race.get("address") or {}
        match = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{4})", race.get("next_date") or "")
        if match and race.get("name"):
            month, day, year = map(int, match.groups())
            result.append(dict(name=race["name"], date=dt.date(year, month, day).isoformat(),
                               place=", ".join(address[k] for k in ("city", "state", "country_code") if address.get(k)),
                               source="RunSignup"))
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
