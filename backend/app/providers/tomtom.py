"""TomTom Flow Segment Data client (server side only).

Checked against the official page on 2026-12-23: GET /traffic/services/4/flowSegmentData/{style}/{zoom}/json,
point=latitude,longitude, unit=kmph. The provider returns speeds, not vehicle counts, and no observation time."""
import hashlib
import json
import logging
import time
from datetime import datetime, timezone
import httpx
import shapely
from shapely.geometry import LineString
from ..spatial.core import to_m

URL = "https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json"
logging.getLogger("httpx").setLevel(logging.WARNING)  # httpx logs full URLs, which hold the key


class ProviderError(RuntimeError):
    pass


class AuthError(ProviderError):
    pass


class QuotaError(ProviderError):
    pass


def parse(body, fetched_at):
    try:
        d = body["flowSegmentData"]
        v, ff = float(d["currentSpeed"]), float(d["freeFlowSpeed"])
        pts = [(float(p["longitude"]), float(p["latitude"])) for p in d["coordinates"]["coordinate"]]
        conf = d.get("confidence")
        conf = None if conf is None else float(conf)
    except (KeyError, TypeError, ValueError) as e:
        raise ProviderError("Unexpected provider response") from e
    if not (0 <= v <= 250 and 0 < ff <= 250) or len(pts) < 2 or (conf is not None and not 0 <= conf <= 1):
        raise ProviderError("Provider values are out of range")
    return {"speed_kmh": v, "freeflow_kmh": ff, "travel_time_s": d.get("currentTravelTime"), "freeflow_travel_time_s": d.get("freeFlowTravelTime"),
            "confidence": conf, "road_closure": d.get("roadClosure"), "coordinates": pts, "fetched_at": fetched_at, "timestamp_source": "fetched_at",
            "fragment_hash": hashlib.sha256(json.dumps(pts).encode()).hexdigest()[:24]}


class TomTomClient:
    """`ledger.reserve()` must return False when the monthly budget is used up. Every attempt counts, including retries."""

    def __init__(self, key, ledger, http=None, sleep=time.sleep, max_retries=2, max_wait=120):
        if not key:
            raise AuthError("TOMTOM_API_KEY is not set")
        self._key, self.ledger, self.sleep, self.max_retries, self.max_wait = key, ledger, sleep, max_retries, max_wait
        self.http = http or httpx.Client(timeout=10)

    def flow(self, lat, lon):
        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            raise ProviderError("Invalid coordinates")
        for k in range(self.max_retries + 1):
            if not self.ledger.reserve():
                raise QuotaError("Monthly request budget reached")
            wait, r = 2.0 * 2**k, None
            try:
                r = self.http.get(URL, params={"point": f"{lat:.6f},{lon:.6f}", "unit": "kmph", "key": self._key})
            except httpx.HTTPError as e:
                err = f"Network error: {type(e).__name__}"  # never include the URL
            if r is not None:
                if r.status_code == 200:
                    try:
                        out = parse(r.json(), datetime.now(timezone.utc))
                    except ValueError:
                        self.ledger.done(False); raise ProviderError("Provider returned invalid JSON") from None
                    except ProviderError:
                        self.ledger.done(False); raise
                    self.ledger.done(True)
                    return out
                err = f"HTTP {r.status_code}"
                if r.status_code in (401, 403):
                    self.ledger.done(False); raise AuthError(f"Provider refused the key ({err})")
                if r.status_code == 429:
                    ra = r.headers.get("Retry-After", "")
                    wait = float(ra) if ra.isdigit() else wait
                elif r.status_code < 500:
                    self.ledger.done(False); raise ProviderError(err)
            self.ledger.done(False)
            if k == self.max_retries or wait > self.max_wait:
                raise (QuotaError if r is not None and r.status_code == 429 else ProviderError)(err)
            self.sleep(wait)


def _heading(line, d):
    import math
    a, b = line.interpolate(max(0, d - 10)), line.interpolate(min(line.length, d + 10))
    return math.degrees(math.atan2(b.y - a.y, b.x - a.x))


def _merge(g):
    if g.geom_type == "LineString":
        return g
    m = shapely.line_merge(g, directed=True)
    return m if m.geom_type == "LineString" else max(shapely.get_parts(m), key=lambda p: p.length)


def match(segment, fragment_lonlat, others=(), max_dist=20, max_angle=35):
    """Compare a provider fragment with a directed road at the road's midpoint (metres)."""
    f, s = to_m(LineString(fragment_lonlat)), _merge(segment)
    mid = s.interpolate(.5, normalized=True)
    ang = lambda x: abs((x + 180) % 360 - 180)
    fh = _heading(f, f.project(mid))
    dist, diff = f.distance(mid), ang(fh - _heading(s, s.length / 2))
    overlap = s.intersection(f.buffer(max_dist)).length / s.length
    status = "accepted" if dist <= max_dist and diff <= max_angle else "rejected"
    if status == "accepted":
        foot = f.interpolate(f.project(mid))
        for o in others:
            o = _merge(o)
            if o.distance(foot) < dist and ang(fh - _heading(o, o.project(foot))) <= max_angle:
                status = "ambiguous"  # a parallel road with the same direction is closer
                break
    return {"status": status, "distance_m": dist, "heading_diff_deg": diff, "overlap": overlap}
