"""What-if projection for the same AOI and same-season period (blueprint 6.7, 9.2). Not a forecast.

Baseline = business as usual: demand growth only. Scenario = growth plus the user's measures.
Reduction and EV share phase in linearly to the horizon. Planting happens in year 0 and ramps to
maturity. Woody loss applies from year 1. Speeds are held at the baseline values."""
from ..models.balance import balance, improvement_pct

DEFAULTS = {"horizon_years": 10, "growth_pct": 2.0, "reduction_pct": 0.0, "ev_share_pct": 0.0, "added_ha": 0.0,
            "lost_ha": 0.0, "survival_pct": 80.0, "maturity_years": 20, "rate_level": "central"}
LIMITS = {"horizon_years": (1, 20), "growth_pct": (-10, 10), "reduction_pct": (0, 100), "ev_share_pct": (0, 100),
          "added_ha": (0, None), "lost_ha": (0, None), "survival_pct": (0, 100), "maturity_years": (1, 60)}
EV_CATS = ("car", "motorcycle")
PLANT_CLASS = "tree_canopy"


def traffic_factor(growth, years, reduction):
    return (1 + growth) ** years * (1 - reduction)


def project(result, settings, carbon):
    s = {**DEFAULTS, **{k: v for k, v in settings.items() if v is not None}}
    for k, (lo, hi) in LIMITS.items():
        if s[k] < lo or (hi is not None and s[k] > hi):
            raise ValueError(f"{k} is outside the allowed range")
    veg = result["vegetation"]
    if s["added_ha"] > veg["plantable_ha"] + 1e-9:
        raise ValueError(f"Added area is larger than the plantable area ({veg['plantable_ha']:.2f} ha)")
    if s["lost_ha"] > veg["woody_ha"] + 1e-9:
        raise ValueError(f"Lost area is larger than the woody area ({veg['woody_ha']:.2f} ha)")
    if result["emissions"]["unit"] != "tCO2/period":
        raise ValueError("Scenarios need a period analysis, not a current rate")
    lvl = {"low": 0, "central": 1, "high": 2}[s["rate_level"]]
    cl = carbon["classes"]
    woody = {c: a for c, a in veg["by_class_ha"].items() if cl.get(c, {}).get("woody")}
    wa = sum(woody.values())
    mean = lambda key: sum(a * cl[c][key][1] for c, a in woody.items()) / wa if wa else 0.0
    yf = result["removal"]["year_fraction"]
    cat, S0, C0, H = result["emissions"]["by_category"], result["removal"]["value"], result["stock"]["value"], s["horizon_years"]
    has_e = result["emissions"]["value"] is not None
    rows = []
    for y in range(H + 1):
        g, ph, ramp = (1 + s["growth_pct"] / 100) ** y, y / H, min(1.0, y / s["maturity_years"])
        red, ev = s["reduction_pct"] / 100 * ph, s["ev_share_pct"] / 100 * ph
        eb = sum(cat.values()) * g if has_e else None
        es = sum(v * (1 - ev if c in EV_CATS else 1) for c, v in cat.items()) * traffic_factor(s["growth_pct"] / 100, y, red) if has_e else None
        lost = s["lost_ha"] if y >= 1 else 0.0
        grown = s["added_ha"] * s["survival_pct"] / 100 * ramp
        ds = (grown * cl[PLANT_CLASS]["rate_tco2_ha_yr"][lvl] - lost * mean("rate_tco2_ha_yr")) * yf
        dc = grown * cl[PLANT_CLASS]["density_tc_ha"][lvl] - lost * mean("density_tc_ha")
        ss = None if S0 is None else S0 + ds
        rows.append({"year": y, "baseline_co2_t": eb, "scenario_co2_t": es, "baseline_removal_t": S0, "scenario_removal_t": ss,
                     "baseline_stock_tc": C0, "scenario_stock_tc": None if C0 is None else max(0.0, C0 + dc),
                     "baseline_balance_t": balance(eb, S0), "scenario_balance_t": balance(es, ss)})
    z = rows[-1]
    d = lambda a, b: None if a is None or b is None else a - b
    return {"kind": "scenario_projection", "settings": s, "years": rows, "at_horizon": {
        "avoided_co2_t": d(z["baseline_co2_t"], z["scenario_co2_t"]), "additional_removal_t": d(z["scenario_removal_t"], z["baseline_removal_t"]),
        "balance_improvement_t": d(z["baseline_balance_t"], z["scenario_balance_t"]),
        "balance_improvement_pct": improvement_pct(z["baseline_balance_t"], z["scenario_balance_t"])},
        "assumptions": ["Baseline is demand growth only, for the same season and length of period.", "Speeds stay at the baseline values; no speed-flow model is applied.",
                        "Electric cars and motorcycles count as zero tailpipe CO2. Electricity generation is not included.",
                        "New planting ramps linearly to maturity after survival losses.", "Standing stock is reported separately and never subtracted from emissions."]}
