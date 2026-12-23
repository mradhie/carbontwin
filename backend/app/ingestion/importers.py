"""Local/admin imports into PostGIS. Files are validated first and rejected with a reason; nothing is repaired silently."""
import hashlib
import json
import zipfile
from pathlib import Path
import numpy as np
import pandas as pd
import psycopg
import shapely
from shapely.geometry import MultiLineString, MultiPolygon
from ..config import ROOT, settings
from ..models.traffic_emission import check_profile
from ..spatial.core import lines_only, to_ll, to_m

MAX_BYTES, MAX_UNZIPPED = 500 * 2**20, 2 * 2**30


class ImportError_(ValueError):
    pass


def sha(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for b in iter(lambda: f.read(2**20), b""):
            h.update(b)
    return h.hexdigest()


def check_file(p):
    p = Path(p)
    if not p.is_file():
        raise ImportError_(f"File not found: {p}")
    if p.stat().st_size > MAX_BYTES:
        raise ImportError_("File is larger than 500 MB")
    if p.suffix.lower() == ".zip":
        with zipfile.ZipFile(p) as z:
            if sum(i.file_size for i in z.infolist()) > MAX_UNZIPPED:
                raise ImportError_("Unzipped content is larger than 2 GB")
            if any(i.filename.startswith(("/", "\\")) or ".." in Path(i.filename).parts or ":" in i.filename for i in z.infolist()):
                raise ImportError_("Archive has unsafe paths")
    return p


def read_vector(p, kinds):
    import geopandas as gpd
    g = gpd.read_file(check_file(p))
    if g.crs is None:
        raise ImportError_("The file has no CRS. Assign the correct CRS first.")
    bad = g.geometry.isna() | g.geometry.is_empty | ~g.geometry.is_valid
    if bad.any():
        raise ImportError_(f"{int(bad.sum())} features have empty or invalid geometry, first at row {int(np.flatnonzero(bad)[0])}")
    if not set(g.geom_type) <= set(kinds):
        raise ImportError_(f"Expected {kinds}, found {sorted(set(g.geom_type))}")
    g = g.to_crs(4326)
    b = g.total_bounds
    if not (102 <= b[0] and b[2] <= 105 and 0 <= b[1] and b[3] <= 4):
        raise ImportError_(f"Data fall outside the supported Johor region: {b.tolist()}")
    return g


def need(df, cols):
    m = [c for c in cols if c not in df.columns]
    if m:
        raise ImportError_(f"Missing columns: {', '.join(m)}")


def dataset(c, project, type_, path, license_, vintage=None, units=None, crs=None, source=None, title=None, quality=None):
    prov = "synthetic_demo" if project == "demo" else "imported"
    c.execute("INSERT INTO projects (project) VALUES (%s) ON CONFLICT DO NOTHING", (project,))
    return c.execute("""INSERT INTO datasets (project,type,title,source_uri,license,vintage,units,crs,checksum,provenance,quality_meta) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                        ON CONFLICT (project,type,checksum) DO UPDATE SET title=EXCLUDED.title RETURNING dataset_id""",
                     (project, type_, title or type_, source, license_, vintage, units, crs, sha(path), prov, json.dumps(quality or {}))).fetchone()[0]


def _multi(g):
    return MultiPolygon([g]) if g.geom_type == "Polygon" else g


def _overlap(geoms, tol_m2=1.0):
    """Total pairwise overlap in m2."""
    m = np.array([to_m(g) for g in geoms])
    i, j = shapely.STRtree(m).query(m, predicate="intersects")
    k = i < j
    return float(shapely.area(shapely.intersection(m[i[k]], m[j[k]])).sum())


def import_roads(url, project, path, source_id, license_, coverage=None):
    g = read_vector(path, ["LineString", "MultiLineString"])
    need(g, ["segment_id", "direction", "road_class"])
    if g.segment_id.astype(str).duplicated().any():
        raise ImportError_("segment_id values must be unique. Use one feature per direction.")
    with psycopg.connect(url) as c:
        did = dataset(c, project, "roads", path, license_, source=source_id, crs="EPSG:4326")
        for r in g.itertuples():
            m = lines_only(to_m(r.geometry))
            if m is None:
                raise ImportError_(f"Segment {r.segment_id} has zero length")
            opt = lambda k: (lambda v: None if v is None or pd.isna(v) else v)(getattr(r, k, None))
            c.execute("""INSERT INTO road_segments (project,segment_id,name,direction,road_class,free_flow_kmh,aadt,tracked,geom,length_m,dataset_id)
                         VALUES (%s,%s,%s,%s,%s,%s,%s,%s,ST_GeomFromWKB(%s,4326),%s,%s) ON CONFLICT (project,segment_id) DO UPDATE SET name=EXCLUDED.name,direction=EXCLUDED.direction,
                         road_class=EXCLUDED.road_class,free_flow_kmh=EXCLUDED.free_flow_kmh,aadt=EXCLUDED.aadt,tracked=EXCLUDED.tracked,geom=EXCLUDED.geom,length_m=EXCLUDED.length_m,dataset_id=EXCLUDED.dataset_id""",
                      (project, str(r.segment_id), opt("name"), str(r.direction), str(r.road_class), opt("free_flow_kmh"), opt("aadt"), bool(opt("tracked") or False),
                       shapely.to_wkb(to_ll(MultiLineString(m))), m.length, did))
        if coverage is not None:
            cov = _multi(coverage)
        else:
            cov = _multi(to_ll(shapely.convex_hull(shapely.union_all([to_m(x) for x in g.geometry])).buffer(250)))
        c.execute("UPDATE projects SET coverage=ST_GeomFromWKB(%s,4326) WHERE project=%s", (shapely.to_wkb(cov), project))
    return len(g)


def import_landuse(url, project, path, license_, crosswalk=None, vintage=None):
    """crosswalk JSON: {"source value": {"class_code": "...", "planting_eligible": false}} applied to column class_code."""
    g = read_vector(path, ["Polygon", "MultiPolygon"])
    need(g, ["class_code"])
    cw = json.loads(Path(crosswalk).read_text()) if crosswalk else None
    codes = g.class_code.astype(str)
    if cw is not None and set(codes) - set(cw):
        raise ImportError_(f"Classes missing from the crosswalk: {sorted(set(codes) - set(cw))}")
    ov = _overlap(list(g.geometry))
    if ov > 1:
        raise ImportError_(f"Land-use polygons overlap by {ov:.0f} m2. Resolve overlaps with a documented class priority first.")
    with psycopg.connect(url) as c:
        did = dataset(c, project, "landuse", path, license_, vintage=vintage, quality={"overlap_m2": ov})
        c.execute("DELETE FROM landuse WHERE project=%s", (project,))
        for i, (r, code) in enumerate(zip(g.itertuples(), codes)):
            w = cw[code] if cw else {"class_code": code, "planting_eligible": bool(getattr(r, "planting_eligible", False))}
            c.execute("INSERT INTO landuse (project,landuse_id,class_code,class_label,planting_eligible,geom,dataset_id) VALUES (%s,%s,%s,%s,%s,ST_GeomFromWKB(%s,4326),%s)",
                      (project, f"L{i}", w["class_code"], code, bool(w.get("planting_eligible", False)), shapely.to_wkb(_multi(r.geometry)), did))
    return len(g)


def import_vegetation(url, project, path, license_, vintage):
    g = read_vector(path, ["Polygon", "MultiPolygon"])
    need(g, ["class_code"])
    ov = _overlap(list(g.geometry))
    if ov > 1:
        raise ImportError_(f"Vegetation polygons overlap by {ov:.0f} m2")
    with psycopg.connect(url) as c:
        did = dataset(c, project, "vegetation", path, license_, vintage=str(vintage))
        c.execute("DELETE FROM vegetation WHERE project=%s", (project,))
        for i, r in enumerate(g.itertuples()):
            c.execute("INSERT INTO vegetation (project,veg_id,class_code,vintage,geom,dataset_id) VALUES (%s,%s,%s,%s,ST_GeomFromWKB(%s,4326),%s)",
                      (project, f"V{i}", str(r.class_code), vintage, shapely.to_wkb(_multi(r.geometry)), did))
        c.execute("UPDATE projects SET vegetation_year=%s WHERE project=%s", (vintage, project))
    return len(g)


def register_biomass(url, project, agb, year, license_, uncertainty=None, units="Mg/ha", raster_dir=None):
    import rasterio
    if units not in ("Mg/ha", "t/ha"):
        raise ImportError_("Units must be Mg/ha of dry aboveground biomass")
    base = Path(raster_dir or settings().raster_dir)
    base = (base if base.is_absolute() else ROOT / base).resolve()
    ref = None
    with psycopg.connect(url) as c:
        for p, t in ((agb, "agb"), (uncertainty, "agb_se")):
            if not p:
                continue
            p = Path(p).resolve()
            if not p.is_relative_to(base):
                raise ImportError_(f"Put the raster inside {base} first")
            with rasterio.open(p) as ds:
                if ds.crs is None:
                    raise ImportError_("The raster has no CRS")
                if ds.nodata is None:
                    raise ImportError_("The raster has no NoData value, so missing cells cannot be told from zero")
                sig = (ds.crs, ds.transform, ds.shape)
                if ref and sig != ref:
                    raise ImportError_("The uncertainty raster must share the biomass grid")
                ref = sig
                s = ds.read(1, masked=True, out_shape=(min(ds.height, 1024), min(ds.width, 1024)))
                if s.count() and s.min() < 0:
                    raise ImportError_("The raster has negative values")
                did = dataset(c, project, t, p, license_, vintage=str(year), units=units, crs=str(ds.crs))
                c.execute("""INSERT INTO raster_registry (dataset_id,project,local_path,layer_type,year,nodata,units,pixel_size,checksum) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)
                             ON CONFLICT (project,layer_type,year) DO UPDATE SET dataset_id=EXCLUDED.dataset_id,local_path=EXCLUDED.local_path,nodata=EXCLUDED.nodata,checksum=EXCLUDED.checksum""",
                          (did, project, p.relative_to(base).as_posix(), t, year, None if np.isnan(ds.nodata) else ds.nodata, units, list(ds.res), sha(p)))


def times(df, tz):
    """Local or offset-aware start/end columns to UTC. Bad or duplicate rows are errors."""
    out = []
    for k in ("interval_start", "interval_end"):
        t = pd.to_datetime(df[k], errors="coerce", format="ISO8601")
        if t.isna().any():
            raise ImportError_(f"Row {int(np.flatnonzero(t.isna())[0])}: {k} is not a valid timestamp")
        t = t.dt.tz_localize(tz, ambiguous="raise", nonexistent="raise") if t.dt.tz is None else t
        out.append(t.dt.tz_convert("UTC"))
    if (out[1] <= out[0]).any():
        raise ImportError_("interval_end must be after interval_start")
    return out


def _csv(path, cols, key, tz):
    df = pd.read_csv(check_file(path), dtype={"segment_id": str})
    need(df, cols)
    df["a"], df["b"] = times(df, tz)
    if df.duplicated(key).any():
        raise ImportError_(f"Duplicate rows for {key}, first at row {int(np.flatnonzero(df.duplicated(key))[0])}")
    return df


def _segments(c, project, df):
    have = {r[0] for r in c.execute("SELECT segment_id FROM road_segments WHERE project=%s", (project,))}
    bad = sorted(set(df.segment_id) - have)
    if bad:
        raise ImportError_(f"Unknown segment_id: {bad[:5]}")


def import_speeds(url, project, path, license_, tz="Asia/Kuala_Lumpur", source_id=None):
    df = _csv(path, ["segment_id", "interval_start", "interval_end", "speed_kmh"], ["segment_id", "a"], tz)
    v = pd.to_numeric(df.speed_kmh, errors="coerce")
    if v.isna().any() or not v.between(0, 250).all():
        raise ImportError_("speed_kmh must be a number between 0 and 250. Leave missing hours out of the file.")
    prov = "synthetic_demo" if project == "demo" else "imported"
    with psycopg.connect(url) as c:
        _segments(c, project, df)
        did = dataset(c, project, "speeds", path, license_)
        with c.cursor() as cur:
            cur.executemany("""INSERT INTO traffic_speed (project,segment_id,interval_start_utc,interval_end_utc,speed_kmh,source_id,provenance) VALUES (%s,%s,%s,%s,%s,%s,%s)
                               ON CONFLICT (project,segment_id,interval_start_utc,source_id) DO UPDATE SET speed_kmh=EXCLUDED.speed_kmh,interval_end_utc=EXCLUDED.interval_end_utc""",
                            [(project, s, a, b, float(x), source_id or str(did), prov) for s, a, b, x in zip(df.segment_id, df.a, df.b, v)])
    return len(df)


def import_counts(url, project, path, license_, tz="Asia/Kuala_Lumpur", source_id=None, rel_low=.9, rel_high=1.1):
    """Column count = vehicles in the interval for ONE direction (the segment's). Column category = total or a factor category."""
    df = _csv(path, ["segment_id", "interval_start", "interval_end", "category", "count"], ["segment_id", "a", "category"], tz)
    q = pd.to_numeric(df["count"], errors="coerce")
    if q.isna().any() or (q < 0).any():
        raise ImportError_("count must be a non-negative number")
    flow = q / ((df.b - df.a).dt.total_seconds() / 3600)
    prov = "synthetic_demo" if project == "demo" else "imported"
    with psycopg.connect(url) as c:
        _segments(c, project, df)
        did = dataset(c, project, "counts", path, license_)
        with c.cursor() as cur:
            cur.executemany("""INSERT INTO traffic_counts (project,segment_id,interval_start_utc,interval_end_utc,category,flow_per_hr,rel_low,rel_high,source_id,provenance,dataset_id)
                               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT (project,segment_id,interval_start_utc,category,source_id) DO UPDATE SET flow_per_hr=EXCLUDED.flow_per_hr,interval_end_utc=EXCLUDED.interval_end_utc""",
                            [(project, s, a, b, k, float(f), rel_low, rel_high, source_id or str(did), prov, did) for s, a, b, k, f in zip(df.segment_id, df.a, df.b, df.category, flow)])
    return len(df)


def import_factors(url, project, factors_path, source):
    f = json.loads(check_file(factors_path).read_text())
    if project != "demo" and f.get("provenance") == "synthetic_demo":
        raise ImportError_("Synthetic demo factors cannot be used in the real project")
    if not source:
        raise ImportError_("A source citation is required")
    e, k = f["emission"], f["carbon"]
    sp = e["speeds_kmh"]
    if sp != sorted(set(sp)) or any(len(v["factors_kg_per_vkm"]) != len(sp) for v in e["categories"].values()):
        raise ImportError_("speeds_kmh must increase and match the length of every factor list")
    cf = k["carbon_fraction"]
    with psycopg.connect(url) as c:
        c.execute("INSERT INTO projects (project) VALUES (%s) ON CONFLICT DO NOTHING", (project,))
        c.execute("DELETE FROM emission_factors WHERE project=%s", (project,)); c.execute("DELETE FROM carbon_factors WHERE project=%s", (project,))
        for cat, v in e["categories"].items():
            for s, x in [*zip(sp, v["factors_kg_per_vkm"]), (None, v["constant_kg_per_vkm"])]:
                c.execute("INSERT INTO emission_factors (project,category,speed_kmh,factor_kgco2_per_vkm,rel_low,rel_high,source,version) VALUES (%s,%s,%s,%s,%s,%s,%s,%s)",
                          (project, cat, s, x, e["rel_low"], e["rel_high"], source, e["version"]))
        for n, v in k["classes"].items():
            c.execute("INSERT INTO carbon_factors (project,vegetation_class,woody,density_tc_ha,annual_rate_tco2_ha,carbon_fraction,basis,source,version) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                      (project, n, v["woody"], v["density_tc_ha"], v["rate_tco2_ha_yr"], [cf["low"], cf["value"], cf["high"]], k["removal_basis"], source, k["version"]))


def import_profiles(url, project, path, source):
    p = json.loads(check_file(path).read_text())
    if project != "demo" and p.get("provenance") == "synthetic_demo":
        raise ImportError_("Synthetic demo profiles cannot be used in the real project")
    err = check_profile(p["day_multiplier"], p["hour_share"], p["vehicle_share"])
    if err:
        raise ImportError_("; ".join(err))
    with psycopg.connect(url) as c:
        c.execute("DELETE FROM traffic_profiles WHERE project=%s", (project,))
        for cl, a in p["aadt_by_class"].items():
            sh = json.dumps(dict(zip(p["categories"], p["vehicle_share"][cl])))
            for d, m in p["day_multiplier"].items():
                for h in range(24):
                    c.execute("INSERT INTO traffic_profiles VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                              (project, cl, d, h, a, m, p["hour_share"][d][h], p["speed_fraction"][cl][d][h], sh, p["volume_rel_low"], p["volume_rel_high"], p["valid_from"], p["valid_to"], source))


def load_demo(url, raster_dir=None):
    """Load the bundled synthetic files through the same import paths as real data."""
    import rasterio
    from rasterio.transform import from_origin
    from ..db.demo_store import DEMO_DIR
    from ..timeutil import parse_utc
    from shapely.geometry import shape
    base = Path(raster_dir or ROOT / settings().raster_dir).resolve()
    base.mkdir(parents=True, exist_ok=True)
    rd = lambda n: json.loads((DEMO_DIR / n).read_text())
    lic, m, r, t = "Project demo data", rd("manifest.json"), rd("agb.json"), rd("traffic.json")
    import_roads(url, "demo", DEMO_DIR / "roads.geojson", "generate_demo.py", lic, coverage=shape(m["coverage"]))
    import_landuse(url, "demo", DEMO_DIR / "landuse.geojson", lic, vintage="2025")
    import_vegetation(url, "demo", DEMO_DIR / "vegetation.geojson", lic, 2025)
    for k in ("agb", "agb_se"):
        a = np.array([-9999 if v is None else v for v in r[k]], "float64").reshape(r["ny"], r["nx"])
        with rasterio.open(base / f"demo_{k}.tif", "w", driver="GTiff", height=r["ny"], width=r["nx"], count=1, dtype="float64", crs=r["crs"], nodata=-9999,
                           transform=from_origin(r["origin_x"], r["origin_y"], r["pixel_m"], r["pixel_m"])) as ds:
            ds.write(a, 1)
    register_biomass(url, "demo", base / "demo_agb.tif", r["year"], lic, base / "demo_agb_se.tif", raster_dir=base)
    import_factors(url, "demo", DEMO_DIR / "factors.json", "generate_demo.py"); import_profiles(url, "demo", DEMO_DIR / "profiles.json", "generate_demo.py")
    t0 = parse_utc(t["start_utc"]); H = pd.Timedelta(hours=1)
    sp, ct = [], []
    for s, d in t["segments"].items():
        for i in range(t["hours"]):
            a = t0 + i * H
            if d and d["speed"] and d["speed"][i] is not None:
                sp.append(("demo", s, a, a + H, d["speed"][i], "demo", "synthetic_demo"))
            if d and d["volume"] and d["volume"][i] is not None:
                ct.append(("demo", s, a, a + H, "total", d["volume"][i], .9, 1.1, "demo", "synthetic_demo"))
    with psycopg.connect(url) as c, c.cursor() as cur:
        cur.execute("DELETE FROM traffic_speed WHERE project='demo'"); cur.execute("DELETE FROM traffic_counts WHERE project='demo'")
        with cur.copy("COPY traffic_speed (project,segment_id,interval_start_utc,interval_end_utc,speed_kmh,source_id,provenance) FROM STDIN") as cp:
            for x in sp: cp.write_row(x)
        with cur.copy("COPY traffic_counts (project,segment_id,interval_start_utc,interval_end_utc,category,flow_per_hr,rel_low,rel_high,source_id,provenance) FROM STDIN") as cp:
            for x in ct: cp.write_row(x)
    return len(sp), len(ct)
