"""Write backend results that the browser engine must reproduce (frontend/tests/parity.json)."""
import json
from datetime import datetime, timezone
import _bootstrap
from app.db.demo_store import DemoStore
from app.engine import analyse
from app.scenarios.projection import DEFAULTS, project

NOW = datetime(2026, 12, 23, 4, tzinfo=timezone.utc)
q = lambda a, b, c, d: [[a, b], [c, b], [c, d], [a, d], [a, b]]
box = {"type": "Polygon", "coordinates": [q(103.635, 1.55, 103.645, 1.56)]}
hole = {"type": "Polygon", "coordinates": [q(103.631, 1.546, 103.649, 1.564), q(103.638, 1.553, 103.642, 1.557)]}
star = {"type": "Polygon", "coordinates": [[[103.632, 1.547], [103.6405, 1.552], [103.6485, 1.546], [103.6455, 1.5555], [103.6492, 1.5635], [103.64, 1.559], [103.6312, 1.5642], [103.636, 1.5551], [103.632, 1.547]]]}
multi = {"type": "MultiPolygon", "coordinates": [[q(103.631, 1.546, 103.636, 1.551)], [q(103.634, 1.549, 103.641, 1.556)]]}
edge = {"type": "Polygon", "coordinates": [q(103.645, 1.55, 103.655, 1.56)]}
R = lambda aoi, a="2026-12-14", b="2026-12-20", **k: {"aoi": aoi, "start_date": a, "end_date": b, "traffic_mode": "recorded_or_imported", "grid_m": 500, **k}
cases = [R(box, grid_m=250), R(hole), R(star), R(multi, ef_method="constant"), R(edge, stock_method="class_density"), R(box, "2026-12-16", "2026-12-16", start_hour=6.5, end_hour=9.25),
         R(star, "2026-03-01", "2026-03-10", traffic_mode="estimated_profile"), R(hole, "2026-12-21", "2026-12-24", traffic_mode="forecast"), R(box, traffic_mode="current"), R(box, "2025-01-01", "2025-01-02")]
s = DemoStore()
out = [{"request": c, "result": analyse(s, c, NOW)} for c in cases]
sc = {**DEFAULTS, "reduction_pct": 15, "ev_share_pct": 40, "added_ha": 6, "lost_ha": 2}
from pathlib import Path
fp = _bootstrap.ROOT / "frontend/tests/parity.json"
fp.write_text(json.dumps({"now": NOW.isoformat(), "cases": out, "scenario": {"case": 1, "settings": sc, "result": project(out[1]["result"], sc, s.factors["carbon"])}}))
print(fp, fp.stat().st_size)
