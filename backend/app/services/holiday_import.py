"""Parse holiday files: CSV (date,name) or iCalendar (.ics VEVENTs)."""
from __future__ import annotations

import csv
import io
from datetime import date, datetime, timedelta
from typing import Optional

DATE_FORMATS = ("%Y-%m-%d", "%Y/%m/%d", "%d/%m/%Y", "%d.%m.%Y", "%Y%m%d")
MAX_EVENT_DAYS = 31


class ImportError_(ValueError):
    pass


def _parse_date(text: str) -> Optional[date]:
    text = (text or "").strip().strip('"')
    for fmt in DATE_FORMATS:
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    return None


def parse_csv(content: str) -> list[tuple[date, str]]:
    out: list[tuple[date, str]] = []
    reader = csv.reader(io.StringIO(content))
    for i, row in enumerate(reader):
        if not row or not any(c.strip() for c in row):
            continue
        d = _parse_date(row[0])
        if d is None:
            if i == 0:
                continue  # header
            raise ImportError_(f"Row {i + 1}: cannot parse date {row[0]!r}")
        name = (row[1].strip() if len(row) > 1 else "") or "Holiday"
        out.append((d, name))
    return out


def _ics_value_date(value: str) -> Optional[date]:
    v = value.strip()
    if "T" in v:
        v = v.split("T", 1)[0]
    try:
        return datetime.strptime(v[:8], "%Y%m%d").date()
    except ValueError:
        return None


def _unescape(text: str) -> str:
    return text.replace("\\n", " ").replace("\\N", " ").replace("\\,", ",").replace("\\;", ";").replace("\\\\", "\\").strip()


def parse_ics(content: str) -> list[tuple[date, str]]:
    # unfold continuation lines (RFC 5545 §3.1)
    lines: list[str] = []
    for raw in content.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        if raw.startswith((" ", "\t")) and lines:
            lines[-1] += raw[1:]
        else:
            lines.append(raw)
    out: list[tuple[date, str]] = []
    in_event = False
    cur: dict[str, str] = {}
    for line in lines:
        if line.upper() == "BEGIN:VEVENT":
            in_event, cur = True, {}
            continue
        if line.upper() == "END:VEVENT":
            in_event = False
            start = _ics_value_date(cur.get("DTSTART", ""))
            if start is None:
                continue
            end_excl = _ics_value_date(cur.get("DTEND", "")) if cur.get("DTEND") else None
            name = _unescape(cur.get("SUMMARY", "")) or "Holiday"
            days = 1
            if end_excl and end_excl > start:
                days = min((end_excl - start).days, MAX_EVENT_DAYS)
            for i in range(days):
                out.append((start + timedelta(days=i), name))
            continue
        if in_event and ":" in line:
            key, value = line.split(":", 1)
            key = key.split(";", 1)[0].upper()
            cur[key] = value
    if not out and "BEGIN:VCALENDAR" not in content.upper():
        raise ImportError_("Not a valid iCalendar file")
    return out


def parse_holiday_file(filename: str, data: bytes) -> list[tuple[date, str]]:
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = data.decode("latin-1")
    if (filename or "").lower().endswith(".ics") or text.lstrip().upper().startswith("BEGIN:VCALENDAR"):
        return parse_ics(text)
    return parse_csv(text)
