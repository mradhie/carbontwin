"""PostGIS store. Every query is scoped to one project, so demo and real data never mix."""
import json
from datetime import timedelta
from pathlib import Path
import numpy as np
import psycopg
import shapely
from psycopg.rows import dict_row
from pyproj import Transformer
from ..config import ROOT, settings
from ..spatial.core import METRIC, AoiError, to_ll, to_m
from ..timeutil import UTC

MAX_PIXELS = 250_000
HOUR = timedelta(hours=1)


class PostgisStore:
    def __init__(self, url, project):
        self.url, self.project = url, project
        self.data_status = "synthetic_demo" if project == "demo" else "imported"
        p = self._q("SELECT ST_AsBinary(coverage) g, vegetation_year FROM projects WHERE project=%s", project)
        if not p or p[0]["g"] is None:
            raise RuntimeError(f"Project '{project}' has no data yet. Import roads or load the demo first.")
        self.coverage = to_m(shapely.from_wkb(bytes(p[0]["g"])))
        self.manifest = {"project": project, "timezone": "Asia/Kuala_Lumpur", "vegetation_year": p[0]["vegetation_year"],
                         "coverage": json.loads(shapely.to_geojson(to_ll(self.coverage))), "datasets": self._datasets(), "traffic_dates": self._dates()}
        self.factors = self._factors()
        self.profiles = self._profiles()
        self.forecast = self._forecast()

    def _q(self, sql, *a):
        with psycopg.connect(self.url, row_factory=dict_row) as c:
            return c.execute(sql, a).fetchall()

    def _datasets(self):
        return self._q("SELECT type AS file, title, vintage, source_uri AS source, license, attribution, provenance, checksum AS sha256 FROM datasets WHERE project=%s ORDER BY type", self.project)

    def _dates(self):
        r = self._q("""SELECT min(d)::text a, max(d)::text b FROM (SELECT (interval_start_utc AT TIME ZONE 'Asia/Kuala_Lumpur')::date d FROM traffic_speed WHERE project=%s
                       UNION SELECT (interval_start_utc AT TIME ZONE 'Asia/Kuala_Lumpur')::date FROM traffic_counts WHERE project=%s) x""", self.project, self.project)[0]
        return [r["a"], r["b"]]

    def _factors(self):
        ef = self._q("SELECT * FROM emission_factors WHERE project=%s ORDER BY category, speed_kmh", self.project)
        cf = self._q("SELECT * FROM carbon_factors WHERE project=%s", self.project)
        cats, speeds = {}, sorted({r["speed_kmh"] for r in ef if r["speed_kmh"] is not None})
        for r in ef:
            d = cats.setdefault(r["category"], {"factors_kg_per_vkm": [], "constant_kg_per_vkm": None})
            if r["speed_kmh"] is None:
                d["constant_kg_per_vkm"] = r["factor_kgco2_per_vkm"]
            else:
                d["factors_kg_per_vkm"].append(r["factor_kgco2_per_vkm"])
        frac = next((r["carbon_fraction"] for r in cf if r["carbon_fraction"]), None)
        return {"provenance": self.data_status,
                "emission": {"version": ef[0]["version"] if ef else None, "source": ef[0]["source"] if ef else None, "speeds_kmh": speeds, "categories": cats,
                             "rel_low": min((r["rel_low"] for r in ef), default=1), "rel_high": max((r["rel_high"] for r in ef), default=1)},
                "carbon": {"version": cf[0]["version"] if cf else None, "carbon_fraction": dict(zip(("low", "value", "high"), frac)) if frac else None,
                           "removal_basis": cf[0]["basis"] if cf else "no factors imported",
                           "classes": {r["vegetation_class"]: {"woody": r["woody"], "density_tc_ha": r["density_tc_ha"], "rate_tco2_ha_yr": r["annual_rate_tco2_ha"]} for r in cf}}}

    def _profiles(self):
        rows = self._q("SELECT * FROM traffic_profiles WHERE project=%s ORDER BY road_class, day_type, hour_bin", self.project)
        cats = list(self.factors["emission"]["categories"])
        p = {"categories": cats, "aadt_by_class": {}, "day_multiplier": {}, "hour_share": {}, "vehicle_share": {}, "speed_fraction": {},
             "valid_from": "9999-01-01", "valid_to": "0001-01-01", "volume_rel_low": .7, "volume_rel_high": 1.3}
        for r in rows:
            c, d = r["road_class"], r["day_type"]
            p["aadt_by_class"][c] = r["aadt"]; p["day_multiplier"][d] = r["day_multiplier"]
            p["hour_share"].setdefault(d, [None] * 24)[r["hour_bin"]] = r["hour_share"]
            p["speed_fraction"].setdefault(c, {}).setdefault(d, [None] * 24)[r["hour_bin"]] = r["speed_fraction"] if r["speed_fraction"] is not None else float("nan")
            p["vehicle_share"][c] = [r["vehicle_share"].get(k, 0.0) for k in cats]
            p.update(valid_from=r["valid_from"].isoformat(), valid_to=r["valid_to"].isoformat(), volume_rel_low=r["rel_low"], volume_rel_high=r["rel_high"])
        return p

    def _forecast(self):
        f = ROOT / "artifacts/forecast.json"
        if self.project == "demo":
            from .demo_store import DEMO_DIR
            f = DEMO_DIR / "forecast.json"
        return json.loads(f.read_text()) if f.exists() else None

    def _features(self, table, cols, aoi):
        rows = self._q(f"SELECT {cols}, ST_AsBinary(geom) g FROM {table} WHERE project=%s AND ST_Intersects(geom, ST_GeomFromWKB(%s,4326))", self.project, shapely.to_wkb(to_ll(aoi)))
        return [{**{k: v for k, v in r.items() if k != "g"}, "geom": to_m(shapely.from_wkb(bytes(r["g"])))} for r in rows]

    def roads(self, aoi):
        return [r for r in self._features("road_segments", "segment_id, name, direction, road_class, free_flow_kmh, aadt, active", aoi) if r["active"]]

    def polygons(self, kind, aoi):
        assert kind in ("landuse", "vegetation")
        return self._features(kind, "class_code, planting_eligible" if kind == "landuse" else "class_code, vintage", aoi)

    @property
    def layers(self):
        fc = lambda sql: self._q(sql, self.project)[0]["j"]
        t = "SELECT jsonb_build_object('type','FeatureCollection','features',coalesce(jsonb_agg(ST_AsGeoJSON(x.*,'geom')::jsonb),'[]'::jsonb)) j FROM (SELECT {} geom FROM {} WHERE project=%s LIMIT 5000) x"
        return {"roads": fc(t.format("segment_id,name,direction,road_class,free_flow_kmh,", "road_segments")), "landuse": fc(t.format("class_code,planting_eligible,", "landuse")),
                "vegetation": fc(t.format("class_code,vintage,", "vegetation"))}

    def biomass(self, aoi):
        import rasterio
        from rasterio.windows import Window, from_bounds
        rows = self._q("SELECT * FROM raster_registry WHERE project=%s ORDER BY year DESC", self.project)
        agb = next((r for r in rows if r["layer_type"] == "agb"), None)
        if agb is None:
            return None
        se = next((r for r in rows if r["layer_type"] == "agb_se" and r["year"] == agb["year"]), None)
        base = Path(settings().raster_dir)
        base = (base if base.is_absolute() else ROOT / base).resolve()

        def read(rec, win=None):
            p = (base / rec["local_path"]).resolve()
            if not p.is_relative_to(base):
                raise RuntimeError("Raster path leaves the raster directory")
            with rasterio.open(p) as ds:
                if win is None:
                    f = Transformer.from_crs(METRIC, ds.crs, always_xy=True).transform
                    b = shapely.transform(shapely.segmentize(aoi, 100), f, interleaved=False).bounds
                    w = from_bounds(*b, ds.transform)
                    c0, r0 = max(0, int(np.floor(w.col_off)) - 1), max(0, int(np.floor(w.row_off)) - 1)
                    c1, r1 = min(ds.width, int(np.ceil(w.col_off + w.width)) + 1), min(ds.height, int(np.ceil(w.row_off + w.height)) + 1)
                    if c1 <= c0 or r1 <= r0:
                        return None
                    if (c1 - c0) * (r1 - r0) > MAX_PIXELS:
                        raise AoiError("AOI covers too many biomass pixels")
                    win = Window(c0, r0, c1 - c0, r1 - r0)
                v = ds.read(1, window=win, masked=True).astype(float).filled(np.nan)
                return v, win, ds.window_transform(win), ds.crs
        got = read(agb)
        if got is None:
            return None
        v, win, tf, crs = got
        s = read(se, win)[0] if se else np.zeros_like(v)
        r, c = (a.ravel() for a in np.meshgrid(np.arange(v.shape[0]), np.arange(v.shape[1]), indexing="ij"))
        # Native pixel footprints are projected as polygons, so no biomass is resampled.
        corner = np.stack([np.stack(tf * (c + dx, r + dy), axis=1) for dx, dy in ((0, 0), (1, 0), (1, 1), (0, 1), (0, 0))], axis=1)
        if crs.to_epsg() != METRIC:
            x, y = Transformer.from_crs(crs, METRIC, always_xy=True).transform(corner[..., 0], corner[..., 1])
            corner = np.stack([x, y], axis=-1)
        return {"cells": shapely.polygons(corner), "agb": v.ravel(), "se": s.ravel(), "year": agb["year"], "se_missing": se is None}

    def latest_bin(self, now=None):
        t = self._q("SELECT max(interval_start_utc) t FROM traffic_speed WHERE project=%s AND (%s::timestamptz IS NULL OR interval_start_utc <= %s)", self.project, now, now)[0]["t"]
        return t.astimezone(UTC).replace(minute=0, second=0, microsecond=0) if t else None

    def traffic(self, seg_ids, bins):
        n, cats = len(bins), self.profiles["categories"]
        out = {s: {"speed": np.full(n, np.nan), "volume": np.full((len(cats), n), np.nan), "provenance": "missing"} for s in seg_ids}
        if not seg_ids or not bins:
            return out, (1, 1)
        t0, t1 = bins[0][0], bins[-1][0] + HOUR
        args = (self.project, list(seg_ids), t1, t0)
        sp = self._q("""SELECT * FROM traffic_speed WHERE project=%s AND segment_id=ANY(%s) AND interval_start_utc<%s AND interval_end_utc>%s
                        AND coalesce(quality_flag,'ok')='ok' AND NOT coalesce(road_closure,false) ORDER BY interval_start_utc""", *args)
        ct = self._q("""SELECT * FROM traffic_counts WHERE project=%s AND segment_id=ANY(%s) AND interval_start_utc<%s AND interval_end_utc>%s""", *args)

        def covered(r):
            """Hour bins that the record covers fully; a snapshot (<1 h) stands for the hour it falls in."""
            a, b = r["interval_start_utc"], r["interval_end_utc"]
            i0 = (a - t0) / HOUR
            if b - a < HOUR:
                k = int(np.floor(i0)); return range(max(0, k), min(n, k + 1))
            return range(max(0, int(np.ceil(i0 - 1e-9))), min(n, int(np.floor((b - t0) / HOUR + 1e-9))))
        acc = {}
        for r in sp:
            for i in covered(r):
                acc.setdefault((r["segment_id"], i), []).append(r["speed_kmh"]); out[r["segment_id"]]["provenance"] = r["provenance"]
        for (s, i), v in acc.items():
            out[s]["speed"][i] = float(np.mean(v))
        cls = {r["segment_id"]: r["road_class"] for r in self._q("SELECT segment_id, road_class FROM road_segments WHERE project=%s AND segment_id=ANY(%s)", self.project, list(seg_ids))}
        tot = {}
        for r in ct:
            for i in covered(r):
                if r["category"] == "total":
                    tot[(r["segment_id"], i)] = r["flow_per_hr"]
                elif r["category"] in cats:
                    out[r["segment_id"]]["volume"][cats.index(r["category"]), i] = r["flow_per_hr"]
        for (s, i), q in tot.items():
            sh = self.profiles["vehicle_share"].get(cls.get(s))
            if sh and np.isnan(out[s]["volume"][:, i]).any():
                out[s]["volume"][:, i] = np.array(sh) * q
        return out, (min((r["rel_low"] for r in ct), default=1), max((r["rel_high"] for r in ct), default=1))

    def training_arrays(self):
        """Hourly arrays aligned so that index 0 is a local Monday 00:00 (UTC+8)."""
        segs = self._q("SELECT segment_id, road_class FROM road_segments WHERE project=%s AND active ORDER BY segment_id", self.project)
        r = self._q("SELECT min(interval_start_utc) a, max(interval_end_utc) b FROM traffic_speed WHERE project=%s", self.project)[0]
        if not r["a"]:
            raise SystemExit("No speed records")
        loc = r["a"].astimezone(UTC) + timedelta(hours=8)
        mon = (loc + timedelta(days=(-loc.weekday()) % 7 if (loc.hour, loc.weekday()) == (0, 0) else 7 - loc.weekday())).replace(hour=0, minute=0, second=0, microsecond=0)
        t0 = mon - timedelta(hours=8)
        H = int((r["b"] - t0) / HOUR) // 24 * 24
        if H <= 0:
            raise SystemExit("Less than one full week of speed records")
        tr, _ = self.traffic([s["segment_id"] for s in segs], [(t0 + i * HOUR, 1.0) for i in range(H)])
        return segs, t0, {"speed": np.array([tr[s["segment_id"]]["speed"] for s in segs]), "volume": np.array([tr[s["segment_id"]]["volume"].sum(axis=0) for s in segs])}

    def save_job(self, jid, req, res, chash):
        iv = res["interval"]
        with psycopg.connect(self.url) as c:
            c.execute("INSERT INTO aoi_jobs (job_id,project,aoi,local_date_start,local_date_end,timezone,utc_start,utc_end,mode,config_hash,status,result) VALUES (%s,%s,ST_SetSRID(ST_GeomFromGeoJSON(%s),4326),%s,%s,%s,%s,%s,%s,%s,'done',%s)",
                      (jid, self.project, json.dumps(req["aoi"]), req.get("start_date"), req.get("end_date"), iv["timezone"], iv["start_utc"], iv["end_utc"], req["traffic_mode"], chash, json.dumps(res)))
            for k, u in (("emissions", None), ("stock", "tC"), ("removal", None), ("balance", None)):
                m = res[k]
                c.execute("INSERT INTO aoi_results VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)", (jid, k, m["value"], u or m["unit"], m["status"],
                          res["coverage"]["fraction"] if k == "emissions" else m.get("coverage_fraction"), m["low"], m["high"], m.get("reason")))

    def load_job(self, jid):
        r = self._q("SELECT result FROM aoi_jobs WHERE job_id=%s AND project=%s", jid, self.project)
        return r[0]["result"] if r else None
