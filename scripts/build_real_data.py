"""Build the public data pack for the Johor Bahru district from open sources.

    python scripts/build_real_data.py --osm malaysia-singapore-brunei-261222.osm.pbf --osm-date 2026-12-22

Reads: a Geofabrik OSM extract (local file), ESA WorldCover 2021 and ESA CCI Biomass 2023 (remote windows).
Transcribed official tables (traffic counts, factors) are constants below, each with document and page.
Writes frontend/public/data/ and frontend/tests/reference.json (independent check from the full-resolution sources).
"""
import argparse, datetime, gzip, hashlib, json, re, sys, warnings
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'backend'))
import app  # noqa: F401  clears conflicting PROJ/GDAL variables
import geopandas as gpd, numpy as np, pandas as pd, rasterio, shapely
from rasterio.features import rasterize, geometry_mask
from rasterio.windows import from_bounds, transform as wtransform
from shapely.geometry import Point, mapping
from shapely.ops import linemerge
warnings.filterwarnings('ignore')

WC = '/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N00E102_Map.tif'
CCI = '/vsicurl/https://dap.ceda.ac.uk/neodc/esacci/biomass/data/agb/maps/v7.0/geotiff/2023/N10E100_ESACCI-BIOMASS-L4-AGB{}-MERGED-100m-2023-fv7.0.tif'
MOT = 'https://www.mot.gov.my/en/Statistik%20Tahunan%20Pengangkutan/'
YEARS = list(range(2016, 2026))
# Statistik Pengangkutan Malaysia 2025, Table 1.12 (PDF page 54). Source there: Ministry of Works.
ADT = {
 'JR102': ('Batu Pahat-Muar', [18177,23564,23698,24753,21916,24421,28202,18195,26322,31377]),
 'JR105': ('(no location given)', [14554,15723,15778,16114,13978,11822,20931,30760,20290,22180]),
 'JR108': ('Yong Peng-Segamat', [9733,11199,11274,11702,9957,13665,13508,10695,11356,12442]),
 'JR204': ('Jalan Skudai', [110498,145079,149199,88738,77841,42046,96421,91208,101669,111999]),
 'JR218': ('Jalan Pelabuhan Pasir Gudang', [43134,42306,40952,41754,35961,31034,36760,34944,31654,32949]),
 'JR305': ('Johor Bahru-Ayer Hitam', [17598,20602,21216,15543,13843,11058,16181,16405,14175,15615]),
 'JR306': ('Batu Pahat-Ayer Hitam-Jemaluang', [41936,43771,45045,36704,32214,18986,32134,25543,29715,32734]),
 'JR404': ('Johor Bahru-Kota Tinggi', [18984,17601,16527,17838,14995,18645,24661,28148,23714,25661]),
 'JR501': ('Johor Bahru-Endau (north of Mersing)', [15336,15599,15459,14442,12566,8800,9347,15716,8081,8902]),
 'JR503': ('Johor Bahru-Endau (Jemaluang)', [4969,4349,4378,4252,4075,3648,5400,4820,4800,5010]),
 'JR702': ('Pontian-Batu Pahat', [16690,13050,12985,14607,12595,10766,22454,10651,20287,22348]),
 'JR801': ('Johor Bahru-Segamat-Batu Anam', [15954,16518,16819,16824,14655,7547,7644,8661,6915,7618]),
}
# Table 1.14 of the 2021-2024 editions, station JR204: car, light lorry, medium lorry, heavy lorry, bus, motorcycle (%)
MIX = {2021: [73.0,3.5,6.8,0.9,4.9,10.9], 2022: [73.7,6.8,5.4,1.5,1.6,11.1], 2023: [77.8,9.1,5.0,2.2,1.2,4.8], 2024: [69.9,6.8,5.0,1.6,1.0,15.8]}
CORRIDOR = {'Lebuhraya Skudai': 'JR204', 'Lebuhraya Pasir Gudang': 'JR218'}
CLASSES = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary']
COVER = ['outside', 'tree', 'shrub', 'grass', 'crop', 'built', 'bare', 'water', 'wetland', 'mangrove', 'oil_palm']
WCODE = {10: 1, 20: 2, 30: 3, 40: 4, 50: 5, 60: 6, 80: 7, 90: 8, 95: 9}
LANDUSE = ['unmapped', 'residential', 'commercial', 'industrial', 'institutional', 'recreation', 'agriculture', 'forest', 'construction', 'transport', 'other', 'water']
LU = {'residential': 1, 'commercial': 2, 'retail': 2, 'industrial': 3, 'port': 3, 'quarry': 3, 'garages': 3, 'institutional': 4, 'education': 4, 'religious': 4,
      'recreation_ground': 5, 'grass': 5, 'village_green': 5, 'farmland': 6, 'orchard': 6, 'farmyard': 6, 'meadow': 6, 'plant_nursery': 6, 'greenhouse_horticulture': 6, 'forest': 7,
      'construction': 8, 'brownfield': 8, 'greenfield': 8, 'railway': 9, 'military': 10, 'cemetery': 10, 'landfill': 10, 'aquaculture': 11, 'basin': 11, 'reservoir': 11}
SPOTS = {'city': ('Johor Bahru city centre', 'Pusat bandar Johor Bahru', 103.7640, 1.4627), 'skudai': ('Skudai', 'Skudai', 103.6585, 1.5373),
         'pasir-gudang': ('Pasir Gudang', 'Pasir Gudang', 103.9040, 1.4710), 'tebrau': ('Tebrau', 'Tebrau', 103.7810, 1.5560)}

def factors():
    dm, c = 0.47, 44 / 12
    def rate(lo, mid, hi): return [round(x * dm * c, 3) for x in (lo, mid, hi)]
    btr = 'Malaysia BTR1 (2024), Table SIC6.12, PDF pages 198-199'
    return {
        'vehicle': {
            'speed_kmh': {'default': 40, 'low_emission': 70, 'high_emission': 20, 'note': 'Assumed network speed. Not observed. Replaced by live speeds where available.'},
            'co2_kg_per_litre': {'petrol': 2.33955, 'diesel': 2.62818},
            'types': [
                {'id': 'car', 'fuel': 'petrol', 'abcd': [0.4519468, 0.096046026, -0.0010940781, 7.2459915e-06], 'min': 10, 'max': 130},
                {'id': 'light_lorry', 'fuel': 'diesel', 'abcd': [0.4634849, 0.1132776, -0.0016342352, 1.3835492e-05], 'min': 10, 'max': 110},
                {'id': 'medium_lorry', 'fuel': 'diesel', 'abcd': [2.6962849, 0.14305734, -0.0010340194, 1.1293151e-05], 'min': 12, 'max': 85},
                {'id': 'heavy_lorry', 'fuel': 'diesel', 'abcd': [5.6655971, 0.2942245, -0.0019493921, 1.1619187e-05], 'min': 12, 'max': 85},
                {'id': 'bus', 'fuel': 'diesel', 'abcd': [3.360187, 0.29524939, -0.0032090977, 2.3540043e-05], 'min': 12, 'max': 85},
                {'id': 'motorcycle', 'constant_kg_per_km': 0.11138}],
            'sources': ['UK DfT TAG Data Book v2.04 (Dec 2026), Table A 1.3.8: litres/km = a/v + b + c.v + d.v^2, 2015 fleet', 'UK Government GHG Conversion Factors 2026 v1.2: petrol, diesel and average motorbike, CO2 only'],
            'limit': 'UK fleet factors. No Malaysian speed-based factors were found. All cars are treated as petrol.'},
        'carbon': {
            'carbon_fraction': {'value': 0.47, 'source': 'IPCC 2006 Guidelines Vol 4, Table 4.3, tropical default'},
            'rates_tco2_ha_yr': {
                'tree': {'v': rate(4.3, 5.7, 9.1), 'source': f'{btr}: 4.3 protected area, 5.7 fallow inland forest, 9.1 inland forest'},
                'mangrove': {'v': rate(5.7, 11, 11), 'source': f'{btr}: 11 mangrove; low case uses 5.7 fallow forest'},
                'oil_palm': {'v': [round(1.79 * c, 3), round(2.06 * c, 3), round(2.06 * c, 3)], 'source': 'Malaysia BTR1 (2024), Table SIC6.15, PDF page 203: 1.79 above ground plus 0.27 roots, t C/ha/yr'}},
            'unit_note': 'BTR1 prints forest increments as "t C/ha". They are read here as t dry matter/ha/yr, because reading them as carbon would give about twice the national forest removal reported in Table SIC6.2. This is our interpretation and it is the lower one.',
            'limit': 'National forest averages applied to all mapped tree cover, including urban trees. Grass, shrub, crop and wetland have no rate.'}}

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--osm', required=True); ap.add_argument('--osm-date', required=True, help='date of the extract, YYYY-MM-DD'); a = ap.parse_args()
    out = ROOT / 'frontend/public/data'; out.mkdir(parents=True, exist_ok=True)
    def read(key, layer, **k):  # one pass over the large extract takes about 30 s, so keep the subset beside it
        c = Path(f'{a.osm}.{key}.gpkg')
        if not c.exists(): gpd.read_file(a.osm, layer=layer, **k).to_file(c)
        return gpd.read_file(c)
    adm = read('admin', 'multipolygons', where="boundary='administrative' AND name IN ('Johor Bahru','Iskandar Puteri','Medini')", bbox=(103.3, 1.2, 104.1, 1.8))
    pick = lambda n, l: adm[(adm.name == n) & (adm.admin_level == l)].geometry.iloc[0]
    D = pick('Johor Bahru', '6'); b = D.bounds; print('district', b)
    poly = read('land', 'multipolygons', where='landuse IS NOT NULL OR leisure IS NOT NULL OR aeroway IS NOT NULL OR amenity IS NOT NULL', bbox=b)
    lines = read('roads', 'lines', where='highway IN (%s)' % ','.join(f"'{c}'" for c in CLASSES), bbox=b)
    env = rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR', GDAL_HTTP_MAX_RETRY='3', GDAL_HTTP_TIMEOUT='60')

    # --- land cover (10 m) with OSM land use; every second pixel is shipped
    with env, rasterio.open(WC) as d:
        w = from_bounds(*b, d.transform).round_offsets().round_lengths()
        cov = d.read(1, window=w); tf = wtransform(w, d.transform)
    c10 = np.zeros_like(cov)
    for k, v in WCODE.items(): c10[cov == k] = v
    tags = poly.other_tags.fillna('')
    code = poly.landuse.map(LU).fillna(0).astype(int)
    code[(code == 0) & poly.leisure.isin(['park', 'golf_course', 'pitch', 'garden', 'nature_reserve', 'sports_centre', 'stadium'])] = 5
    code[(code == 0) & poly.amenity.isin(['school', 'university', 'college', 'hospital', 'place_of_worship', 'kindergarten'])] = 4
    code[(code == 0) & poly.aeroway.notna()] = 9
    lu = poly.assign(code=code)[code > 0]; lu['a'] = lu.area; lu = lu.sort_values('a', ascending=False)  # small polygons win
    l10 = rasterize(zip(lu.geometry, lu.code), out_shape=c10.shape, transform=tf, dtype='uint8')
    orch = poly[(poly.landuse == 'orchard')]; print('orchard trees tag', tags[orch.index].str.extract(r'"trees"=>"([^"]+)"')[0].value_counts(dropna=False).to_dict())
    palm = orch[tags[orch.index].str.contains('"trees"=>"oil_palm')]
    if len(palm): c10[rasterize(palm.geometry, out_shape=c10.shape, transform=tf).astype(bool) & (c10 == 1)] = 10
    c10[geometry_mask([D], c10.shape, tf)] = 0; l10[c10 == 0] = 0
    s = (c10 * 16 + l10)[::2, ::2]
    (out / 'cover.bin.gz').write_bytes(gzip.compress(s.astype('uint8').tobytes(), 9, mtime=0))
    px = tf.a; cg = dict(x0=tf.c + px / 2 - px, y0=tf.f - px / 2 + px, dx=2 * px, dy=2 * px, nx=s.shape[1], ny=s.shape[0])

    # --- biomass, native ~100 m grid
    A = []
    with env:
        for q in ('', '_SD'):
            with rasterio.open(CCI.format(q)) as d:
                w = from_bounds(*b, d.transform).round_offsets().round_lengths(); A.append(d.read(1, window=w)); bt = wtransform(w, d.transform)
    (out / 'biomass.bin.gz').write_bytes(gzip.compress(np.concatenate([x.ravel() for x in A]).astype('<u2').tobytes(), 9, mtime=0))
    bg = dict(x0=bt.c, y0=bt.f, dx=bt.a, dy=-bt.e, nx=A[0].shape[1], ny=A[0].shape[0])

    # --- roads, clipped to the district
    r = lines.copy(); r['name'] = r.name.fillna(''); r['geometry'] = r.intersection(D); r = r[~r.is_empty]
    t = r.other_tags.fillna(''); r['w'] = np.where(t.str.contains('"oneway"=>"yes"') | (r.highway == 'motorway') | t.str.contains('"junction"=>"roundabout"'), 0.5, 1.0)
    roads = []
    for (n, h, wt), g in r.groupby(['name', 'highway', 'w']):
        parts = [p for q in g.geometry for p in getattr(q, 'geoms', [q]) if p.geom_type == 'LineString']
        if not parts: continue
        m = linemerge(parts) if len(parts) > 1 else parts[0]
        for p in getattr(m, 'geoms', [m]):
            q = p.simplify(3e-5); roads.append([n, CLASSES.index(h), wt, CORRIDOR.get(n) if h in ('trunk', 'primary', 'motorway') else None, [[round(x, 5), round(y, 5)] for x, y in q.coords]])
    dump = lambda f, o: (out / f).write_text(json.dumps(o, ensure_ascii=False, separators=(',', ':')), encoding='utf8')
    dump('roads.json', {'classes': CLASSES, 'fields': ['name', 'class', 'share_of_two_way_adt', 'station', 'lonlat'], 'roads': roads})

    # --- places
    def shape(g, tol=1e-4): return json.loads(json.dumps(mapping(shapely.set_precision(g.simplify(tol), 1e-5))))
    P = [{'id': 'district', 'en': 'Johor Bahru district', 'ms': 'Daerah Johor Bahru', 'geometry': shape(D, 2e-4)},
         {'id': 'iskandar-puteri', 'en': 'Iskandar Puteri', 'ms': 'Iskandar Puteri', 'geometry': shape(pick('Iskandar Puteri', '7').intersection(D), 2e-4)},
         {'id': 'medini', 'en': 'Medini', 'ms': 'Medini', 'geometry': shape(pick('Medini', '10').intersection(D))}]
    for k, (en, ms, x, y) in SPOTS.items():
        c = gpd.GeoSeries([Point(x, y)], crs=4326).to_crs(32648).buffer(3000, 24).to_crs(4326).iloc[0].intersection(D.simplify(2e-4))
        P.append({'id': k, 'en': en + ' (3 km radius)', 'ms': ms + ' (jejari 3 km)', 'geometry': shape(c, 0)})
    dump('places.json', P)
    dump('traffic.json', {'years': YEARS, 'stations': {k: {'name': n, 'adt': v} for k, (n, v) in ADT.items()}, 'corridors': CORRIDOR, 'mix_types': ['car', 'light_lorry', 'medium_lorry', 'heavy_lorry', 'bus', 'motorcycle'], 'mix_pct': MIX,
        'modelled_classes': ['trunk', 'primary'], 'source': {'adt': 'Statistik Pengangkutan Malaysia 2025, Table 1.12 (Ministry of Works counts)', 'mix': 'Malaysia Transport Statistics 2021-2024, Table 1.14, station JR204', 'url': MOT + 'STATISTIK%20PENGANGKUTAN%20MALAYSIA%202025.pdf'}})
    dump('factors.json', factors())

    # --- independent reference from full-resolution inputs
    ref = {}; R = r.to_crs(32648)
    for p in P:
        g = shapely.geometry.shape(p['geometry']); gm = gpd.GeoSeries([g], crs=4326).to_crs(32648).iloc[0]; clip = R.intersection(gm).length / 1000
        ins = ~geometry_mask([g], c10.shape, tf); ha = gm.area / 1e4; k = np.bincount(c10[ins], minlength=11); l = np.bincount(l10[ins], minlength=12); tot = ins.sum()
        S = 8; big = ~geometry_mask([g], (A[0].shape[0] * S, A[0].shape[1] * S), bt * bt.scale(1 / S)); f = big.reshape(A[0].shape[0], S, A[0].shape[1], S).mean((1, 3)); cell = ha / f.sum()
        ref[p['id']] = {'area_ha': ha, 'cover_ha': {COVER[i]: k[i] * ha / tot for i in range(1, 11) if k[i]}, 'landuse_ha': {LANDUSE[i]: l[i] * ha / tot for i in range(12) if l[i]}, 'agb_t': float((A[0] * f).sum() * cell),
            'road_km': {c: float(clip[R.highway == c].sum()) for c in CLASSES}, 'station_adt_km': {s: float((clip * R.w)[(R.name == n) & R.highway.isin(['trunk', 'primary', 'motorway'])].sum()) for n, s in CORRIDOR.items()}}
    (ROOT / 'frontend/tests/reference.json').write_text(json.dumps(ref, indent=1))

    sha = {f.name: hashlib.sha256(f.read_bytes()).hexdigest() for f in sorted(out.iterdir()) if f.name != 'manifest.json'}
    stamp = a.osm_date
    dump('manifest.json', {'data_status': 'open_data', 'study_area': 'Johor Bahru district, Malaysia', 'built': datetime.date.today().isoformat(), 'bounds': list(b), 'cover_grid': cg, 'biomass_grid': bg, 'cover_classes': COVER, 'landuse_classes': LANDUSE, 'biomass_year': 2023, 'cover_year': 2021, 'sha256': sha, 'sources': [
        {'id': 'osm', 'title': 'OpenStreetMap: roads, land use, boundaries', 'vintage': f'Geofabrik extract, {stamp}', 'licence': 'ODbL 1.0', 'credit': '© OpenStreetMap contributors', 'url': 'https://www.openstreetmap.org/copyright'},
        {'id': 'worldcover', 'title': 'ESA WorldCover 10 m land cover v200', 'vintage': '2021', 'licence': 'CC BY 4.0', 'credit': '© ESA WorldCover project / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium', 'url': 'https://esa-worldcover.org/'},
        {'id': 'biomass', 'title': 'ESA CCI Biomass v7.0, above-ground biomass and standard deviation, 100 m', 'vintage': '2023', 'licence': 'ESA CCI data policy (free, credit required)', 'credit': 'ESA Climate Change Initiative, Biomass CCI project (Santoro, M.; Cartus, O.), via CEDA', 'url': 'https://catalogue.ceda.ac.uk/uuid/6429d1aafe1e43b9b414e4a5a7f8b903'},
        {'id': 'mot', 'title': 'Malaysia transport statistics: average daily traffic and vehicle mix', 'vintage': '2016-2025', 'licence': 'Published government statistics; values quoted with source', 'credit': 'Ministry of Transport Malaysia; Ministry of Works', 'url': 'https://www.mot.gov.my/en/media/annual-report/yearly-statistic'},
        {'id': 'tag', 'title': 'UK DfT TAG Data Book v2.04, Table A 1.3.8: fuel use by speed', 'vintage': 'Dec 2026 (2015 fleet)', 'licence': 'Open Government Licence v3.0', 'credit': 'Department for Transport', 'url': 'https://www.gov.uk/government/publications/tag-data-book'},
        {'id': 'ghg', 'title': 'UK Government GHG conversion factors 2026', 'vintage': '2026', 'licence': 'Open Government Licence v3.0', 'credit': 'UK Government', 'url': 'https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2026'},
        {'id': 'btr', 'title': "Malaysia's First Biennial Transparency Report: forest and oil palm growth", 'vintage': '2024', 'licence': 'Public UNFCCC submission; values quoted with source', 'credit': 'Government of Malaysia', 'url': 'https://unfccc.int/sites/default/files/resource/MALAYSIA%27S%20FIRST%20BIENNIAL%20TRANSPARENCY%20REPORT.pdf'}]})
    for f in sorted(out.iterdir()): print(f.name, f.stat().st_size)
    print(json.dumps(ref, indent=0)[:2500])
main()
