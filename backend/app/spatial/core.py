"""Geometry in WGS84 lon/lat outside, EPSG:32648 metres inside."""
import math
import numpy as np
import shapely
from pyproj import Transformer
from shapely.geometry import LineString, MultiLineString, MultiPolygon, box, mapping, shape
from shapely import transform
from shapely.ops import unary_union
from shapely.validation import explain_validity

METRIC = 32648
_f = Transformer.from_crs(4326, METRIC, always_xy=True).transform
_i = Transformer.from_crs(METRIC, 4326, always_xy=True).transform
MAX_VERTICES = 2000


class AoiError(ValueError):
    pass


def to_m(g):
    return transform(g, _f, interleaved=False)


def to_ll(g):
    return transform(g, _i, interleaved=False)


def parse_aoi(gj: dict, max_km2: float = 100.0):
    """Return (metric geometry, notes). Invalid shapes are rejected, never silently repaired."""
    if not isinstance(gj, dict) or gj.get("type") not in ("Polygon", "MultiPolygon"):
        raise AoiError("AOI must be a GeoJSON Polygon or MultiPolygon")
    polys = [gj.get("coordinates")] if gj["type"] == "Polygon" else gj.get("coordinates")
    n = 0
    try:
        for p in polys:
            if not p:
                raise AoiError("AOI is empty")
            for ring in p:
                if len(ring) < 4 or list(ring[0]) != list(ring[-1]):
                    raise AoiError("Each AOI ring must be closed and have at least 4 positions")
                n += len(ring)
                for c in ring:
                    x, y = float(c[0]), float(c[1])
                    if not (math.isfinite(x) and math.isfinite(y)):
                        raise AoiError("AOI has non-finite coordinates")
                    if not (102 <= x <= 105 and 0 <= y <= 4):
                        raise AoiError("AOI is outside the supported Johor region; use longitude, latitude order")
    except (TypeError, IndexError, KeyError) as e:
        raise AoiError("AOI coordinates are malformed") from e
    if not polys:
        raise AoiError("AOI is empty")
    if n > MAX_VERTICES:
        raise AoiError(f"AOI has more than {MAX_VERTICES} vertices")
    parts = [shape({"type": "Polygon", "coordinates": p}) for p in polys]
    for p in parts:
        if not p.is_valid:
            raise AoiError(f"AOI is not valid: {explain_validity(p)}")
    ms = [to_m(p) for p in parts]
    g = unary_union(ms)
    notes = []
    if len(ms) > 1 and sum(p.area for p in ms) - g.area > 0.01:
        notes.append("Overlapping AOI parts were merged, so shared area is counted once.")
    if g.area < 100:
        raise AoiError("AOI is smaller than 100 square metres")
    if g.area > max_km2 * 1e6:
        raise AoiError(f"AOI is larger than {max_km2:g} square kilometres")
    return g, notes


def lines_only(g):
    if g.is_empty:
        return None
    parts = [p for p in shapely.get_parts(g) if p.geom_type in ("LineString", "LinearRing") and p.length > 1e-6]
    if not parts and g.geom_type == "LineString" and g.length > 1e-6:
        parts = [g]
    return MultiLineString([LineString(p.coords) for p in parts]) if parts else None


def polys_only(g):
    parts = [p for p in shapely.get_parts(g) if p.geom_type == "Polygon" and p.area > 0]
    return MultiPolygon(parts)


def clip_line(line_m, aoi_m):
    """Clipped MultiLineString or None. Zero-length contact is dropped."""
    return lines_only(line_m.intersection(aoi_m))


def grid_cells(aoi_m, size: int, limit: int = 2500):
    x0, y0, x1, y1 = aoi_m.bounds
    cs = range(math.floor(x0 / size), math.ceil(x1 / size))
    rs = range(math.floor(y0 / size), math.ceil(y1 / size))
    if len(cs) * len(rs) > limit:
        raise AoiError("Reporting grid is too fine for this AOI")
    out = []
    for r in rs:
        for c in cs:
            b = box(c * size, r * size, (c + 1) * size, (r + 1) * size)
            a = b.intersection(aoi_m)
            if a.area > 1e-6:
                out.append((f"{c}_{r}", b, a))
    return out


def geojson_ll(g_m):
    return mapping(to_ll(g_m))


def raster_pieces(cells_m, agb, se, aoi_m):
    """Exact pixel/AOI overlap. cells_m: array of pixel footprints in metres. NoData = NaN."""
    shapely.prepare(aoi_m)
    keep = shapely.intersects(cells_m, aoi_m)
    c, v, s = cells_m[keep], np.asarray(agb, float)[keep], np.asarray(se, float)[keep]
    p = shapely.intersection(c, aoi_m)
    a = shapely.area(p) / 1e4
    k = a > 0
    return p[k], a[k], v[k], s[k]
