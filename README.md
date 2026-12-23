# CarbonTwin

Draw an area, choose dates, and get road-transport CO2, vegetation carbon stock, modelled removal, an indicative balance, a forecast and what-if scenarios.

**The bundled data are synthetic.** They do not describe Johor. Real results need your own data and sourced factors: see `docs/USER_GUIDE.md`.

## Run the demo (no key, no database)

```powershell
cd frontend
npm ci
npm run dev        # http://localhost:5173
```

With XAMPP: run `npm run build` in `frontend`, start Apache, open http://localhost/CarbonTwin/. The root `.htaccess` blocks everything except the build.

## Run the API

```powershell
python -m venv backend\.venv          # Python 3.11
backend\.venv\Scripts\pip install -r backend\requirements.lock
cd backend
.venv\Scripts\python -m uvicorn app.main:app --port 8000   # http://127.0.0.1:8000/docs
```

On Linux use `backend/.venv/bin/python`. Without `DATABASE_URL` the API serves the demo files.

With PostGIS: copy `.env.example` to `.env`, set `POSTGRES_PASSWORD` (letters and digits only, because it goes into a URL), then `docker compose up --build`.

To let the UI use the API, set `VITE_API_URL=http://127.0.0.1:8000` in `frontend/.env.local` and restart `npm run dev`.

## Tests

```powershell
cd backend;  .venv\Scripts\python -m pytest -q     # add TEST_DATABASE_URL (name must end in _test; it is wiped) for PostGIS tests
cd frontend; npm test; npm run build; npx playwright test
```

After changing the engine or demo data, run `scripts/generate_demo.py`, `scripts/train_forecast.py` and `scripts/make_parity_fixture.py` in that order.

## Documents

`docs/METHODS.md`, `docs/VALIDATION_REPORT.md`, `docs/USER_GUIDE.md`, `docs/DATA_DICTIONARY.md`, `docs/DATA_SOURCES_AND_LICENSES.md`, `docs/API_GUIDE.md`, `docs/DEPLOYMENT.md`, `docs/ARCGIS_EXPERIENCE_BUILDER.md`, `docs/EYSA_DEMO_SCRIPT.md`, `DECISION_LOG.md`.
