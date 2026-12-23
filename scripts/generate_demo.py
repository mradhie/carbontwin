"""Deterministic SYNTHETIC demo dataset. No value here is an observation of Johor.

python scripts/generate_demo.py --seed 2027
"""
import argparse, hashlib, json, math
from pathlib import Path
import _bootstrap  # noqa: F401
import numpy as np
from pyproj import Transformer
from shapely.geometry import Polygon, box
from shapely import transform
from shapely.ops import unary_union

OUT = Path(__file__).resolve().parents[1] / "frontend/public/demo"
FWD = Transformer.from_crs(4326, 32648, always_xy=True).transform
LON0, LAT0, LON1, LAT1 = 103.630, 1.545, 103.650, 1.565
START_UTC = "2026-09-27T16:00:00Z"  # Monday 2026-09-28 00:00 in Kuala Lumpur
DAYS = 84                            # through Sunday 2026-12-20
CATS = ["car", "motorcycle", "van", "truck", "bus"]
TAG = {"provenance": "synthetic_demo"}


def fc(features):
    return {"type": "FeatureCollection", "features": features}


def feat(geom, **props):
    return {"type": "Feature", "geometry": geom, "properties": {**props, **TAG}}


def poly(pts):
    return {"type": "Polygon", "coordinates": [[list(p) for p in pts] + [list(pts[0])]]}


def rect(a, b, c, d):
    a, c = 103 + a / 1000, 103 + c / 1000
    b, d = 1 + b / 1000, 1 + d / 1000
    r = lambda x: round(x, 6)
    return poly([(r(a), r(b)), (r(c), r(b)), (r(c), r(d)), (r(a), r(d))])


def roads():
    P = lambda x, y: (103 + x / 1000, 1 + y / 1000)
    links = [
        ("R01", "Demo Expressway West", "motorway", 90, [P(630, 555.2), P(635, 555.4), P(640, 555)]),
        ("R02", "Demo Expressway East", "motorway", 90, [P(640, 555), P(645, 554.6), P(650, 555.1)]),
        ("R03", "Demo Arterial South", "primary", 70, [P(640, 545), P(640.3, 550), P(640, 555)]),
        ("R04", "Demo Arterial North", "primary", 70, [P(640, 555), P(639.8, 560)]),
        ("R05", "Demo Arterial Far North", "primary", 70, [P(639.8, 560), P(640, 565)]),
        ("R06", "Demo Collector West", "secondary", 50, [P(630, 560), P(635, 560.3), P(639.8, 560)]),
        ("R07", "Demo Collector East", "secondary", 50, [P(639.8, 560), P(645, 559.8), P(650, 560.4)]),
        ("R08", "Demo Industrial Road", "secondary", 50, [P(630, 550), P(635, 549.8), P(640.3, 550)]),
        ("R09", "Demo Housing Street", "residential", 40, [P(634, 556), P(634, 564)]),
        ("R10", "Demo Park Lane", "residential", 40, [P(646, 555.5), P(646.3, 560)]),
    ]
    out = []
    for lid, name, cls, ff, pts in links:
        for d, seq in (("F", pts), ("B", pts[::-1])):
            # Separate carriageways: offset each direction ~8 m to its left (Malaysia drives left).
            xy = np.array([FWD(*p) for p in seq])
            v = xy[-1] - xy[0]
            n = np.array([-v[1], v[0]]) / np.hypot(*v) * 8
            inv = Transformer.from_crs(32648, 4326, always_xy=True).transform
            coords = [[round(c, 7) for c in inv(*(p + n))] for p in xy]
            out.append(feat({"type": "LineString", "coordinates": coords}, segment_id=f"{lid}{d}", name=name,
                            direction=d, road_class=cls, free_flow_kmh=ff))
    return out


def landuse():
    rows = [("residential", (630, 555, 638, 565)), ("commercial", (638, 555, 643, 565)),
            ("open_space", (643, 557, 650, 565)), ("institutional", (643, 555, 650, 557)),
            ("industrial", (630, 545, 637, 555)), ("vacant", (637, 545, 642, 555)),
            ("conservation", (642, 545, 650, 551)), ("water", (642, 551, 650, 555))]
    return [feat(rect(*r), landuse_id=f"LU{i+1:02d}", class_code=c, planting_eligible=c in ("open_space", "vacant"))
            for i, (c, r) in enumerate(rows)]


def vegetation():
    P = lambda *a: [(103 + x / 1000, 1 + y / 1000) for x, y in a]
    rows = [("tree_canopy", P((643.8, 560.8), (648, 560.6), (649.4, 562.6), (647, 564.6), (644, 563.8))),
            ("tree_canopy", P((630.6, 561), (633.2, 561), (633.4, 564.2), (630.8, 564.4))),
            ("mangrove", P((642.6, 545.4), (649.6, 545.4), (649.4, 550.4), (645, 550.7), (642.8, 549.4))),
            ("grass", P((637.4, 546), (639.4, 546), (639.4, 549), (637.4, 549))),
            ("grass", P((643.8, 557.4), (645.6, 557.4), (645.6, 559.4), (643.8, 559.4))),
            ("unclassified_vegetation", P((647, 555.4), (649, 555.4), (649, 556.4), (647, 556.4)))]
    return [feat(poly([(round(x, 6), round(y, 6)) for x, y in p]), veg_id=f"V{i+1:02d}", class_code=c)
            for i, (c, p) in enumerate(rows)]


def raster(veg, rng):
    b = transform(box(LON0, LAT0, LON1, LAT1), FWD, interleaved=False).bounds
    px = 100
    x0, y1 = math.floor(b[0] / px) * px, math.ceil(b[3] / px) * px
    nx, ny = math.ceil((b[2] - x0) / px), math.ceil((y1 - b[1]) / px)
    woody = {c: unary_union([transform(Polygon(f["geometry"]["coordinates"][0]), FWD, interleaved=False) for f in veg
                             if f["properties"]["class_code"] == c]) for c in ("tree_canopy", "mangrove")}
    agb, se = [], []
    for r in range(ny):
        for c in range(nx):
            cell = box(x0 + c * px, y1 - (r + 1) * px, x0 + (c + 1) * px, y1 - r * px)
            d = sum(m * cell.intersection(woody[k]).area / px**2 for k, m in (("tree_canopy", 170), ("mangrove", 140)))
            v = round(max(0.0, d * (1 + rng.normal(0, .08))), 1)
            if (r, c) in ((4, 16), (4, 17), (19, 15)):
                agb.append(None); se.append(None)
            else:
                agb.append(v); se.append(round(v * .3, 1))
    return {**TAG, "crs": "EPSG:32648", "origin_x": x0, "origin_y": y1, "pixel_m": px, "nx": nx, "ny": ny,
            "units": "Mg dry biomass/ha of total pixel area", "year": 2024, "nodata": None, "agb": agb, "agb_se": se}


def profiles():
    def norm(a):
        a = np.array(a, float); return a / a.sum()
    h = np.arange(24)
    g = lambda m, s, w: w * np.exp(-((h - m) ** 2) / (2 * s * s))
    wk = norm(.12 + g(8, 1.4, 1.0) + g(13, 2.5, .55) + g(18, 1.7, 1.1))
    we = norm(.12 + g(12, 3, .8) + g(19, 2.6, .75))
    day = {"weekday": 1.06, "saturday": .94, "sunday": .76}
    k = (5 * day["weekday"] + day["saturday"] + day["sunday"]) / 7
    shares = {"motorway": [.66, .14, .08, .10, .02], "primary": [.62, .22, .08, .05, .03],
              "secondary": [.60, .27, .08, .03, .02], "residential": [.62, .33, .04, .005, .005]}
    aadt = {"motorway": 38000, "primary": 19000, "secondary": 7500, "residential": 1500}
    cap = {"motorway": 4000, "primary": 2000, "secondary": 900, "residential": 400}
    hs = {"weekday": wk, "saturday": we, "sunday": we}
    dm = {d: v / k for d, v in day.items()}
    sf = {c: {d: [round(1 / (1 + .5 * (aadt[c] * dm[d] * hs[d][i] / cap[c]) ** 4), 4) for i in range(24)] for d in hs} for c in aadt}
    return {**TAG, "valid_from": "2026-01-01", "valid_to": "2026-12-31", "categories": CATS,
            "aadt_scope": "one direction", "aadt_by_class": aadt, "day_multiplier": dm,
            "hour_share": {d: [float(x) for x in v] for d, v in hs.items()}, "vehicle_share": shares,
            "speed_fraction": sf, "volume_rel_low": .7, "volume_rel_high": 1.3}, cap


def traffic(segs, prof, cap, rng):
    H = DAYS * 24
    out = {}
    drift = np.exp(np.cumsum(rng.normal(0, .02, DAYS)) * .5)
    for f in segs:
        p = f["properties"]; c = p["road_class"]
        tidal = 1.12 if p["direction"] == "F" else .88
        sp, vol = [], []
        e = 0.0
        for i in range(H):
            d, hr = i // 24, i % 24
            dt = "saturday" if d % 7 == 5 else "sunday" if d % 7 == 6 else "weekday"
            e = .6 * e + rng.normal(0, .06)
            am = tidal if hr < 12 else 2 - tidal
            q = prof["aadt_by_class"][c] * prof["day_multiplier"][dt] * prof["hour_share"][dt][hr] * am * drift[d] * math.exp(e)
            v = p["free_flow_kmh"] / (1 + .5 * (q / cap[c]) ** 4) * (1 + rng.normal(0, .03))
            vol.append(int(round(q))); sp.append(round(float(min(max(v, 6), p["free_flow_kmh"] * 1.05)), 1))
        out[p["segment_id"]] = {"speed": sp, "volume": vol}
    # Deliberate gaps so that partial coverage is visible in the demo.
    gap = lambda day, a, b: range(day * 24 + a, day * 24 + b)
    for i in gap(79, 6, 15):            # 2026-12-16 06:00-15:00
        out["R03F"]["speed"][i] = out["R03F"]["volume"][i] = None
    for i in gap(80, 0, 24):            # 2026-12-17
        out["R07B"]["speed"][i] = None
    out["R10B"]["volume"] = None         # speed sensor only: no counts at all
    out["R10F"] = None                   # road without any traffic source
    return {**TAG, "start_utc": START_UTC, "step_hours": 1, "hours": H, "volume_kind": "total directional count per hour",
            "volume_rel_low": .9, "volume_rel_high": 1.1, "segments": out}


def factors():
    sp = [5, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110]
    co = {"car": (.075, 1.5, 6e-6), "motorcycle": (.035, .5, 3e-6), "van": (.11, 2.0, 9e-6),
          "truck": (.42, 5.5, 2.2e-5), "bus": (.50, 7.0, 2.2e-5)}
    ef = {k: {"factors_kg_per_vkm": [round(a + b / v + c * v * v, 5) for v in sp],
              "constant_kg_per_vkm": round(a + b / 40 + c * 1600, 5)} for k, (a, b, c) in co.items()}
    return {**TAG, "warning": "Synthetic test coefficients. Not COPERT, IPCC or Malaysian values. Do not reuse.",
            "emission": {"version": "synthetic-1", "speeds_kmh": sp, "interpolation": "linear", "rel_low": .8, "rel_high": 1.25,
                         "categories": ef},
            "carbon": {"version": "synthetic-1", "carbon_fraction": {"value": .47, "low": .45, "high": .49},
                       "removal_basis": "assumed net annual rate",
                       "classes": {
                           "tree_canopy": {"woody": True, "density_tc_ha": [60, 80, 100], "rate_tco2_ha_yr": [5, 9, 13]},
                           "mangrove": {"woody": True, "density_tc_ha": [45, 65, 85], "rate_tco2_ha_yr": [6, 10, 15]},
                           "grass": {"woody": False, "density_tc_ha": None, "rate_tco2_ha_yr": None},
                           "unclassified_vegetation": {"woody": None, "density_tc_ha": None, "rate_tco2_ha_yr": None}}}}


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--seed", type=int, default=2027)
    seed = ap.parse_args().seed
    rng = np.random.default_rng(seed)
    OUT.mkdir(parents=True, exist_ok=True)
    rd, lu, vg = roads(), landuse(), vegetation()
    prof, cap = profiles()
    files = {"roads.geojson": fc(rd), "landuse.geojson": fc(lu), "vegetation.geojson": fc(vg), "agb.json": raster(vg, rng),
             "profiles.json": prof, "traffic.json": traffic(rd, prof, cap, rng), "factors.json": factors()}
    meta = {"roads.geojson": ("Synthetic directed roads", "2026"), "landuse.geojson": ("Synthetic land use", "2025"),
            "vegetation.geojson": ("Synthetic vegetation classes", "2025"), "agb.json": ("Synthetic biomass grid", "2024"),
            "profiles.json": ("Synthetic AADT and hourly profiles", "2026"), "traffic.json": ("Synthetic hourly speed and counts", "2026-09-28 to 2026-12-20"),
            "factors.json": ("Synthetic emission and carbon coefficients", "synthetic-1")}
    ds = []
    for n, o in files.items():
        raw = json.dumps(o, separators=(",", ":")).encode()
        (OUT / n).write_bytes(raw)
        ds.append({"file": n, "title": meta[n][0], "vintage": meta[n][1], "source": "scripts/generate_demo.py", "license": "Project demo data",
                   "provenance": "synthetic_demo", "sha256": hashlib.sha256(raw).hexdigest()})
    m = {"project": "demo", "provenance": "synthetic_demo", "seed": seed, "timezone": "Asia/Kuala_Lumpur",
         "coverage": rect(630, 545, 650, 565), "metric_crs": "EPSG:32648", "vegetation_year": 2025,
         "traffic_dates": ["2026-09-28", "2026-12-20"], "datasets": ds,
         "notice": "All demo data are synthetic. They do not describe real traffic, vegetation or emissions in Johor."}
    (OUT / "manifest.json").write_text(json.dumps(m, indent=1))
    print("wrote", OUT, {n: (OUT / n).stat().st_size for n in files})


if __name__ == "__main__":
    main()
