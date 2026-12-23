"""uvicorn app.main:app --port 8000"""
import csv
import hashlib
import hmac
import io
import json
import time
import uuid
from collections import OrderedDict, defaultdict, deque
from datetime import datetime, timedelta
from threading import Lock
from typing import Literal
from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse, Response
import psycopg
from .config import settings
from .db.demo_store import DemoStore
from .engine import METHOD_VERSION, analyse
from .ingestion.collector import blocked_reason
from .models.traffic_emission import congestion_index
from .scenarios.projection import project
from .schemas.api import AnalysisRequest, ScenarioRequest
from .timeutil import UTC, iso

MAX_BODY, MAX_JOBS, STALE_HOURS = 512_000, 200, 2


class Jobs:
    """Job ids are random UUIDs. Kept in memory, and in PostGIS when that store is active."""

    def __init__(self, store):
        self.store, self.d, self.lock = store, OrderedDict(), Lock()

    def add(self, req, res):
        jid = str(uuid.uuid4())
        h = hashlib.sha256(json.dumps({"r": req, "v": METHOD_VERSION, "d": [x["sha256"] for x in self.store.manifest["datasets"]]}, sort_keys=True).encode()).hexdigest()
        res = {"job_id": jid, "config_hash": h, "request": req, **res}
        with self.lock:
            self.d[jid] = res
            while len(self.d) > MAX_JOBS:
                self.d.popitem(last=False)
        if hasattr(self.store, "save_job"):
            self.store.save_job(jid, req, res, h)
        return res

    def get(self, jid):
        r = self.d.get(str(jid)) or (self.store.load_job(str(jid)) if hasattr(self.store, "load_job") else None)
        if not r:
            raise HTTPException(404, "Analysis not found")
        return r


def create_app(cfg=None, store=None, now=lambda: datetime.now(UTC)):
    cfg = cfg or settings()
    if store is None:
        if cfg.database_url:
            from .db.postgis_store import PostgisStore
            store = PostgisStore(cfg.database_url, cfg.project)
        elif cfg.project != "demo":
            raise RuntimeError("PROJECT=real needs DATABASE_URL")
        else:
            store = DemoStore()
    real = store.project != "demo"
    if real and not cfg.api_key:
        raise RuntimeError("PROJECT=real needs API_KEY, because real data are private by default")
    app = FastAPI(title="CarbonTwin API", version="0.1.0")
    app.add_middleware(GZipMiddleware, minimum_size=2000)
    app.add_middleware(CORSMiddleware, allow_origins=[o.strip() for o in cfg.cors_origins.split(",") if o.strip()], allow_methods=["GET", "POST"], allow_headers=["Content-Type", "X-API-Key"])
    jobs, hits, hl = Jobs(store), defaultdict(deque), Lock()

    @app.middleware("http")
    async def guard(request: Request, call_next):
        if request.method == "POST":
            n = request.headers.get("content-length")
            if n is None or not n.isdigit() or int(n) > MAX_BODY:
                return JSONResponse({"detail": "Request body is too large or has no length"}, 413)
            k, t = request.client.host if request.client else "?", time.monotonic()
            with hl:
                q = hits[k]
                while q and t - q[0] > 60:
                    q.popleft()
                if len(q) >= cfg.rate_limit_per_min:
                    return JSONResponse({"detail": "Too many requests"}, 429, headers={"Retry-After": "60"})
                q.append(t)
        return await call_next(request)

    def access(x_api_key: str = Header("")):
        if cfg.api_key and not hmac.compare_digest(x_api_key.encode(), cfg.api_key.encode()):
            raise HTTPException(401, "A valid X-API-Key header is required")

    def forecast_state():
        f = store.forecast
        if not f:
            return {"status": "unavailable", "reason": "No model has been trained", "targets": {}}
        return {k: v for k, v in f.items() if k != "segments"}

    @app.get("/health")
    def health():
        ok = True
        if cfg.database_url:
            try:
                with psycopg.connect(cfg.database_url, connect_timeout=3) as c:
                    c.execute("SELECT 1")
            except psycopg.Error:
                ok = False
        return JSONResponse({"status": "ok" if ok else "degraded", "store": "postgis" if cfg.database_url else "demo files", "project": store.project}, 200 if ok else 503)

    @app.get("/v1/catalog", dependencies=[Depends(access)])
    def catalog():
        m = store.manifest
        return {"project": store.project, "data_status": store.data_status, "coverage": m["coverage"], "traffic_dates": m["traffic_dates"], "timezone": m["timezone"],
                "datasets": m["datasets"], "forecast_status": forecast_state()["status"],
                "collector": {"running_allowed": blocked_reason(cfg) is None, "reason": blocked_reason(cfg)}, "limits": {"max_days": cfg.max_days, "max_aoi_km2": cfg.max_aoi_km2}}

    @app.get("/v1/source-layers/{name}", dependencies=[Depends(access)])
    def source_layers(name: Literal["roads", "landuse", "vegetation"]):
        return store.layers[name]

    @app.get("/v1/traffic/latest", dependencies=[Depends(access)])
    def latest():
        """Stored values only; this never calls the provider."""
        t, n = store.latest_bin(now()), now()
        if t is None:
            return {"status": "no_data", "segments": []}
        roads = store.roads(store.coverage)[:500]
        tr, _ = store.traffic([r["segment_id"] for r in roads], [(t, 1.0)])
        age = (n - t).total_seconds() / 3600
        val = lambda s: None if tr[s]["speed"][0] != tr[s]["speed"][0] else float(tr[s]["speed"][0])
        return {"status": "synthetic" if not real else "stale" if age > STALE_HOURS else "current", "hour_start_utc": iso(t), "age_hours": age,
                "segments": [{"segment_id": r["segment_id"], "speed_kmh": val(r["segment_id"]), "free_flow_kmh": r["free_flow_kmh"],
                              "congestion_index": congestion_index(val(r["segment_id"]), r["free_flow_kmh"]), "provenance": tr[r["segment_id"]]["provenance"]} for r in roads]}

    def compute(body: AnalysisRequest):
        req = body.model_dump(mode="json")
        if body.traffic_mode != "current" and (body.start_date is None or body.end_date is None):
            raise HTTPException(422, "start_date and end_date are required")
        if body.start_date and body.end_date and (body.end_date - body.start_date).days + 1 > cfg.max_days:
            raise HTTPException(422, f"Period is longer than {cfg.max_days} days")
        try:
            return jobs.add(req, analyse(store, req, now(), cfg.max_aoi_km2))
        except ValueError as e:
            raise HTTPException(422, str(e)) from e

    @app.post("/v1/analysis", dependencies=[Depends(access)])
    def analysis(body: AnalysisRequest):
        """Runs synchronously: requests are capped in size, so results return directly with a job_id."""
        if body.traffic_mode == "forecast":
            raise HTTPException(422, "Use /v1/forecast for future periods")
        return compute(body)

    @app.get("/v1/analysis/{jid}", dependencies=[Depends(access)])
    def get_analysis(jid: uuid.UUID):
        return jobs.get(jid)

    def layers_of(r):
        hide = real and not cfg.traffic_public_display_authorised
        drop = {"geometry"} | ({"mean_speed_kmh", "free_flow_kmh", "congestion_index"} if hide else set())
        f = lambda rows: {"type": "FeatureCollection", "features": [{"type": "Feature", "geometry": x["geometry"], "properties": {**{k: v for k, v in x.items() if k not in drop}, "data_status": r["data_status"]}} for x in rows]}
        return {"units": {"co2_t": r["emissions"]["unit"], "stock_tc": "tC", "length_km": "km"}, "roads": f(r["segments"]), "grid": f(r["grid"])}

    @app.get("/v1/analysis/{jid}/layers", dependencies=[Depends(access)])
    def layers(jid: uuid.UUID):
        return layers_of(jobs.get(jid))

    @app.post("/v1/scenarios", dependencies=[Depends(access)])
    def scenarios(body: ScenarioRequest):
        try:
            out = project(jobs.get(body.job_id), body.model_dump(exclude={"job_id"}), store.factors["carbon"])
        except (ValueError, KeyError) as e:
            raise HTTPException(422, f"Scenario is not possible: {e}") from e
        return {"parent_job_id": str(body.job_id), **out}

    @app.get("/v1/forecast/status", dependencies=[Depends(access)])
    def fstatus():
        return forecast_state()

    @app.post("/v1/forecast", dependencies=[Depends(access)])
    def forecast(body: AnalysisRequest):
        s = forecast_state()
        if s["status"] == "unavailable":
            raise HTTPException(409, {"status": "insufficient_data", "reason": s["reason"]})
        r = compute(body.model_copy(update={"traffic_mode": "forecast"}))
        return {"forecast_status": s["status"], **r}

    @app.get("/v1/export/{jid}", dependencies=[Depends(access)])
    def export(jid: uuid.UUID, format: Literal["json", "csv", "geojson"] = "json"):
        r = jobs.get(jid)
        h = lambda ext: {"Content-Disposition": f'attachment; filename="carbontwin-{jid}.{ext}"'}
        if format == "geojson":
            return JSONResponse(layers_of(r)["roads"], headers=h("geojson"))
        if format == "csv":
            b = io.StringIO(); w = csv.writer(b)
            w.writerow(["hour_start_utc", "hour_start_local", "co2_t", "covered_fraction", "data_status"])
            for x in r["emissions"]["series"]:
                t = datetime.fromisoformat(x["start"].replace("Z", "+00:00"))
                w.writerow([x["start"], (t + timedelta(hours=8)).strftime("%Y-%m-%dT%H:%M+08:00"), "" if x["co2_t"] is None else x["co2_t"], x["covered_fraction"], r["data_status"]])
            return Response(b.getvalue(), media_type="text/csv", headers=h("csv"))
        ly = layers_of(r)
        return JSONResponse({**r, "segments": [f["properties"] for f in ly["roads"]["features"]], "grid": [f["properties"] for f in ly["grid"]["features"]], "datasets": store.manifest["datasets"]}, headers=h("json"))

    return app


def __getattr__(name):
    if name == "app":   # built on first access, so tests can import create_app without a database
        globals()["app"] = a = create_app()
        return a
    raise AttributeError(name)
