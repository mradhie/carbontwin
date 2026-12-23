"""Modelled period removal from an annual rate (blueprint 6.5)."""
import calendar
from datetime import datetime
from .carbon_stock import C_TO_CO2


def year_fraction(start: datetime, end: datetime) -> float:
    """Sum of days/365 or days/366, split at local calendar years."""
    t, s = 0.0, start
    while s < end:
        e = min(end, s.replace(year=s.year + 1, month=1, day=1, hour=0, minute=0, second=0, microsecond=0))
        t += (e - s).total_seconds() / 86400 / (366 if calendar.isleap(s.year) else 365)
        s = e
    return t


def removal_tco2(area_ha, rate, years, rate_unit="tCO2/ha/yr"):
    if rate is None:
        return None
    if rate_unit == "tC/ha/yr":
        rate = rate * C_TO_CO2
    elif rate_unit != "tCO2/ha/yr":
        raise ValueError("unknown rate unit")
    return area_ha * rate * years
