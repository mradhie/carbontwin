# CarbonTwin

Vehicle CO2 and vegetation carbon for Johor Bahru district, Malaysia, on open data. English and Malay.

| Page | File | Use |
|---|---|---|
| Analysis | `index.html` | Pick, draw or upload an area; set year and speed; see results, live view, scenario; export |
| Story | `story.html` | Scroll through the findings on a full-screen map |
| Dashboard | `dashboard.html` | Figures, map, charts, top roads and sources for one place; printable |

**What is real and what is modelled**

- Official daily traffic counts, 2016-2025, exist for two corridors here: Jalan Skudai (JR204) and Pasir Gudang (JR218).
- Other trunk and primary roads use the median of the 12 Johor stations. That is a model.
- Expressways, secondary and tertiary roads have no published count and are left out unless you enter a volume.
- Average speed is an assumption (40 km/h by default). A visitor's own TomTom key replaces it with live speed. There is no live vehicle count.
- Land cover (2021), biomass (2023), land use and roads are open data. Sources: `docs/DATA_SOURCES_AND_LICENSES.md`.

## Run the site (no key, no database)

```powershell
cd frontend
npm ci
npm run dev        # http://localhost:5173
```

With XAMPP: run `npm run build` in `frontend`, start Apache, open http://localhost/CarbonTwin/. The root `.htaccess` blocks everything except the build.

## Rebuild the data

Download the Malaysia-Singapore-Brunei extract from https://download.geofabrik.de/asia/ then:

```powershell
backend\.venv\Scripts\python scripts\build_real_data.py --osm C:\path\malaysia-singapore-brunei-261222.osm.pbf --osm-date 2026-12-22
```

## Optional API

A separate FastAPI/PostGIS service for importing your own hourly traffic, forecasting and private data. The public site does not use it. Its bundled test data in `backend/demo_data` are synthetic.

```powershell
python -m venv backend\.venv          # Python 3.11
backend\.venv\Scripts\pip install -r backend\requirements.lock
cd backend
.venv\Scripts\python -m uvicorn app.main:app --port 8000   # http://127.0.0.1:8000/docs
```

On Linux use `backend/.venv/bin/python`. Without `DATABASE_URL` the API serves the demo files.

With PostGIS: copy `.env.example` to `.env`, set `POSTGRES_PASSWORD` (letters and digits only, because it goes into a URL), then `docker compose up --build`.

## Tests

```powershell
cd backend;  .venv\Scripts\python -m pytest -q     # add TEST_DATABASE_URL (name must end in _test; it is wiped) for PostGIS tests
cd frontend; npm test; npm run build; npx playwright test
```

After changing the API test data, run `scripts/generate_demo.py`, then `scripts/train_forecast.py`.

## Documents

`docs/METHODS.md`, `docs/VALIDATION_REPORT.md`, `docs/USER_GUIDE.md`, `docs/DATA_DICTIONARY.md`, `docs/DATA_SOURCES_AND_LICENSES.md`, `docs/API_GUIDE.md`, `docs/DEPLOYMENT.md`, `docs/ARCGIS_EXPERIENCE_BUILDER.md`, `docs/EYSA_DEMO_SCRIPT.md`, `DECISION_LOG.md`.
