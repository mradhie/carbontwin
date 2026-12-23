"""Indicative balance (blueprint 6.6-6.7). Accepts fluxes only, never stock."""


def balance(e, s):
    return None if e is None or s is None else e - s


def matching_ratio(e, s):
    return None if e is None or s is None or e <= 0 else 100 * s / e


def improvement_pct(base, scen):
    return None if base is None or scen is None or base <= 0 else 100 * (base - scen) / base
