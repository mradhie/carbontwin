"""1-168 h traffic forecast: XGBoost against three baselines, with leakage-safe features.

A forecast issued at hour index o may use bins < o only. Lead l = 1..168 targets bin o+l-1, so the
168 h lag always lies before o."""
import numpy as np
import pandas as pd

HORIZON, WEEK = 168, 168
GATE = {"min_hours": 8 * WEEK, "min_coverage": 0.8, "min_test_hours": 14 * 24}
PARAMS = dict(n_estimators=250, max_depth=5, learning_rate=0.06, subsample=0.8, colsample_bytree=0.8, min_child_weight=10, tree_method="hist", n_jobs=4)
FEATURES = ["lead", "hour_sin", "hour_cos", "dow_sin", "dow_cos", "weekend", "segment", "road_class", "lag168", "lag336", "seasonal_mean", "level_ratio"]
MODELS = ["persistence", "last_week", "seasonal_median", "xgboost"]


def eligibility(y, training_authorised, synthetic):
    """y: array(segments, hours) with NaN for missing."""
    hours, cov = y.shape[1], float(np.isfinite(y).mean()) if y.size else 0.0
    r = []
    if synthetic:
        r.append("Data are synthetic, so results test the pipeline only")
    if not synthetic and not training_authorised:
        r.append("Model training is not authorised for this data")
    if hours < GATE["min_hours"]:
        r.append(f"Only {hours} h of history; {GATE['min_hours']} h are needed")
    if cov < GATE["min_coverage"]:
        r.append(f"Coverage is {cov:.0%}; {GATE['min_coverage']:.0%} is needed")
    enough = hours >= GATE["min_hours"] and cov >= GATE["min_coverage"]
    return {"hours": hours, "coverage": cov, "can_train": enough and (synthetic or training_authorised),
            "can_serve_as_prediction": enough and training_authorised and not synthetic, "reasons": r}


def frame(y, cls, origin, hour0_dow=0, with_target=True):
    """Rows for one origin. Index 0 of y is local Monday 00:00 when hour0_dow=0."""
    S, H = y.shape
    if origin < 4 * WEEK:
        raise ValueError("origin needs four weeks of history")
    past = y[:, :origin]                      # nothing at or after the origin is visible
    t = origin + np.arange(HORIZON)
    lag = np.stack([past[:, t - k * WEEK] for k in (1, 2, 3, 4)])
    with np.errstate(all="ignore"):
        import warnings
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", RuntimeWarning)
            sm, med = np.nanmean(lag, axis=0), np.nanmedian(lag, axis=0)
            level = np.nanmean(past[:, -24:], axis=1) / np.nanmean(np.stack([past[:, origin - 24 - k * WEEK:origin - k * WEEK] for k in (1, 2, 3)]), axis=(0, 2))
    last = pd.DataFrame(past.T).ffill(limit=24).iloc[-1].to_numpy()
    h, d = t % 24, (t // 24 + hour0_dow) % 7
    rep = lambda a: np.tile(a, S)
    f = pd.DataFrame({"lead": rep(t - origin + 1), "hour_sin": rep(np.sin(h * np.pi / 12)), "hour_cos": rep(np.cos(h * np.pi / 12)),
                      "dow_sin": rep(np.sin(d * 2 * np.pi / 7)), "dow_cos": rep(np.cos(d * 2 * np.pi / 7)), "weekend": rep((d >= 5).astype(int)),
                      "segment": np.repeat(np.arange(S), HORIZON), "road_class": np.repeat(cls, HORIZON), "lag168": lag[0].ravel(), "lag336": lag[1].ravel(),
                      "seasonal_mean": sm.ravel(), "level_ratio": np.repeat(level, HORIZON)})
    f["persistence"], f["last_week"], f["seasonal_median"] = np.repeat(last, HORIZON), lag[0].ravel(), med.ravel()
    f["origin"] = origin
    if with_target:
        f["y"] = y[:, t].ravel()
    return f


def fit(df, seed):
    from xgboost import XGBRegressor
    d = df[np.isfinite(df.y) & np.isfinite(df.seasonal_mean) & (df.seasonal_mean > 0)]
    # Target is the ratio to the known seasonal mean, so large roads do not dominate.
    return XGBRegressor(random_state=seed, **PARAMS).fit(d[FEATURES], d.y / d.seasonal_mean, sample_weight=d.seasonal_mean)


def predict(m, df):
    return np.maximum(0, m.predict(df[FEATURES]) * df.seasonal_mean.to_numpy())


def score(df, col):
    d = df[np.isfinite(df.y) & np.isfinite(df[col])]
    e = d[col] - d.y
    return {"mae": float(e.abs().mean()), "rmse": float(np.sqrt((e**2).mean())), "bias": float(e.mean()), "n": int(len(d))}


def backtest(y, cls, seed=2027, alpha=0.1):
    """Chronological: train origins, then a calibration week pair, then an untouched 14-day test."""
    H = y.shape[1] // 24 * 24
    test = [H - 2 * WEEK, H - WEEK]
    calib = [H - 4 * WEEK, H - 3 * WEEK]
    train = list(range(4 * WEEK, calib[0] - HORIZON + 1, 24))
    if not train:
        raise ValueError("not enough history for a chronological split")
    mk = lambda os: pd.concat([frame(y, cls, o) for o in os], ignore_index=True)
    tr, ca, te = mk(train), mk(calib), mk(test)
    m = fit(tr, seed)
    ca["xgboost"], te["xgboost"] = predict(m, ca), predict(m, te)
    val = {k: score(ca, k) for k in MODELS}
    metrics = {k: score(te, k) for k in MODELS}
    base = min(MODELS[:3], key=lambda k: val[k]["mae"])
    # XGBoost is served only if it beats the baseline picked on calibration data in BOTH blocks.
    # The test block can only demote the model to that baseline, never promote it.
    chosen = "xgboost" if val["xgboost"]["mae"] < val[base]["mae"] and metrics["xgboost"]["mae"] < metrics[base]["mae"] else base
    day = lambda d: ((d.lead - 1) // 24).to_numpy()
    r = ((ca[chosen] - ca.y).abs() / ca.seasonal_mean).to_numpy()
    q = []
    for k in range(7):
        x = r[(day(ca) == k) & np.isfinite(r)]
        q.append(float(np.quantile(x, min(1.0, np.ceil((len(x) + 1) * (1 - alpha)) / len(x)), method="higher")))
    w = np.array(q)[day(te)] * te.seasonal_mean
    ok = np.isfinite(te.y) & np.isfinite(te[chosen])
    hr = (te.origin + te.lead - 1) % 24
    n = y.shape[0]
    last = te[te.origin == test[-1]]
    sample = {"start_index": test[-1], "prediction": last[chosen].to_numpy().reshape(n, HORIZON)}
    return {"sample": sample, "split": {"train_origins": [train[0], train[-1]], "train_targets_end": train[-1] + HORIZON, "calibration_origins": calib, "test_origins": test, "test_hours": 2 * WEEK},
            "validation": val, "test": metrics, "baseline": base, "chosen": chosen, "xgboost_skill_vs_baseline": 1 - metrics["xgboost"]["mae"] / metrics[base]["mae"],
            "test_by_lead": {n: {k: score(te[te.lead.between(a, b)], k) for k in MODELS} for n, a, b in (("1 h", 1, 1), ("24 h", 24, 24), ("day 1", 1, 24), ("day 7", 145, 168))},
            "test_by_class": {str(c): score(te[te.road_class == c], chosen) for c in sorted(set(cls))},
            "test_by_time": {"day 07-19": score(te[hr.between(7, 18)], chosen), "night 19-07": score(te[~hr.between(7, 18)], chosen)},
            "interval": {"target": 1 - alpha, "relative_half_width_by_day": q,
                         "test_coverage": float((np.abs(te[chosen] - te.y) <= w)[ok].mean())}}, m


def issue(y, cls, chosen, seed=2027):
    """Refit on all complete origins and predict the 168 h after the last bin."""
    H = y.shape[1]
    f = frame(y, cls, H, with_target=False)
    if chosen == "xgboost":
        f["xgboost"] = predict(fit(pd.concat([frame(y, cls, o) for o in range(4 * WEEK, H - HORIZON + 1, 24)], ignore_index=True), seed), f)
    return f[chosen].to_numpy().reshape(y.shape[0], HORIZON), f.seasonal_mean.to_numpy().reshape(y.shape[0], HORIZON)
