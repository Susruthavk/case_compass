#!/usr/bin/env python3
"""
Turns the raw engineer export in data/raw into clean seed files in data/seed.

Run from the project root:   python3 scripts/clean_raw.py

Every cleaning rule below points at its row number in docs/data_issues.md, so the
audit and the code say the same thing. The raw files are never changed.
"""
import csv
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
SEED = ROOT / "data" / "seed"

# ---- Cleaning decisions (numbers match docs/data_issues.md) ---------------
TIMEZONE_FIXES = {"CET": "Europe/Berlin"}          # issue 1: CET is not an IANA zone
SKILL_RENAMES = {"kafka": "kafka-integration"}      # issue 3: name not in the catalogue
MIN_PROFICIENCY, MAX_PROFICIENCY = 1, 5             # issue 4: cap values above the 1 to 5 scale

DAYS = {"Mon": 1, "Tue": 2, "Wed": 3, "Thu": 4, "Fri": 5, "Sat": 6, "Sun": 7}

SKILL_DESCRIPTIONS = {
    "query-performance": "Slow queries, indexes, query plans",
    "replication": "Replicas, keeper, replication lag",
    "ingestion": "Inserts, batching, data loading",
    "kafka-integration": "Kafka engine and connectors",
    "billing": "Plans, usage and invoices",
    "security-access": "Users, roles, network access",
    "backups": "Backup and restore",
    "upgrades": "Version upgrades and compatibility",
}


def fail(message):
    sys.exit(f"clean_raw.py: {message}")


def agent_id_from_email(email):
    # ada.park@example.com -> ada_park
    return email.split("@")[0].replace(".", "_")


def parse_days(text):
    # "Mon-Fri" or "Sun-Thu" (a range that may wrap past Sunday), or a single day
    if "-" in text:
        first, last = (DAYS[p] for p in text.split("-"))
    else:
        first = last = DAYS[text]
    days, d = [first], first
    while d != last:
        d = d % 7 + 1
        days.append(d)
    return days


def parse_working_hours(text):
    # "Mon-Fri 09:00-17:00" -> ([1..5], "09:00", "17:00")   (issue 12: split packed field)
    days_part, hours_part = text.split(" ")
    start, end = hours_part.split("-")
    return parse_days(days_part), start, end


def split_list(text):
    return [p.strip() for p in text.split(",") if p.strip()]


def read_skill_catalogue():
    lines = (RAW / "skill_catalogue.txt").read_text().splitlines()
    return [s.strip() for s in lines[1].split(",")]


def to_utc(local_naive, tz):
    return local_naive.replace(tzinfo=ZoneInfo(tz)).astimezone(timezone.utc)


def iso(dt):
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def main():
    catalogue = read_skill_catalogue()
    SEED.mkdir(parents=True, exist_ok=True)

    agents, agent_skills = [], []
    tz_by_agent, id_by_email = {}, {}

    with open(RAW / "engineers_raw.csv", newline="") as f:
        for row in csv.DictReader(f):
            email = row["email"].strip().lower()                       # issue 5: lowercase emails
            agent_id = agent_id_from_email(email)
            tz = TIMEZONE_FIXES.get(row["time_zone"].strip(), row["time_zone"].strip())
            try:
                ZoneInfo(tz)
            except Exception:
                fail(f"{row['name']}: unknown time zone {tz!r}")
            days, start, end = parse_working_hours(row["working_hours"])  # issues 9, 10, 11 kept as they are
            severities = split_list(row["severities"])                 # issue 2: empty stays empty
            agents.append({
                "agent_id": agent_id, "name": row["name"], "email": email,
                "region": row["region"], "timezone": tz, "level": row["level"],
                "severities": "|".join(severities),
                "work_days": "|".join(str(d) for d in days),
                "work_start": start, "work_end": end,
            })
            tz_by_agent[agent_id] = tz
            id_by_email[email] = agent_id

            for item in split_list(row["skills"]):
                skill, level = item.split(":")
                skill = SKILL_RENAMES.get(skill, skill)
                if skill not in catalogue:
                    fail(f"{row['name']}: skill {skill!r} is not in the catalogue")
                proficiency = max(MIN_PROFICIENCY, min(MAX_PROFICIENCY, int(level)))
                agent_skills.append({"agent_id": agent_id, "skill": skill, "proficiency": proficiency})

    time_off = []
    with open(RAW / "time_off_raw.csv", newline="") as f:
        for i, row in enumerate(csv.DictReader(f), start=1):
            email = row["email"].strip().lower()
            if email not in id_by_email:
                fail(f"time off row {i}: unknown engineer {email}")
            agent_id = id_by_email[email]
            tz = tz_by_agent[agent_id]
            start_text, end_text = row["start"].strip(), row["end"].strip()
            if "T" in start_text:
                # issue 7: clock times are local time for that engineer, convert to UTC
                start_at = to_utc(datetime.fromisoformat(start_text), tz)
                end_at = to_utc(datetime.fromisoformat(end_text), tz)
            else:
                first, last = date.fromisoformat(start_text), date.fromisoformat(end_text)
                if last < first:
                    first, last = last, first                          # issue 6: end before start, read as swapped
                # issue 8: the end date is included, so end_at is the start of the next local day (exclusive)
                start_at = to_utc(datetime(first.year, first.month, first.day), tz)
                end_next = last + timedelta(days=1)
                end_at = to_utc(datetime(end_next.year, end_next.month, end_next.day), tz)
            if end_at <= start_at:
                fail(f"time off row {i}: end is not after start")
            time_off.append({
                "time_off_id": f"to_{i:02d}", "agent_id": agent_id,
                "start_at": iso(start_at), "end_at": iso(end_at), "note": row["note"],
            })

    def write(name, fields, rows):
        with open(SEED / name, "w", newline="") as f:
            w = csv.DictWriter(f, fieldnames=fields, lineterminator="\n")
            w.writeheader()
            w.writerows(rows)
        print(f"  {name}: {len(rows)} rows")

    print("Writing data/seed:")
    write("agents.csv", ["agent_id", "name", "email", "region", "timezone", "level",
                         "severities", "work_days", "work_start", "work_end"], agents)
    write("skills.csv", ["skill", "description"],
          [{"skill": s, "description": SKILL_DESCRIPTIONS[s]} for s in catalogue])
    write("agent_skills.csv", ["agent_id", "skill", "proficiency"], agent_skills)
    write("time_off.csv", ["time_off_id", "agent_id", "start_at", "end_at", "note"], time_off)


if __name__ == "__main__":
    main()
