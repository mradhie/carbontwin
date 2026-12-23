"""Check demo files against the manifest and physical limits."""
import hashlib, json
import _bootstrap
from app.db.demo_store import DEMO_DIR, DemoStore
from app.ingestion.importers import _overlap
from app.models.traffic_emission import check_profile
from app.spatial.core import to_ll

s, err = DemoStore(), []
for d in s.manifest["datasets"]:
    if hashlib.sha256((DEMO_DIR / d["file"]).read_bytes()).hexdigest() != d["sha256"]:
        err.append(f"checksum differs: {d['file']}")
err += check_profile(s.profiles["day_multiplier"], s.profiles["hour_share"], s.profiles["vehicle_share"])
for k in ("landuse", "vegetation"):
    o = _overlap([to_ll(p["geom"]) for p in s._polys[k]])
    if o > 1:
        err.append(f"{k} overlaps by {o:.1f} m2")
if len(s._roads) > 20:
    err.append("more than 20 segments")
for n, d in s._t["segments"].items():
    for k in ("speed", "volume"):
        v = [x for x in ((d or {}).get(k) or []) if x is not None]
        if v and (min(v) < 0 or (k == "speed" and max(v) > 250)):
            err.append(f"{n} {k} out of range")
print("OK" if not err else "\n".join(err)); raise SystemExit(bool(err))
