import logging
import httpx
import pytest
from shapely.geometry import LineString, shape
from app.config import Settings
from app.ingestion.collector import MemoryLedger, blocked_reason
from app.providers.tomtom import AuthError, ProviderError, QuotaError, TomTomClient, match
from app.spatial.core import to_ll

KEY = "SECRETKEY123"
BODY = {"flowSegmentData": {"-version": "x", "frc": "FRC2", "currentSpeed": 41, "freeFlowSpeed": 70, "currentTravelTime": 153, "freeFlowTravelTime": 90, "confidence": 0.59,
                            "roadClosure": False, "coordinates": {"coordinate": [{"latitude": 1.55, "longitude": 103.63}, {"latitude": 1.55, "longitude": 103.64}]}}}


def client(replies, budget=100):
    it, waits, seen = iter(replies), [], []

    def h(r):
        seen.append(r); x = next(it)
        if isinstance(x, Exception):
            raise x
        return x
    led = MemoryLedger(budget)
    return TomTomClient(KEY, led, httpx.Client(transport=httpx.MockTransport(h)), waits.append), led, waits, seen


def test_parse_and_request():
    c, led, _, seen = client([httpx.Response(200, json=BODY)])
    o = c.flow(1.55, 103.63)
    assert (o["speed_kmh"], o["freeflow_kmh"], o["confidence"], o["timestamp_source"]) == (41, 70, .59, "fetched_at")
    assert seen[0].url.params["point"] == "1.550000,103.630000" and (led.attempted, led.ok) == (1, 1)
    assert not {"volume", "count", "flow"} & set(o)


def test_retry_after_and_quota():
    c, led, waits, _ = client([httpx.Response(429, headers={"Retry-After": "7"}), httpx.Response(503), httpx.Response(200, json=BODY)])
    c.flow(1.55, 103.63)
    assert waits == [7, 4] and led.attempted == 3
    c, led, _, seen = client([httpx.Response(500)] * 9, budget=2)
    with pytest.raises(QuotaError):
        c.flow(1.55, 103.63)
    assert len(seen) == 2
    c, *_ = client([httpx.Response(429, headers={"Retry-After": "9999"})])
    with pytest.raises(QuotaError):
        c.flow(1.55, 103.63)


@pytest.mark.parametrize("code", [401, 403])
def test_auth_stops(code):
    c, led, *_ = client([httpx.Response(code)] * 3)
    with pytest.raises(AuthError):
        c.flow(1.55, 103.63)
    assert led.attempted == 1


def test_failures_give_no_values_and_no_key(caplog):
    caplog.set_level(logging.DEBUG)
    bad = {"flowSegmentData": {**BODY["flowSegmentData"], "currentSpeed": 900}}
    for reps in ([httpx.ConnectTimeout("t")] * 3, [httpx.Response(500)] * 3, [httpx.Response(200, json={})], [httpx.Response(200, json=bad)], [httpx.Response(200, text="<x>")], [httpx.Response(400)]):
        c, *_ = client(reps)
        with pytest.raises(ProviderError) as e:
            c.flow(1.55, 103.63)
        assert KEY not in str(e.value)
    assert KEY not in "".join(r.getMessage() for r in caplog.records if r.name.startswith(("app", "httpx")))
    c, _, _, seen = client([])
    with pytest.raises(ProviderError):
        c.flow(999, 0)
    assert not seen


def test_matching():
    s = LineString([(350000, 170000), (351000, 170000)])
    ll = lambda pts: list(to_ll(LineString(pts)).coords)
    assert match(s, ll([(350000, 170005), (351000, 170005)]))["status"] == "accepted"
    assert match(s, ll([(351000, 170005), (350000, 170005)]))["status"] == "rejected"      # opposite direction
    assert match(s, ll([(350000, 170200), (351000, 170200)]))["status"] == "rejected"      # too far
    par = LineString([(350000, 170012), (351000, 170012)])
    assert match(s, ll([(350000, 170011), (351000, 170011)]), [par])["status"] == "ambiguous"


def test_flags_block_collector():
    base = dict(_env_file=None, tomtom_api_key="k", project="real", database_url="x")
    assert "ENABLED" in blocked_reason(Settings(**base))
    assert "RETENTION" in blocked_reason(Settings(**base, traffic_collector_enabled=True))
    assert blocked_reason(Settings(**base, traffic_collector_enabled=True, traffic_retention_authorised=True)) is None
