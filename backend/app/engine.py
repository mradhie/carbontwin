"""AOI analysis. The browser demo engine (frontend/src/engine/demoEngine.ts) follows the same steps
and is checked against this module by a parity fixture."""
from collections import defaultdict
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo
import numpy as np
import shapely
from shapely.ops import unary_union
from .models import traffic_emission as te, carbon_stock as cs, sequestration as sq, balance as bal
from .spatial import core as sp
from .timeutil import UTC, day_type, hour_bins, iso, parse_utc, period

METHOD_VERSION = "1.0"
MIN_COVERAGE = 0.8  # engineering safeguard: below this, no balance is shown
TZ = "Asia/Kuala_Lumpur"


def _n(x):
    return None if x is None or (isinstance(x, float) and not np.isfinite(x)) else float(x)


def profile_traffic(store, roads, bins):
    p = store.profiles
    out = {}
    local = [t.astimezone(ZoneInfo(TZ)) for t, _ in bins]
    for r in roads:
        c = r["road_class"]
        aadt = r.get("aadt") or p["aadt_by_class"].get(c)
        n = len(bins)
        if aadt is None or c not in p["vehicle_share"]:
            out[r["segment_id"]] = {"speed": np.full(n, np.nan), "volume": np.full((len(p["categories"]), n), np.nan), "provenance": "missing"}
            continue
        q = np.zeros((len(p["categories"]), n)); v = np.full(n, np.nan)
        for i, t in enumerate(local):
            d = day_type(t)
            ok = p["valid_from"] <= t.date().isoformat() <= p["valid_to"]
            for k, s in enumerate(p["vehicle_share"][c]):
                q[k, i] = te.aadt_flow(aadt, p["day_multiplier"][d], p["hour_share"][d][t.hour], s) if ok else np.nan
            if ok and r.get("free_flow_kmh"):
                v[i] = r["free_flow_kmh"] * p["speed_fraction"][c][d][t.hour]
        out[r["segment_id"]] = {"speed": v, "volume": q, "provenance": "modelled_profile"}
    return out, (p["volume_rel_low"], p["volume_rel_high"])


def segment_emissions(length_km, tr, hours, ef, cats, method="speed_dependent"):
    """kg per category and bin (NaN = missing), plus a reason code per bin."""
    q, v = tr["volume"], tr["speed"]
    if not cats or any(c not in ef["categories"] for c in cats):
        return np.full((len(cats), len(hours)), np.nan), np.full(len(hours), "missing_emission_factor")
    if method == "constant":
        f = np.array([[ef["categories"][c]["constant_kg_per_vkm"]] * q.shape[1] for c in cats])
    else:
        f = np.array([te.interp_factor(v, ef["speeds_kmh"], ef["categories"][c]["factors_kg_per_vkm"]) for c in cats])
    with np.errstate(invalid="ignore"):
        e = te.emission_kg(length_km, q, hours, f)
        zero = np.nansum(q, axis=0) == 0
    no_q = np.isnan(q).any(axis=0)
    e[:, zero & ~no_q] = 0.0
    bad = np.isnan(e).any(axis=0)
    e[:, bad] = np.nan
    reason = np.where(~bad, "ok", np.where(no_q, "missing_volume", np.where(np.isnan(v), "missing_speed", "speed_outside_factor_range")))
    return e, reason


def plain(o):
    """numpy scalars to JSON types; NaN to null."""
    if isinstance(o, dict):
        return {str(k): plain(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [plain(v) for v in o]
    if isinstance(o, np.generic):
        o = o.item()
    return None if isinstance(o, float) and not np.isfinite(o) else o


def _status(frac):
    return "unavailable" if frac <= 0 else "complete" if frac >= 1 - 1e-9 else "partial"


def analyse(store, req, now=None, max_km2=100.0):
    now = now or datetime.now(UTC)
    mode = req["traffic_mode"]
    aoi, notes = sp.parse_aoi(req["aoi"], max_km2)
    inside = aoi.intersection(store.coverage).area / aoi.area
    if inside <= 0:
        raise sp.AoiError("AOI is outside the available data area")
    if inside < 1 - 1e-6:
        notes.append(f"Only {inside:.1%} of the AOI is inside the available data area. Results cover that part only.")
    is_rate = mode == "current"
    truncated = False
    if is_rate:
        t = store.latest_bin(now)
        if t is None:
            raise ValueError("No current traffic record is available")
        a, b = t, t + timedelta(hours=1)
        notes.append(f"Rate for the latest stored hour ({iso(a)}), not a period total.")
    else:
        d = lambda k: date.fromisoformat(req[k]) if isinstance(req[k], str) else req[k]
        a, b, truncated = period(d("start_date"), d("end_date"), req.get("timezone", TZ), req.get("start_hour", 0), req.get("end_hour", 24),
                                 now=now, future=mode == "forecast")
    if truncated:
        notes.append("The period includes today, so it stops at the current time.")
    bins = hour_bins(a, b)
    hours = np.array([h for _, h in bins])
    ha = aoi.area / 1e4

    # --- traffic ---
    clipped = []
    for r in store.roads(aoi):
        g = sp.clip_line(r["geom"], aoi)
        if g is not None:
            clipped.append((r, g))
    clipped.sort(key=lambda x: x[0]["segment_id"])
    ids = [r["segment_id"] for r, _ in clipped]
    if mode == "estimated_profile":
        tr, (ql, qh) = profile_traffic(store, [r for r, _ in clipped], bins)
    elif mode == "forecast":
        tr, (ql, qh) = forecast_traffic(store, [r for r, _ in clipped], bins)
    else:
        tr, (ql, qh) = store.traffic(ids, bins)
    ef, cats = store.factors["emission"], store.profiles["categories"]
    method = req.get("ef_method", "speed_dependent")
    segs, series, cov_series = [], np.zeros(len(bins)), np.zeros(len(bins))
    by_cat, by_class, len_class, reasons = np.zeros(len(cats)), defaultdict(float), defaultdict(float), defaultdict(float)
    exp = cov = sp_cov = vo_cov = 0.0
    for r, g in clipped:
        L = g.length / 1000
        x = tr[r["segment_id"]]
        e, why = segment_emissions(L, x, hours, ef, cats, method)
        ok = why == "ok"
        kh = L * hours
        exp += kh.sum(); cov += kh[ok].sum()
        sp_cov += kh[~np.isnan(x["speed"])].sum(); vo_cov += kh[~np.isnan(x["volume"]).any(axis=0)].sum()
        for k in set(why) - {"ok"}:
            reasons[str(k)] += kh[why == k].sum()
        ee = np.nan_to_num(e)
        series += ee.sum(axis=0); cov_series += np.where(ok, kh, 0)
        by_cat += ee.sum(axis=1)
        tot = float(ee.sum()) if ok.any() else None
        by_class[r["road_class"]] += tot or 0.0
        len_class[r["road_class"]] += L
        v = x["speed"]; mv = float(np.nanmean(v)) if (~np.isnan(v)).any() else None
        hq = x["volume"].sum(axis=0)
        segs.append({"segment_id": r["segment_id"], "name": r.get("name"), "road_class": r["road_class"], "direction": r.get("direction"),
                     "length_km": L, "mean_speed_kmh": mv, "free_flow_kmh": r.get("free_flow_kmh"),
                     "congestion_index": te.congestion_index(mv, r.get("free_flow_kmh")),
                     "vehicles": _n(float(np.nansum(hq * hours))) if (~np.isnan(hq)).any() else None,
                     "co2_t": None if tot is None else tot / 1000,
                     "intensity_kg_km_h": None if tot is None else tot / float(kh[ok].sum()),
                     "covered_fraction": float(kh[ok].sum() / kh.sum()), "provenance": x["provenance"],
                     "geometry": sp.geojson_ll(g)})
    frac = cov / exp if exp else 0.0
    status = _status(frac)
    E = series.sum() / 1000 if cov > 0 else None
    rl, rh = ql * ef["rel_low"], qh * ef["rel_high"]
    if not clipped:
        notes.append("No road in the dataset crosses this AOI.")
    kmh = exp / hours.sum() if len(bins) else 0
    emissions = {"value": E, "low": None if E is None else E * rl, "high": None if E is None else E * rh,
                 "unit": "tCO2/h" if is_rate else "tCO2/period", "status": status, "range_kind": "exploratory low/high factors, not a confidence interval",
                 "per_ha": None if E is None else E / ha,
                 "by_category": {c: by_cat[i] / 1000 for i, c in enumerate(cats)} if E is not None else {},
                 "by_class": {k: v / 1000 for k, v in sorted(by_class.items())} if E is not None else {},
                 "series": [{"start": iso(t), "co2_t": series[i] / 1000 if cov_series[i] > 0 else None,
                             "covered_fraction": cov_series[i] / (kmh * hours[i]) if kmh else 0.0} for i, (t, _) in enumerate(bins)]}

    # --- vegetation and land use ---
    def areas(kind):
        d = defaultdict(list)
        for f in store.polygons(kind, aoi):
            g = f["geom"].intersection(aoi)
            if g.area > 0:
                d[f["class_code"]].append((g, f))
        return d
    lu, vg = areas("landuse"), areas("vegetation")
    vu = {c: unary_union([g for g, _ in v]) for c, v in vg.items()}
    lu_ha = {c: sum(g.area for g, _ in v) / 1e4 for c, v in sorted(lu.items())}
    vg_ha = {c: vu[c].area / 1e4 for c in sorted(vu)}
    veg_tot = sum(vg_ha.values())
    vall = unary_union(list(vu.values())) if vu else None
    veg_lu = {c: (sum(g.intersection(vall).area for g, _ in v) / 1e4 if vall is not None else 0.0) for c, v in sorted(lu.items())}
    elig = [g for v in lu.values() for g, f in v if f.get("planting_eligible")]
    eg = unary_union(elig) if elig else None
    eligible = 0.0 if eg is None else (eg.area - (eg.intersection(vall).area if vall is not None else 0)) / 1e4
    cf, classes = store.factors["carbon"]["carbon_fraction"], store.factors["carbon"]["classes"]
    vegetation = {"area_ha": veg_tot, "share_of_aoi": veg_tot / ha, "by_class_ha": vg_ha, "landuse_ha": lu_ha, "vegetation_by_landuse_ha": veg_lu,
                  "landuse_unmapped_ha": max(0.0, ha - sum(lu_ha.values())), "plantable_ha": max(0.0, eligible),
                  "woody_ha": sum(a for c, a in vg_ha.items() if classes.get(c, {}).get("woody")),
                  "vintage": store.manifest.get("vegetation_year")}

    # --- stock ---
    dens = {c: classes.get(c, {}).get("density_tc_ha") for c in vg_ha}
    alt = {"value": sum(cs.stock_from_density(vg_ha[c], d[1]) for c, d in dens.items() if d) if any(dens.values()) else None,
           "low": sum(vg_ha[c] * d[0] for c, d in dens.items() if d), "high": sum(vg_ha[c] * d[2] for c, d in dens.items() if d),
           "classes_without_factor": [c for c, d in dens.items() if not d]}
    sm = req.get("stock_method", "agb_raster")
    stock = {"value": None, "low": None, "high": None, "unit": "tC", "co2_equivalent_t": None, "method": sm, "vintage": None,
             "valid_ha": 0.0, "nodata_ha": 0.0, "coverage_fraction": 0.0, "status": "unavailable", "class_density_comparison": alt}
    pieces = None
    if sm == "agb_raster":
        bio = store.biomass(aoi)
        if bio is not None and cf:
            pieces = sp.raster_pieces(bio["cells"], bio["agb"], bio["se"], aoi)
            _, pa, pv, ps = pieces
            ok = ~np.isnan(pv)
            s0 = np.nan_to_num(ps)
            valid = pa[ok].sum()
            stock.update(vintage=bio["year"], valid_ha=float(valid), nodata_ha=float(pa[~ok].sum()), coverage_fraction=float(valid / ha))
            if valid > 0:
                stock.update(value=float(cs.stock_from_agb(pv[ok], pa[ok], cf["value"]).sum()),
                             low=float((np.maximum(pv[ok] - s0[ok], 0) * pa[ok]).sum() * cf["low"]),
                             high=float(((pv[ok] + s0[ok]) * pa[ok]).sum() * cf["high"]), status=_status(min(1.0, valid / ha)))
            if bio.get("se_missing"):
                notes.append("No biomass uncertainty layer is registered. The stock range covers carbon fraction only.")
            if bio["year"] > a.astimezone(ZoneInfo(TZ)).year:
                notes.append(f"The biomass layer ({bio['year']}) is later than the selected period.")
    elif sm == "class_density" and alt["value"] is not None:
        c_ha = sum(vg_ha[c] for c, d in dens.items() if d)
        stock.update(value=alt["value"], low=alt["low"], high=alt["high"], vintage=store.manifest.get("vegetation_year"),
                     valid_ha=c_ha, coverage_fraction=c_ha / veg_tot, status=_status(c_ha / veg_tot))
    if stock["value"] is not None:
        stock["co2_equivalent_t"] = cs.co2_equivalent(stock["value"])

    # --- removal ---
    z = ZoneInfo(req.get("timezone", TZ))
    yrs = sq.year_fraction(a.astimezone(z), b.astimezone(z))
    rates = {c: classes.get(c, {}).get("rate_tco2_ha_yr") for c in vg_ha}
    rated = sum(vg_ha[c] for c, r in rates.items() if r)
    rem = {"value": None, "low": None, "high": None, "unit": "tCO2/period", "status": "unavailable", "coverage_fraction": rated / veg_tot if veg_tot else 0.0,
           "classes_without_factor": [c for c, r in rates.items() if not r], "by_class": {}, "year_fraction": yrs, "basis": store.factors["carbon"]["removal_basis"]}
    if req.get("sequestration_method", "class_annual_rate") == "class_annual_rate" and rated > 0 and not is_rate:
        f = lambda i: sum(sq.removal_tco2(vg_ha[c], r[i], yrs) for c, r in rates.items() if r)
        rem.update(value=f(1), low=f(0), high=f(2), status=_status(rated / veg_tot),
                   by_class={c: sq.removal_tco2(vg_ha[c], r[1], yrs) for c, r in rates.items() if r})

    elif veg_tot == 0 and inside > 1 - 1e-6 and not is_rate and req.get("sequestration_method", "class_annual_rate") != "none":
        rem.update(value=0.0, low=0.0, high=0.0, status="complete", coverage_fraction=1.0)
        notes.append("The vegetation layer maps no vegetation in this AOI, so modelled removal is zero.")
    if rem["status"] == "partial":
        notes.append(f"Modelled removal covers {rated / veg_tot:.0%} of the vegetated area. Classes without a rate: {', '.join(rem['classes_without_factor'])}.")

    # --- balance ---
    S = rem["value"]
    why = ("A rate and a period removal cannot be compared" if is_rate else "Traffic emissions are unavailable" if E is None else
           f"Traffic coverage is below {MIN_COVERAGE:.0%}" if frac < MIN_COVERAGE else "Vegetation removal is unavailable" if S is None else None)
    if why:
        balance = {"value": None, "low": None, "high": None, "matching_ratio_pct": None, "status": "unavailable", "reason": why, "unit": "tCO2/period"}
    else:
        balance = {"value": bal.balance(E, S), "low": E * rl - rem["high"], "high": E * rh - rem["low"], "matching_ratio_pct": bal.matching_ratio(E, S),
                   "status": "complete" if status == rem["status"] == "complete" else "partial", "reason": None, "unit": "tCO2/period"}

    # --- grid ---
    grid = []
    if req.get("grid_m"):
        lines = [(g, s["co2_t"] / g.length) for (_, g), s in zip(clipped, segs) if s["co2_t"] is not None]
        for cid, cell, ga in sp.grid_cells(aoi, req["grid_m"]):
            ce = sum(g.intersection(cell).length * k for g, k in lines)
            st = None
            if pieces is not None and stock["value"] is not None:
                pg, pa, pv, _ = pieces
                w = shapely.area(shapely.intersection(pg, cell)) / 1e4
                m = ~np.isnan(pv) & (w > 0)
                st = float((w[m] * pv[m]).sum() * cf["value"]) if m.any() else None
            grid.append({"id": cid, "area_ha": ga.area / 1e4, "co2_t": ce if E is not None else None, "stock_tc": st, "geometry": sp.geojson_ll(ga)})

    return plain({"engine": "python", "method_version": METHOD_VERSION, "data_status": store.data_status, "traffic_mode": mode,
            "interval": {"start_utc": iso(a), "end_utc": iso(b), "hours": float(hours.sum()), "truncated": truncated, "timezone": req.get("timezone", TZ)},
            "aoi": {"area_ha": ha, "inside_coverage_fraction": inside},
            "network": {"directed_length_km": sum(s["length_km"] for s in segs), "by_class_km": dict(sorted(len_class.items()))},
            "coverage": {"expected_km_h": exp, "covered_km_h": cov, "fraction": frac, "speed_fraction": sp_cov / exp if exp else 0.0,
                         "volume_fraction": vo_cov / exp if exp else 0.0, "gaps_km_h": dict(sorted(reasons.items()))},
            "emissions": emissions, "segments": segs, "vegetation": vegetation, "stock": stock, "removal": rem, "balance": balance, "grid": grid, "notes": notes})


def forecast_traffic(store, roads, bins):
    fc = store.forecast
    if not fc or fc["status"] == "unavailable":
        raise ValueError("Forecast is unavailable: " + (fc or {}).get("reason", "no model has been trained"))
    t0 = parse_utc(fc["issued_at_utc"])
    cats = store.profiles["categories"]
    idx = [int((t - t0).total_seconds() // 3600) for t, _ in bins]
    if not any(0 <= i < fc["horizon_hours"] for i in idx):
        raise ValueError("The period is outside the forecast horizon")
    out = {}
    for r in roads:
        d = fc["segments"].get(r["segment_id"]) or {}
        pick = lambda k: np.array([d[k][i] if d.get(k) and 0 <= i < len(d[k]) and d[k][i] is not None else np.nan for i in idx], float)
        sh = np.array(store.profiles["vehicle_share"][r["road_class"]])
        out[r["segment_id"]] = {"speed": pick("speed"), "volume": sh[:, None] * pick("volume")[None, :], "provenance": fc["status"]}
    return out, (fc["volume_rel_low"], fc["volume_rel_high"])
