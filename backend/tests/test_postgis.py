"""Needs TEST_DATABASE_URL (a disposable database: its tables are dropped)."""
import os
from datetime import datetime, timezone
import geopandas as gpd
import numpy as np
import psycopg
import pytest
import rasterio
from rasterio.transform import from_origin
from shapely.geometry import LineString, box
from app import config
from app.db.migrate import migrate
from app.engine import analyse
from app.ingestion import importers as im
from app.ingestion.collector import DbLedger, run_cycle
from conftest import NOW

URL = os.environ.get("TEST_DATABASE_URL")
pytestmark = [pytest.mark.postgis, pytest.mark.skipif(not URL, reason="TEST_DATABASE_URL is not set")]


@pytest.fixture(scope="module")
def db(tmp_path_factory):
    from app.db.postgis_store import PostgisStore
    d = tmp_path_factory.mktemp("rasters")
    with psycopg.connect(URL) as c:
        assert c.info.dbname.endswith("_test"), "refusing to reset a database that is not named *_test"
        c.execute("DROP SCHEMA public CASCADE; CREATE SCHEMA public")
    assert migrate(URL) and migrate(URL) == []
    config.settings.cache_clear(); os.environ["RASTER_DIR"] = str(d)
    im.load_demo(URL, d)
    yield PostgisStore, d
    config.settings.cache_clear(); os.environ.pop("RASTER_DIR")


@pytest.mark.parametrize("mode", ["recorded_or_imported", "estimated_profile", "current", "forecast"])
def test_same_result_as_file_store(db, store, req, mode):
    q = {**req, "traffic_mode": mode, **({"start_date": "2026-12-21", "end_date": "2026-12-22"} if mode == "forecast" else {})}
    a, b = analyse(store, q, NOW), analyse(db[0](URL, "demo"), q, NOW)
    for k in ("emissions", "stock", "removal", "balance"):
        for m in ("value", "low", "high"):
            assert b[k][m] == (None if a[k][m] is None else pytest.approx(a[k][m], rel=1e-6)), (k, m)
    assert b["coverage"]["fraction"] == pytest.approx(a["coverage"]["fraction"])


def test_job_persistence(db, req):
    from fastapi.testclient import TestClient
    from app.main import create_app
    mk = lambda: TestClient(create_app(config.Settings(_env_file=None, database_url=URL, project="demo", api_key=""), now=lambda: NOW))
    r = mk().post("/v1/analysis", json=req).json()
    assert mk().get(f"/v1/analysis/{r['job_id']}").json()["emissions"]["value"] == r["emissions"]["value"]


def test_real_import_isolation_and_wgs84_raster(db, tmp_path):
    Store, d = db
    g = gpd.GeoDataFrame({"segment_id": ["A"], "direction": ["F"], "road_class": ["primary"], "tracked": [True], "free_flow_kmh": [60.0]}, geometry=[LineString([(103.70, 1.50), (103.71, 1.50)])], crs=4326)
    p = tmp_path / "r.gpkg"; g.to_crs(32648).to_file(p)
    im.import_roads(URL, "real", p, "test", "own data")
    csv = tmp_path / "s.csv"
    csv.write_text("segment_id,interval_start,interval_end,speed_kmh\nA,2026-12-01T08:00,2026-12-01T09:00,40\n")
    assert im.import_speeds(URL, "real", csv, "own") == 1 and im.import_speeds(URL, "real", csv, "own") == 1  # idempotent
    for body, msg in (("A,2026-13-01T08:00,2026-12-01T09:00,40", "valid timestamp"), ("Z,2026-12-01T08:00,2026-12-01T09:00,40", "Unknown"), ("A,2026-12-01T08:00,2026-12-01T09:00,400", "between"),
                      ("A,2026-12-01T08:00,2026-12-01T09:00,40\nA,2026-12-01T08:00,2026-12-01T09:00,41", "Duplicate")):
        csv.write_text("segment_id,interval_start,interval_end,speed_kmh\n" + body + "\n")
        with pytest.raises(im.ImportError_, match=msg):
            im.import_speeds(URL, "real", csv, "own")
    with pytest.raises(im.ImportError_, match="Synthetic"):
        im.import_factors(URL, "real", im.ROOT / "frontend/public/demo/factors.json", "x")
    f = d / "agb84.tif"; px = 1 / 1125  # ~100 m, the ESA CCI grid spacing
    with rasterio.open(f, "w", driver="GTiff", height=40, width=40, count=1, dtype="float32", crs="EPSG:4326", nodata=-1, transform=from_origin(103.69, 1.515, px, px)) as ds:
        ds.write(np.full((40, 40), 100, "float32"), 1)
    im.register_biomass(URL, "real", f, 2022, "test", raster_dir=d)
    st = Store(URL, "real")
    assert st.data_status == "imported" and len(st.roads(st.coverage)) == 1
    from app.spatial.core import raster_pieces, parse_aoi
    import json, shapely
    aoi, _ = parse_aoi(json.loads(shapely.to_geojson(box(103.703, 1.4995, 103.707, 1.5005))))
    b = st.biomass(aoi)
    _, a, v, _ = raster_pieces(b["cells"], b["agb"], b["se"], aoi)
    assert (a * v).sum() == pytest.approx(aoi.area / 1e4 * 100, rel=1e-4)   # mass conserved on the native grid
    r = analyse(st, {"aoi": json.loads(shapely.to_geojson(box(103.703, 1.4995, 103.707, 1.5005))), "start_date": "2026-12-01", "end_date": "2026-12-01", "traffic_mode": "recorded_or_imported"}, NOW)
    assert r["emissions"]["value"] is None and r["segments"][0]["mean_speed_kmh"] == 40   # speed alone gives no emission


def test_import_rejects_bad_vectors(db, tmp_path):
    p = tmp_path / "l.gpkg"
    gpd.GeoDataFrame({"class_code": ["a", "b"]}, geometry=[box(103.7, 1.5, 103.71, 1.51), box(103.705, 1.5, 103.715, 1.51)], crs=4326).to_file(p)
    with pytest.raises(im.ImportError_, match="overlap"):
        im.import_landuse(URL, "real", p, "x")
    q = tmp_path / "n.shp"; gpd.GeoDataFrame({"class_code": ["a"]}, geometry=[box(1, 1, 2, 2)]).to_file(q)
    with pytest.raises(im.ImportError_, match="CRS"):
        im.import_landuse(URL, "real", q, "x")


def test_collector_cycle_and_db_quota(db):
    Store, _ = db
    st = Store(URL, "real")

    class Fake:
        def flow(self, lat, lon):
            assert abs(lat - 1.5) < 1e-3
            return {"speed_kmh": 33, "freeflow_kmh": 60, "confidence": .8, "road_closure": False, "coordinates": [(103.70, 1.50), (103.71, 1.50)], "fragment_hash": "h",
                    "fetched_at": datetime(2026, 12, 2, 1, 20, tzinfo=timezone.utc)}
    assert run_cycle(st, Fake(), 20)["stored"] == 1
    t = datetime(2026, 12, 2, 1, tzinfo=timezone.utc)
    assert st.traffic(["A"], [(t, 1.0)])[0]["A"]["speed"][0] == 33
    led = DbLedger(URL, "test", 2)
    assert [led.reserve() for _ in range(3)] == [True, True, False]
