import copy
import pytest
from fastapi.testclient import TestClient
from app.config import Settings
from app.main import create_app
from conftest import NOW


def mk(store, **k):
    return TestClient(create_app(Settings(_env_file=None, database_url="", project="demo", api_key=k.pop("api_key", ""), **k), store, lambda: NOW))


@pytest.fixture(scope="module")
def c(store):
    return mk(store, rate_limit_per_min=1000)


def test_flow(c, req):
    assert c.get("/health").json()["status"] == "ok"
    cat = c.get("/v1/catalog").json()
    assert cat["data_status"] == "synthetic_demo" and cat["collector"]["running_allowed"] is False
    assert c.get("/v1/traffic/latest").json()["status"] == "synthetic"
    r = c.post("/v1/analysis", json=req); assert r.status_code == 200, r.text
    j = r.json()["job_id"]
    assert c.get(f"/v1/analysis/{j}").json()["emissions"]["value"] == r.json()["emissions"]["value"]
    ly = c.get(f"/v1/analysis/{j}/layers").json()
    x, y = ly["roads"]["features"][0]["geometry"]["coordinates"][0][0][:2]
    assert 103 < x < 104 and 1 < y < 2
    s = c.post("/v1/scenarios", json={"job_id": j, "reduction_pct": 10}); assert s.status_code == 200 and s.json()["at_horizon"]["avoided_co2_t"] > 0
    assert c.post("/v1/scenarios", json={"job_id": j, "added_ha": 9999}).status_code == 422
    rows = c.get(f"/v1/export/{j}?format=csv").text.strip().splitlines()
    assert len(rows) == 169 and sum(float(r.split(",")[2] or 0) for r in rows[1:]) == pytest.approx(r.json()["emissions"]["value"])
    assert c.get(f"/v1/export/{j}?format=geojson").json()["type"] == "FeatureCollection" and c.get(f"/v1/export/{j}").json()["datasets"]
    f = c.post("/v1/forecast", json={**req, "start_date": "2026-12-21", "end_date": "2026-12-22"})
    assert f.json()["forecast_status"] == "synthetic_pipeline_test"


def test_rejections(c, req):
    bad = lambda **k: c.post("/v1/analysis", json={**req, **k}).status_code
    assert bad(start_date="2026-12-21", end_date="2026-12-14") == 422
    assert bad(start_date="2027-01-01", end_date="2027-01-02") == 422
    assert bad(start_date="2025-01-01") == 422 and bad(traffic_mode="live") == 422 and bad(url="http://x") == 422 and bad(aoi={"type": "Point"}) == 422
    assert bad(traffic_mode="forecast") == 422
    assert c.post("/v1/analysis", content=b"x" * 600_000).status_code == 413
    assert c.get("/v1/analysis/3b241101-e2bb-4255-8caf-4136c566a962").status_code == 404


def test_forecast_unavailable(store, req):
    s = copy.copy(store); s.forecast = None
    r = mk(s).post("/v1/forecast", json=req)
    assert r.status_code == 409 and r.json()["detail"]["status"] == "insufficient_data"


def test_access_rate_cors(store, req):
    k = mk(store, api_key="abc")
    assert k.post("/v1/analysis", json=req).status_code == 401 and k.post("/v1/analysis", json=req, headers={"X-API-Key": "abc"}).status_code == 200
    q = mk(store, rate_limit_per_min=1)
    assert [q.post("/v1/analysis", json={}).status_code for _ in range(2)] == [422, 429]
    o = k.get("/health", headers={"Origin": "https://evil.example"}); assert "access-control-allow-origin" not in o.headers
    assert k.get("/health", headers={"Origin": "http://localhost:5173"}).headers["access-control-allow-origin"] == "http://localhost:5173"


def test_real_needs_key(store):
    s = copy.copy(store); s.project = "real"
    with pytest.raises(RuntimeError):
        create_app(Settings(_env_file=None, database_url="", api_key=""), s)
