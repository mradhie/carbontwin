"""Train and backtest the traffic forecast.

--source demo      synthetic pipeline test; writes frontend/public/demo/forecast.json
--source postgis   authorised real data; writes artifacts/ and refuses if the gate fails
"""
import argparse, json, platform
from datetime import timedelta
import _bootstrap
import numpy as np
from app.forecast import pipeline as fp
from app.timeutil import iso


def run(store, segs, start, y_by_target, training_authorised, synthetic, seed):
    names = sorted({s["road_class"] for s in segs})
    out = {"targets": {}, "segments": {s["segment_id"]: {} for s in segs}}
    for tgt, y in y_by_target.items():
        rows = np.isfinite(y).mean(axis=1) > 0
        g = fp.eligibility(y[rows], training_authorised, synthetic)
        g["segments_with_data"], g["segments_total"] = int(rows.sum()), len(segs)
        rec = {"gate": g, "unit": "km/h" if tgt == "speed" else "veh/h"}
        out["targets"][tgt] = rec
        if not g["can_train"]:
            continue
        ids = [s["segment_id"] for s, r in zip(segs, rows) if r]
        cls = np.array([names.index(s["road_class"]) for s, r in zip(segs, rows) if r])
        bt, model = fp.backtest(y[rows], cls, seed)
        bt["test_by_class"] = {names[int(k)]: v for k, v in bt["test_by_class"].items()}
        sample = bt.pop("sample")
        rec.update(bt)
        out["backtest_start_utc"] = iso(start + timedelta(hours=sample["start_index"]))
        for i, s in enumerate(ids):
            out["segments"][s][tgt + "_backtest"] = [round(float(v), 1) if np.isfinite(v) else None for v in sample["prediction"][i]]
        p, sm = fp.issue(y[rows], cls, bt["chosen"], seed)
        hw = np.repeat(bt["interval"]["relative_half_width_by_day"], 24)
        for i, s in enumerate(ids):
            d = 1
            out["segments"][s][tgt] = [round(float(v), d) if np.isfinite(v) else None for v in p[i]]
            out["segments"][s][tgt + "_half_width"] = [round(float(v), d) if np.isfinite(v) else None for v in hw * sm[i]]
        rec["model"] = model
    return out


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--source", choices=["demo", "postgis"], default="demo"); ap.add_argument("--seed", type=int, default=2027)
    a = ap.parse_args()
    import sklearn, xgboost, joblib
    if a.source == "demo":
        from app.db.demo_store import DemoStore
        st = DemoStore(); auth, syn = False, True
        segs, t0, H = st._roads, st.t0, st._t["hours"]
        arr = lambda k: np.array([[np.nan if v is None else v for v in ((st._t["segments"][s["segment_id"]] or {}).get(k) or [None] * H)] for s in segs], float)
        ys = {"speed": arr("speed"), "volume": arr("volume")}
    else:
        from app.config import settings
        from app.db.postgis_store import PostgisStore
        cfg = settings(); st = PostgisStore(cfg.database_url, "real"); auth, syn = cfg.traffic_model_training_authorised, False
        segs, t0, ys = st.training_arrays()
        H = ys["speed"].shape[1]
    out = run(st, segs, t0, ys, auth, syn, a.seed)
    trained = [k for k, v in out["targets"].items() if "chosen" in v]
    serve = trained and all(out["targets"][k]["gate"]["can_serve_as_prediction"] for k in trained)
    models = {k: out["targets"][k].pop("model") for k in trained}
    issued = t0 + timedelta(hours=H)
    out = {"status": "synthetic_pipeline_test" if syn and trained else "validated_forecast" if serve else "unavailable",
           "reason": "; ".join(sorted({r for v in out["targets"].values() for r in v["gate"]["reasons"]})),
           "issued_at_utc": iso(issued), "horizon_hours": fp.HORIZON, "volume_rel_low": .9, "volume_rel_high": 1.1,
           "training_data": {"start_utc": iso(t0), "end_utc": iso(issued), "manifest": [d["sha256"] for d in st.manifest["datasets"] if d["file"] == "traffic.json"] if syn else None},
           "features": fp.FEATURES, "params": fp.PARAMS, "seed": a.seed,
           "versions": {"python": platform.python_version(), "xgboost": xgboost.__version__, "sklearn": sklearn.__version__, "numpy": np.__version__}, **out}
    if syn:
        from app.db.demo_store import DEMO_DIR
        (DEMO_DIR / "forecast.json").write_text(json.dumps(out, separators=(",", ":")))
    else:
        d = _bootstrap.ROOT / "artifacts"; d.mkdir(exist_ok=True)
        (d / "forecast.json").write_text(json.dumps(out)); joblib.dump(models, d / "forecast_models.joblib")
    print("status:", out["status"], "|", out["reason"])
    for k in trained:
        t = out["targets"][k]
        print(k, "chosen:", t["chosen"], "| test MAE", {m: round(v["mae"], 2) for m, v in t["test"].items()}, "| skill", round(t["xgboost_skill_vs_baseline"], 3), "| 90% interval test coverage", round(t["interval"]["test_coverage"], 3))


if __name__ == "__main__":
    main()
