"""File-based store for the synthetic demo. Same interface as PostgisStore."""
import json
from datetime import timedelta
from pathlib import Path
import numpy as np
import shapely
from shapely.geometry import shape
from ..spatial.core import to_m
from ..timeutil import parse_utc

DEMO_DIR = Path(__file__).resolve().parents[3] / "frontend/public/demo"


def raster_cells(r):
    c, w = np.meshgrid(np.arange(r["nx"]), np.arange(r["ny"]))
    x = r["origin_x"] + c.ravel() * r["pixel_m"]
    y = r["origin_y"] - w.ravel() * r["pixel_m"]
    return shapely.box(x, y - r["pixel_m"], x + r["pixel_m"], y)


class DemoStore:
    project = "demo"
    data_status = "synthetic_demo"

    def __init__(self, path=DEMO_DIR):
        rd = lambda n: json.loads((Path(path) / n).read_text())
        self.manifest = rd("manifest.json")
        self.factors, self.profiles = rd("factors.json"), rd("profiles.json")
        self._t, self._agb = rd("traffic.json"), rd("agb.json")
        self.layers = {n: rd(f"{n}.geojson") for n in ("roads", "landuse", "vegetation")}
        self._roads = [{**f["properties"], "geom": to_m(shape(f["geometry"]))} for f in self.layers["roads"]["features"]]
        self._polys = {n: [{**f["properties"], "geom": to_m(shape(f["geometry"]))} for f in self.layers[n]["features"]] for n in ("landuse", "vegetation")}
        self.coverage = to_m(shape(self.manifest["coverage"]))
        self.t0 = parse_utc(self._t["start_utc"])
        fp = Path(path) / "forecast.json"
        self.forecast = json.loads(fp.read_text()) if fp.exists() else None

    def roads(self, aoi):
        return [r for r in self._roads if r["geom"].intersects(aoi)]

    def polygons(self, kind, aoi):
        return [r for r in self._polys[kind] if r["geom"].intersects(aoi)]

    def biomass(self, aoi):
        r = self._agb
        f = lambda k: np.array([np.nan if v is None else v for v in r[k]], float)
        return {"cells": raster_cells(r), "agb": f("agb"), "se": f("agb_se"), "year": r["year"], "provenance": r["provenance"]}

    def latest_bin(self, now=None):
        last = self.t0 + timedelta(hours=self._t["hours"] - 1)
        return last if now is None or last < now else None

    def traffic(self, seg_ids, bins):
        """{segment: {speed: array, volume: array(categories, bins), provenance}}; NaN = missing."""
        cats = self.profiles["categories"]
        cls = {r["segment_id"]: r["road_class"] for r in self._roads}
        idx = [int((t - self.t0).total_seconds() // 3600) for t, _ in bins]
        pick = lambda a: np.array([np.nan if a is None or i < 0 or i >= len(a) or a[i] is None else a[i] for i in idx], float)
        out = {}
        for s in seg_ids:
            d = self._t["segments"].get(s) or {"speed": None, "volume": None}
            tot = pick(d["volume"])
            sh = np.array(self.profiles["vehicle_share"][cls[s]])
            out[s] = {"speed": pick(d["speed"]), "volume": sh[:, None] * tot[None, :], "provenance": "synthetic_demo"}
        assert len(cats) == len(sh) if seg_ids else True
        return out, (self._t["volume_rel_low"], self._t["volume_rel_high"])
