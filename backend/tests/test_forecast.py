import numpy as np
import pytest
from app.forecast import pipeline as fp


def series(weeks=12, seg=3, seed=1):
    r = np.random.default_rng(seed); t = np.arange(weeks * 168)
    return np.stack([100 * (k + 1) * (1.5 + np.sin(t * 2 * np.pi / 24)) * (1 - .3 * (t // 24 % 7 >= 5)) * np.exp(r.normal(0, .05, len(t))) for k in range(seg)])


def test_no_future_leakage():
    y = series(); o = 6 * 168
    a = fp.frame(y, np.zeros(3), o, with_target=False)
    z = y.copy(); z[:, o:] = 1e9
    assert a.equals(fp.frame(z, np.zeros(3), o, with_target=False))


def test_chronological_split_and_reproducible(monkeypatch):
    monkeypatch.setitem(fp.PARAMS, "n_estimators", 30)
    y = series()
    a, _ = fp.backtest(y, np.zeros(3), 5); b, _ = fp.backtest(y, np.zeros(3), 5)
    s = a["split"]
    assert s["train_targets_end"] <= s["calibration_origins"][0] and s["calibration_origins"][-1] + 168 <= s["test_origins"][0]
    assert a["test"] == b["test"]
    if a["test"]["xgboost"]["mae"] >= a["test"][a["baseline"]]["mae"]:
        assert a["chosen"] != "xgboost"


def test_gate():
    ok = series()
    assert fp.eligibility(ok, True, False)["can_serve_as_prediction"]
    assert not fp.eligibility(ok, False, False)["can_train"]
    assert not fp.eligibility(ok[:, :500], True, False)["can_train"]
    g = ok.copy(); g[:, ::3] = np.nan
    assert not fp.eligibility(g, True, False)["can_train"]
    e = fp.eligibility(ok, True, True)
    assert e["can_train"] and not e["can_serve_as_prediction"]


def test_demo_forecast_is_labelled(store):
    f = store.forecast
    assert f["status"] == "synthetic_pipeline_test" and f["issued_at_utc"] == "2026-12-20T16:00:00Z"
    v = f["targets"]["volume"]
    if v["test"]["xgboost"]["mae"] >= v["test"][v["baseline"]]["mae"]:
        assert v["chosen"] == v["baseline"]
