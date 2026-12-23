"""Local calendar dates to half-open UTC intervals."""
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

UTC = timezone.utc


class PeriodError(ValueError):
    pass


def iso(t):
    return t.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_utc(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00")).astimezone(UTC)


def period(start: date, end: date, tz="Asia/Kuala_Lumpur", start_hour=0.0, end_hour=24.0, now=None, max_days=92, future=False):
    """[start 00:00 + start_hour, end 00:00 + end_hour). The end date is inclusive (end_hour=24)."""
    if end < start:
        raise PeriodError("End date is before start date")
    if (end - start).days + 1 > max_days:
        raise PeriodError(f"Period is longer than {max_days} days")
    if not (0 <= start_hour < 24 and 0 < end_hour <= 24):
        raise PeriodError("Hours must be within 0-24")
    z = ZoneInfo(tz)
    a = (datetime(start.year, start.month, start.day, tzinfo=z).astimezone(UTC) + timedelta(hours=start_hour))
    b = (datetime(end.year, end.month, end.day, tzinfo=z).astimezone(UTC) + timedelta(hours=end_hour))
    if b <= a:
        raise PeriodError("End time must be after start time")
    truncated = False
    if now is not None and not future:
        if a >= now:
            raise PeriodError("Period is in the future. Use forecast or scenario mode.")
        if b > now:
            b, truncated = now, True
    return a, b, truncated


def hour_bins(a, b):
    """[(bin start UTC, overlap hours)] over the interval."""
    t = a.replace(minute=0, second=0, microsecond=0)
    out = []
    while t < b:
        e = t + timedelta(hours=1)
        out.append((t, (min(e, b) - max(t, a)).total_seconds() / 3600))
        t = e
    return out


def day_type(local):
    return {5: "saturday", 6: "sunday"}.get(local.weekday(), "weekday")
