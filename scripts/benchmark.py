"""Method comparison on the synthetic demo. Writes docs/benchmark.csv."""
import csv, json, time
import _bootstrap
from app.db.demo_store import DemoStore
from app.engine import analyse
from datetime import datetime, timezone

s, now = DemoStore(), datetime(2026, 12, 23, 4, tzinfo=timezone.utc)
areas = {f"case{i}": c["request"]["aoi"] for i, c in enumerate(json.loads((_bootstrap.ROOT / "frontend/tests/parity.json").read_text())["cases"][:4])}
data = next(d["sha256"] for d in s.manifest["datasets"] if d["file"] == "traffic.json")[:12]
rows = []
rd = lambda x, n: "" if x is None else round(x, n)  # empty = not available
for n, a in areas.items():
    for w in (("2026-11-02", "2026-11-08"), ("2026-12-14", "2026-12-20")):
        for ef in ("speed_dependent", "constant"):
            for st in ("agb_raster", "class_density"):
                t = time.perf_counter()
                r = analyse(s, {"aoi": a, "start_date": w[0], "end_date": w[1], "traffic_mode": "recorded_or_imported", "ef_method": ef, "stock_method": st}, now)
                rows.append({"data": "synthetic", "traffic_sha": data, "aoi": n, "start": w[0], "end": w[1], "ef_method": ef, "stock_method": st, "coverage": round(r["coverage"]["fraction"], 4),
                             **{f"co2_t{k}": rd(r["emissions"][v], 3) for k, v in (("", "value"), ("_low", "low"), ("_high", "high"))}, "stock_tc": rd(r["stock"]["value"], 2), "removal_t": rd(r["removal"]["value"], 4), "ms": round((time.perf_counter() - t) * 1000)})
with open(_bootstrap.ROOT / "docs/benchmark.csv", "w", newline="") as f:
    w = csv.DictWriter(f, rows[0]); w.writeheader(); w.writerows(rows)
for r in rows:
    if r["start"] == "2026-12-14": print(r["aoi"], r["ef_method"], r["stock_method"], r["coverage"], r["co2_t"], r["stock_tc"], r["removal_t"], r["ms"], "ms")
