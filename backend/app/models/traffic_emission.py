"""Road-transport tailpipe CO2 (blueprint 6.1-6.3)."""
import numpy as np


def congestion_index(v, vff):
    if v is None or vff is None or vff <= 0 or v < 0:
        return None
    return min(100.0, 100 * max(0.0, 1 - v / vff))


def delay_min(length_km, v, vff):
    if not v or not vff or v <= 0 or vff <= 0:
        return None
    return max(0.0, 60 * length_km * (1 / v - 1 / vff))


def g_to_kg(x):
    return x / 1000


def interp_factor(speed, speeds, factors):
    """Linear interpolation inside the documented range; NaN outside it (no extrapolation)."""
    v = np.asarray(speed, float)
    out = np.interp(v, speeds, factors)
    return np.where((v >= speeds[0]) & (v <= speeds[-1]), out, np.nan)


def emission_kg(length_km, flow_veh_h, hours, factor_kg_vkm):
    return length_km * flow_veh_h * hours * factor_kg_vkm


def aadt_flow(aadt, day_multiplier, hour_share, vehicle_share):
    """Vehicles in a one-hour bin, equal to veh/h."""
    return aadt * day_multiplier * hour_share * vehicle_share


def check_profile(day_multiplier, hour_share, vehicle_share, tol=1e-6):
    e = []
    if abs((5 * day_multiplier["weekday"] + day_multiplier["saturday"] + day_multiplier["sunday"]) / 7 - 1) > tol:
        e.append("day multipliers must average 1 over a week")
    for d, h in hour_share.items():
        if len(h) != 24 or min(h) < 0 or abs(sum(h) - 1) > tol:
            e.append(f"hour shares for {d} must be 24 non-negative values summing to 1")
    for c, s in vehicle_share.items():
        if min(s) < 0 or abs(sum(s) - 1) > tol:
            e.append(f"vehicle shares for {c} must sum to 1")
    return e
