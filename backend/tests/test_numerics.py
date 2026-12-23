"""Known-answer tests from blueprint section 13."""
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo
import numpy as np
import pytest
import shapely
from shapely.geometry import LineString, MultiPolygon, Polygon, box
from app.engine import segment_emissions
from app.models import balance as b, carbon_stock as cs, sequestration as sq, traffic_emission as te
from app.spatial import core as sp
from app.timeutil import PeriodError, hour_bins, iso, period

KL = ZoneInfo("Asia/Kuala_Lumpur")
A = pytest.approx


def test_clip_two_km_road_to_one_km():
    assert sp.clip_line(LineString([(0, 0), (2000, 0)]), box(500, -10, 1500, 10)).length == A(1000)


def test_clip_hole_multipart_and_touch():
    hole = Polygon(box(0, -100, 1000, 100).exterior.coords, [box(400, -50, 600, 50).exterior.coords])
    assert sp.clip_line(LineString([(0, 0), (1000, 0)]), hole).length == A(800)
    assert sp.clip_line(LineString([(0, 0), (1000, 0)]), MultiPolygon([box(0, -1, 100, 1), box(200, -1, 350, 1)])).length == A(250)
    assert sp.clip_line(LineString([(-100, 0), (0, 0)]), box(0, -10, 10, 10)) is None


def test_emission_known_answer():
    assert te.emission_kg(1, 100, 2, .2) == A(40)
    assert te.emission_kg(1, 100, 2, te.g_to_kg(200)) == A(40)


EF = {"speeds_kmh": [10, 50, 90], "categories": {"a": {"factors_kg_per_vkm": [.4, .2, .3], "constant_kg_per_vkm": .25}, "b": {"factors_kg_per_vkm": [1, .8, .9], "constant_kg_per_vkm": .85}}}
tr = lambda v, q: {"speed": np.array(v, float), "volume": np.array(q, float)}


def test_two_categories_and_interpolation():
    e, why = segment_emissions(2, tr([30], [[100], [10]]), np.array([1.0]), EF, ["a", "b"])
    assert e.sum() == A(2 * (100 * .3 + 10 * .9)) and why[0] == "ok"


def test_missing_inputs_are_not_zero():
    e, why = segment_emissions(1, tr([np.nan, 30, 5, 120, 0, np.nan], [[1, np.nan, 1, 1, 1, 0], [1, 1, 1, 1, 1, 0]]), np.ones(6), EF, ["a", "b"])
    assert list(why) == ["missing_speed", "missing_volume", "speed_outside_factor_range", "speed_outside_factor_range", "speed_outside_factor_range", "ok"]
    assert np.isnan(e[:, :5]).all() and e[:, 5].sum() == 0
    assert segment_emissions(1, tr([30], [[1]]), np.ones(1), EF, ["zz"])[1][0] == "missing_emission_factor"


def test_congestion_index():
    assert te.congestion_index(45, 90) == 50 and te.congestion_index(95, 90) == 0
    assert te.congestion_index(None, 90) is None and te.congestion_index(40, 0) is None
    assert te.delay_min(1, 30, 60) == A(1) and te.delay_min(1, 0, 60) is None


def test_period_semantics():
    a, e, _ = period(date(2026, 12, 14), date(2026, 12, 20))
    assert iso(a) == "2026-12-13T16:00:00Z" and iso(e) == "2026-12-20T16:00:00Z" and len(hour_bins(a, e)) == 168
    a, e, _ = period(date(2026, 12, 14), date(2026, 12, 14), start_hour=8, end_hour=9.5)
    assert [h for _, h in hour_bins(a, e)] == [1, .5]
    d1, d2 = (period(date(2026, 12, d), date(2026, 12, d)) for d in (14, 15))
    assert d1[1] == d2[0] and not {t for t, _ in hour_bins(*d1[:2])} & {t for t, _ in hour_bins(*d2[:2])}
    now = datetime(2026, 12, 20, 3, 30, tzinfo=timezone.utc)
    assert period(date(2026, 12, 20), date(2026, 12, 20), now=now)[1:] == (now, True)
    for bad in ((date(2026, 12, 2), date(2026, 12, 1)), (date(2027, 1, 1), date(2027, 1, 2)), (date(2020, 1, 1), date(2026, 1, 1))):
        with pytest.raises(PeriodError):
            period(*bad, now=now)


def test_profile_normalisation(store):
    p = store.profiles
    assert te.check_profile(p["day_multiplier"], p["hour_share"], p["vehicle_share"]) == []
    assert te.check_profile({"weekday": 1.2, "saturday": 1, "sunday": 1}, {"weekday": [1] * 24}, {"x": [.5, .4]})
    week = sum(te.aadt_flow(1000, p["day_multiplier"][d], h, 1) * n for d, n in (("weekday", 5), ("saturday", 1), ("sunday", 1)) for h in p["hour_share"][d])
    assert week == A(7000)


def test_agb_stock_and_nodata():
    cells = shapely.box(np.array([0, 100]), np.array([0, 0]), np.array([100, 200]), np.array([100, 100]))
    _, a, v, _ = sp.raster_pieces(cells, [100, np.nan], [0, 0], box(0, 0, 150, 50))
    ok = ~np.isnan(v)
    tc = cs.stock_from_agb(v[ok], a[ok], .47).sum()
    assert tc == A(23.5) and cs.co2_equivalent(tc) == A(86.1667, abs=1e-4) and a[~ok].sum() == A(.25)


def test_density_removal_balance():
    assert cs.stock_from_density(2, 30) == 60 and cs.annual_stock_change(100, 90, 2020, 2022) == -5
    a = datetime(2026, 3, 1, tzinfo=KL)
    y = sq.year_fraction(a, a + timedelta(days=7))
    assert sq.removal_tco2(10, 4, y) == A(.767123, abs=1e-6)
    assert sq.removal_tco2(10, 4 * 12 / 44, y, "tC/ha/yr") == A(.767123, abs=1e-6)
    assert sq.removal_tco2(10, None, y) is None
    assert sq.year_fraction(datetime(2027, 12, 31, tzinfo=KL), datetime(2028, 1, 2, tzinfo=KL)) == A(1 / 365 + 1 / 366)
    assert b.balance(5, 1) == 4 and b.balance(None, 1) is None and b.balance(5, None) is None
    assert b.matching_ratio(0, 1) is None and b.improvement_pct(0, -1) is None and b.improvement_pct(4, 3) == 25


def test_crs_geometry():
    from pyproj import Geod
    p = Polygon([(103.635, 1.55), (103.645, 1.55), (103.645, 1.56), (103.635, 1.56)])
    m = sp.to_m(p)
    assert abs(Geod(ellps="WGS84").geometry_area_perimeter(p)[0]) == A(m.area, rel=1e-3)   # UTM scale error < 0.1 %
    back = sp.to_ll(m)
    assert np.abs(np.array(back.exterior.coords) - np.array(p.exterior.coords)).max() < 1e-9


@pytest.mark.parametrize("gj", [
    {"type": "Point", "coordinates": [103, 1]}, {"type": "Polygon", "coordinates": []},
    {"type": "Polygon", "coordinates": [[[103.6, 1.5], [103.7, 1.6], [103.7, 1.5], [103.6, 1.6], [103.6, 1.5]]]},
    {"type": "Polygon", "coordinates": [[[1.55, 103.6], [1.56, 103.6], [1.56, 103.7], [1.55, 103.6]]]},
    {"type": "Polygon", "coordinates": [[[103.6, 1.5], [103.7, 1.5], [103.7, 1.6]]]},
    {"type": "Polygon", "coordinates": [[[103, 1], [104, 1], [104, 2], [103, 2], [103, 1]]]},
    {"type": "Polygon", "coordinates": [[["a", 1], [104, 1], [104, 2], [103, 1]]]}])
def test_bad_aoi(gj):
    with pytest.raises((sp.AoiError, ValueError)):
        sp.parse_aoi(gj)


def test_overlapping_parts_counted_once():
    r = lambda a, c: [[[103 + a, 1.55], [103 + c, 1.55], [103 + c, 1.56], [103 + a, 1.56], [103 + a, 1.55]]]
    g, notes = sp.parse_aoi({"type": "MultiPolygon", "coordinates": [r(.63, .64), r(.635, .645)]})
    whole, _ = sp.parse_aoi({"type": "Polygon", "coordinates": r(.63, .645)})
    assert g.area == A(whole.area, rel=1e-6) and notes
