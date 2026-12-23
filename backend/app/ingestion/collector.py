"""One collector instance, off by default: python -m app.ingestion.collector [--once]"""
import argparse
import time
from datetime import datetime, timedelta, timezone
import psycopg
from ..config import settings
from ..db.postgis_store import PostgisStore
from ..providers.tomtom import AuthError, ProviderError, QuotaError, TomTomClient, match
from ..spatial.core import to_ll

LOCK = 727002


class MemoryLedger:
    def __init__(self, budget):
        self.budget, self.attempted, self.ok, self.failed = budget, 0, 0, 0

    def reserve(self):
        if self.attempted >= self.budget:
            return False
        self.attempted += 1
        return True

    def done(self, ok):
        if ok:
            self.ok += 1
        else:
            self.failed += 1


class DbLedger:
    def __init__(self, url, provider, budget):
        self.url, self.provider, self.budget = url, provider, budget

    def _p(self):
        return datetime.now(timezone.utc).strftime("%Y-%m")

    def reserve(self):
        with psycopg.connect(self.url) as c:
            c.execute("INSERT INTO provider_usage (provider,billing_period) VALUES (%s,%s) ON CONFLICT DO NOTHING", (self.provider, self._p()))
            return c.execute("UPDATE provider_usage SET attempted_requests=attempted_requests+1,last_request_at=now() WHERE provider=%s AND billing_period=%s AND attempted_requests<%s RETURNING 1",
                             (self.provider, self._p(), self.budget)).fetchone() is not None

    def done(self, ok):
        col = "successes" if ok else "failures"
        with psycopg.connect(self.url) as c:
            c.execute(f"UPDATE provider_usage SET {col}={col}+1 WHERE provider=%s AND billing_period=%s", (self.provider, self._p()))


def blocked_reason(cfg):
    if not cfg.traffic_collector_enabled:
        return "TRAFFIC_COLLECTOR_ENABLED is false"
    if not cfg.traffic_retention_authorised:
        return "TRAFFIC_RETENTION_AUTHORISED is false; stored history needs the provider's permission"
    if not cfg.tomtom_api_key:
        return "TOMTOM_API_KEY is not set"
    if cfg.project != "real" or not cfg.database_url:
        return "Live data needs PROJECT=real and DATABASE_URL"


def run_cycle(store, client, limit, interval_min=60):
    """One request per tracked segment. Failures leave a gap; nothing is filled in."""
    roads = sorted(store.roads(store.coverage), key=lambda r: r["segment_id"])
    tracked = {r["segment_id"] for r in store._q("SELECT segment_id FROM road_segments WHERE project=%s AND tracked AND active ORDER BY segment_id LIMIT %s", store.project, limit)}
    stats = {"stored": 0, "unmatched": 0, "failed": 0, "stopped": None}
    for r in roads:
        if r["segment_id"] not in tracked:
            continue
        p = to_ll(r["geom"].interpolate(.5, normalized=True))
        try:
            o = client.flow(p.y, p.x)
        except (AuthError, QuotaError) as e:
            stats["stopped"] = str(e); break
        except ProviderError:
            stats["failed"] += 1; continue
        m = match(r["geom"], o["coordinates"], [x["geom"] for x in roads if x["segment_id"] != r["segment_id"]])
        with psycopg.connect(store.url) as c:
            c.execute("INSERT INTO traffic_matches (project,segment_id,fragment_hash,method,status,distance_m,heading_diff_deg,overlap) VALUES (%s,%s,%s,'midpoint distance and heading',%s,%s,%s,%s) ON CONFLICT DO NOTHING",
                      (store.project, r["segment_id"], o["fragment_hash"], m["status"], m["distance_m"], m["heading_diff_deg"], m["overlap"]))
            if m["status"] != "accepted":
                stats["unmatched"] += 1; continue
            step = min(interval_min, 60)
            t = o["fetched_at"]; t = t.replace(minute=t.minute // step * step if step < 60 else 0, second=0, microsecond=0)
            c.execute("""INSERT INTO traffic_speed (project,segment_id,interval_start_utc,interval_end_utc,fetched_at,timestamp_source,speed_kmh,freeflow_kmh,confidence,road_closure,source_id,provenance)
                         VALUES (%s,%s,%s,%s,%s,'fetched_at',%s,%s,%s,%s,'tomtom','observed') ON CONFLICT DO NOTHING""",
                      (store.project, r["segment_id"], t, t + timedelta(minutes=step), o["fetched_at"], o["speed_kmh"], o["freeflow_kmh"], o["confidence"], o["road_closure"]))
            stats["stored"] += 1
    return stats


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--once", action="store_true"); once = ap.parse_args().once
    cfg = settings()
    why = blocked_reason(cfg)
    if why:
        raise SystemExit(f"Collector not started: {why}")
    with psycopg.connect(cfg.database_url, autocommit=True) as lock:
        if not lock.execute("SELECT pg_try_advisory_lock(%s)", (LOCK,)).fetchone()[0]:
            raise SystemExit("Another collector is already running")
        store = PostgisStore(cfg.database_url, "real")
        client = TomTomClient(cfg.tomtom_api_key, DbLedger(cfg.database_url, "tomtom", cfg.traffic_monthly_request_budget))
        while True:
            s = run_cycle(store, client, cfg.max_tracked_segments, cfg.traffic_sample_interval_min)
            print(datetime.now(timezone.utc).isoformat(timespec="seconds"), s, flush=True)
            if once or s["stopped"]:
                break
            step = cfg.traffic_sample_interval_min * 60
            time.sleep(step - time.time() % step)


if __name__ == "__main__":
    main()
