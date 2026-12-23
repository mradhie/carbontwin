import copy
from datetime import datetime, timezone
import pytest
from app.engine import analyse
from app.scenarios.projection import project
from app.spatial.core import AoiError
from conftest import NOW

A = pytest.approx


def run(store, req, **k):
    return analyse(store, {**req, **k}, NOW)


def test_independent_recalculation(store, req):
    """Rebuild one road-hour by hand from the raw demo files."""
    r = run(store, req, start_date="2026-12-14", end_date="2026-12-14", start_hour=8, end_hour=9)
    s = next(x for x in r["segments"] if x["segment_id"] == "R01F")
    i = 77 * 24 + 8
    d = store._t["segments"]["R01F"]; ef = store.factors["emission"]; v, q = d["speed"][i], d["volume"][i]
    sp = ef["speeds_kmh"]; k = max(j for j in range(len(sp) - 1) if sp[j] <= v)
    w = (v - sp[k]) / (sp[k + 1] - sp[k])
    kg = 0
    for c, share in zip(store.profiles["categories"], store.profiles["vehicle_share"]["motorway"]):
        f = ef["categories"][c]["factors_kg_per_vkm"]
        kg += s["length_km"] * q * share * (f[k] + w * (f[k + 1] - f[k]))
    assert s["co2_t"] == A(kg / 1000)


@pytest.mark.parametrize("grid", [250, 500, 1000])
def test_conservation(store, req, grid):
    r = run(store, req, grid_m=grid)
    E = r["emissions"]["value"]
    for parts in (r["emissions"]["by_category"].values(), r["emissions"]["by_class"].values(), [s["co2_t"] or 0 for s in r["segments"]],
                  [x["co2_t"] or 0 for x in r["emissions"]["series"]], [g["co2_t"] for g in r["grid"]]):
        assert sum(parts) == A(E, rel=1e-9)
    assert sum(g["stock_tc"] or 0 for g in r["grid"]) == A(r["stock"]["value"], rel=1e-9)
    assert sum(g["area_ha"] for g in r["grid"]) == A(r["aoi"]["area_ha"], rel=1e-9)
    assert sum(r["vegetation"]["landuse_ha"].values()) + r["vegetation"]["landuse_unmapped_ha"] == A(r["aoi"]["area_ha"], rel=1e-6)


def test_days_add_up(store, req):
    days = [run(store, req, start_date=f"2026-12-{d}", end_date=f"2026-12-{d}", grid_m=None)["emissions"]["value"] for d in range(14, 21)]
    assert sum(days) == A(run(store, req)["emissions"]["value"], rel=1e-9)


def test_half_hour(store, req):
    f = lambda e: run(store, req, start_date="2026-12-14", end_date="2026-12-14", start_hour=8, end_hour=e, grid_m=None)["emissions"]["value"]
    assert f(8.5) == A(f(9) / 2)


def test_gaps_are_reported(store, req):
    r = run(store, req)
    assert r["emissions"]["status"] == "partial" and r["coverage"]["fraction"] < 1 and set(r["coverage"]["gaps_km_h"]) == {"missing_speed", "missing_volume"}
    assert next(s for s in r["segments"] if s["segment_id"] == "R07B")["covered_fraction"] == A(6 / 7)


def test_no_history_is_not_invented(store, req):
    r = run(store, req, start_date="2026-08-01", end_date="2026-08-02")
    assert r["emissions"]["value"] is None and r["balance"]["value"] is None and r["emissions"]["status"] == "unavailable"
    p = run(store, req, start_date="2026-08-01", end_date="2026-08-02", traffic_mode="estimated_profile")
    assert p["emissions"]["value"] > 0 and {s["provenance"] for s in p["segments"]} == {"modelled_profile"}


def test_current_is_a_rate(store, req):
    r = run(store, req, traffic_mode="current")
    assert r["emissions"]["unit"] == "tCO2/h" and r["balance"]["value"] is None and r["removal"]["value"] is None and r["interval"]["hours"] == 1


def test_forecast_mode(store, req):
    r = run(store, req, traffic_mode="forecast", start_date="2026-12-21", end_date="2026-12-23")
    assert {s["provenance"] for s in r["segments"]} == {"synthetic_pipeline_test"} and r["emissions"]["value"] > 0
    with pytest.raises(ValueError):
        run(store, req, traffic_mode="forecast", start_date="2027-02-01", end_date="2027-02-01")


def test_outside_and_partial_extent(store, req):
    sq = lambda a, c: {"type": "Polygon", "coordinates": [[[a, 1.55], [c, 1.55], [c, 1.56], [a, 1.56], [a, 1.55]]]}
    with pytest.raises(AoiError):
        run(store, req, aoi=sq(103.7, 103.71))
    r = run(store, req, aoi=sq(103.645, 103.655))
    assert r["aoi"]["inside_coverage_fraction"] == A(.5, abs=.01) and any("inside the available data" in n for n in r["notes"])


def test_stock_is_not_in_balance(store, req):
    a, b = run(store, req), run(store, req, stock_method="none")
    assert a["balance"]["value"] == b["balance"]["value"] == A(a["emissions"]["value"] - a["removal"]["value"])
    c = run(store, req, stock_method="class_density")
    assert c["stock"]["value"] == A(c["stock"]["class_density_comparison"]["value"])


def test_no_removal_rate_gives_na(store, req):
    st = copy.copy(store); st.factors = copy.deepcopy(store.factors)
    for c in st.factors["carbon"]["classes"].values():
        c["rate_tco2_ha_yr"] = None
    r = run(st, req)
    assert r["removal"]["value"] is None and r["balance"]["value"] is None and r["balance"]["reason"]


def test_sensitivity_direction(store, req):
    r = run(store, req)
    for k in ("emissions", "stock", "removal", "balance"):
        assert r[k]["low"] < r[k]["value"] < r[k]["high"]


def test_scenarios(store, req):
    aoi = {"type": "Polygon", "coordinates": [[[103.63, 1.545], [103.65, 1.545], [103.65, 1.565], [103.63, 1.565], [103.63, 1.545]]]}
    r, cb = run(store, req, aoi=aoi), store.factors["carbon"]
    E = r["emissions"]["value"]
    z = project(r, {"horizon_years": 10, "growth_pct": 2}, cb)
    assert z["years"][-1]["baseline_co2_t"] == A(E * 1.02**10) and z["at_horizon"]["avoided_co2_t"] == A(0) and z["years"][0]["scenario_co2_t"] == A(E)
    z = project(r, {"growth_pct": 0, "reduction_pct": 25}, cb)["at_horizon"]
    assert z["avoided_co2_t"] == A(.25 * E) and z["balance_improvement_t"] == A(.25 * E)
    z = project(r, {"growth_pct": 0, "ev_share_pct": 100}, cb)["at_horizon"]
    assert z["avoided_co2_t"] == A(r["emissions"]["by_category"]["car"] + r["emissions"]["by_category"]["motorcycle"])
    z = project(r, {"growth_pct": 0, "added_ha": 5, "survival_pct": 50, "maturity_years": 20, "horizon_years": 10}, cb)
    assert z["at_horizon"]["additional_removal_t"] == A(5 * .5 * .5 * 9 * r["removal"]["year_fraction"])
    assert z["years"][-1]["scenario_stock_tc"] - r["stock"]["value"] == A(5 * .5 * .5 * 80)
    assert project(r, {"lost_ha": 1}, cb)["at_horizon"]["additional_removal_t"] < 0
    for bad in ({"added_ha": 1e4}, {"lost_ha": 1e4}, {"reduction_pct": 120}, {"horizon_years": 30}):
        with pytest.raises(ValueError):
            project(r, bad, cb)
