# CarbonTwin — Claude Code Master Implementation Blueprint
## Spatiotemporal Urban Carbon Footprint, Carbon Storage, Sequestration and Prediction

**Project:** Esri Young Scholars Award (EYSA) research prototype  
**Pilot:** Johor Bahru / Iskandar Puteri, Johor, Malaysia (select actual study extent after data availability review)  
**Target integration:** GitHub Pages frontend + ArcGIS Experience Builder Embed widget  
**Optional operational backend:** Contabo VPS (Python + FastAPI + PostGIS)  
**Primary user interaction:** Draw an AOI; select start/end date or future forecast horizon; calculate traffic-related CO₂, vegetation carbon stocks, estimated sequestration, indicative net balance and scenario changes.

> Implement an actual functioning GIS analytical system. Do not build only a mock dashboard, invent data or label simulated results as observed measurements.

---

## 0. RUN THIS DOCUMENT WITH CLAUDE CODE

Create a dedicated project directory, separate from PlanVerse, CityMorph, Flight2Map and other projects. Copy this file into it. For Windows PowerShell:

```powershell
mkdir CarbonTwin
cd CarbonTwin
# Copy CarbonTwin_Claude_Code_Master.md into this directory
claude
```

Paste this prompt into Claude Code:

> Read CarbonTwin_Claude_Code_Master.md completely. Build CarbonTwin as a functioning, tested GIS carbon accounting and prediction prototype according to the implementation phases. Start with a transparent synthetic demo and implement secure configurable live traffic ingestion, historical and current AOI analysis, raster/vector carbon stock assessment without tree inventory, scenario prediction and a genuine XGBoost forecasting pipeline gated by data sufficiency. Use ArcGIS Maps SDK for JavaScript, GitHub Pages frontend and optional Contabo API backend. Implement mathematical models and validation, not mock analytics. Run and fix tests, document data limitations, leave deployment ready, and do not publish or alter an existing server or GitHub repository without explicit approval.

### Mandatory execution rules

1. Inspect the current repo and working directory before writing. Do not overwrite other projects. Create IMPLEMENTATION_PLAN.md, DECISION_LOG.md and a milestone checklist. Implement each phase, run tests and fix failures.
2. Start with a deterministic synthetic study area and independent expected outputs; label synthetic content clearly everywhere.
3. The user has land-use data and satellite-derived vegetated-area data but **no individual tree inventory or traffic counts supplied yet**. Do not demand DBH, species or individual-tree data for core operation.
4. Design for a fully functional demonstration without paid subscriptions, with optional live API credential and authorised historical data import. Do not fabricate historical observations, biomass values, emission factors or model accuracy metrics.
5. Use genuine GIS operations, transparent equations and real model evaluation. Do not simulate progress, live connectivity or successful API access.
6. No secrets in Git or public JavaScript. No credentials/passwords in source code. Use environment variables on server; no public generic proxy, no arbitrary URL fetches.
7. Build and test locally first. Do not provision VPS, push a repo, register an account, purchase services, or change an existing production environment without the user's approval. Prepare instructions and configuration; report external actions not tested.
8. When a provider restricts data storage, caching, redistribution, model training, derivatives, or public display, obey its current terms and plan permissions. Freemium does not mean open data. If uncertain, disable restricted ingestion/retention/export and use authorised data or synthetic fixtures.
9. Produce runnable frontend and backend, mathematical methods, data-provenance registry, tests, demo script and a reproducible evaluation report with actual results or an honest statement of what is not yet validated.
10. Read current official documentation for compatible library versions, authentication, licensing and API quotas at implementation time. Pin dependencies and build with lockfiles.

---

## 1. PROBLEM, OBJECTIVES AND SCOPE

CarbonTwin is an AOI-driven decision support system answering:

- **How much traffic-related CO₂ was emitted within this boundary during a selected date/time interval?**
- **How much carbon is estimated to be stored in vegetation within the same boundary at the latest suitable reference date?**
- **How much carbon removal can be estimated over the selected interval, and what is the indicative balance relative to transport emissions?**
- **Which roads and zones contribute most, where are vegetation carbon assets concentrated, and how might the balance change under a future scenario?**
- **What are the forecast and uncertainty of future transport emissions if sufficient historical observations and activity data exist?**

### Non-negotiable accounting boundaries

Core assessment is **road-transport tailpipe CO₂ + living aboveground vegetation carbon stock + modelled annual/period vegetation carbon removal**. This is not a complete city greenhouse gas inventory, not a verified carbon offset programme and not a treatment of ecosystem carbon stocks in soil, roots, litter or dead wood. Do not label it as all-sector CO₂e, air pollution concentration, verified net-zero status or Scope 1–3 accounting. If other gases are added later, document appropriate global warming potentials and harmonised units.

- Land use alone does NOT reveal buildings' electricity use, industrial fuel use, waste emissions or embodied emissions. These are out of scope unless real activity data and suitable factors are supplied.
- Battery EV tailpipe CO₂ is zero only within the tailpipe accounting boundary. Electricity generation, vehicle manufacture and life-cycle emissions are excluded unless separately modelled.
- Standing carbon stock in tonnes C is not emission avoided or annual sequestration. Never subtract standing stock from one week's transport emissions.
- Carbon dioxide mass equivalent of stored carbon (tCO₂ corresponding to tC) is not a measured emission/removal.
- Vegetation stock change is not necessarily identical to net atmospheric removal: biomass transfers, mortality, harvest, disturbance and other carbon pools matter.
- Historical traffic speeds are not counts. An API confidence score is not traffic volume or vehicle composition.
- Results are screening estimates where activity inputs are modelled. Always display dataset vintage, whether values are observed/imported, modelled, scenario-generated or unavailable, along with data coverage and uncertainty.

### Proposed research title
**CarbonTwin: A GIS-Based Spatiotemporal Framework for Urban Road-Transport Carbon Emission Estimation, Vegetation Carbon Assessment and Predictive Scenario Analysis**

Objectives:
1. Develop an AOI-based GIS framework integrating time-indexed traffic activity, road geometry, land use and satellite vegetation/biomass data.
2. Estimate and map traffic-related CO₂, aboveground carbon stocks, modelled vegetation removals and indicative period carbon balance with transparent uncertainty.
3. Evaluate predictive and what-if models for future transport emissions and land-use/vegetation scenarios under explicit assumptions.

For EYSA, emphasize actual GIS clipping, spatial joins, raster zonal statistics, time integration, uncertainty-aware modelling, prediction validation and interactive decision support. Do not claim award acceptance or eligibility; verify current rules and genuine student involvement.

---

## 2. ARCHITECTURE: LOCAL FIRST, PUBLIC DEMO AND LIVE MODE

```text
GitHub repository / local workstation
    frontend: React + Vite + TypeScript + ArcGIS Maps SDK
    ├─ static demonstration dataset + local analytical demo
    ├─ AOI drawing, date range, reports, maps and scenario controls
    └─ HTTPS API client (optional)
                ↓
GitHub Pages (frontend only, no persistent server)
                ↓
ArcGIS Experience Builder Embed widget (HTTPS published Pages URL)

Optional operational backend on clean/authorised Contabo VPS
    Nginx HTTPS reverse proxy
    FastAPI service: AOI analytics, datasets, forecasts, scenario jobs
    Scheduler/worker: approved traffic API acquisition with quota budget
    PostgreSQL + PostGIS: road segments, traffic series, AOI jobs, metadata
    Local read-only raster directory: authorized land use, masks, biomass
    Python geospatial / ML engine
    Secrets in server-side environment only
```

**Mode A — Static demonstrator:** GitHub Pages frontend can load small licensed/synthetic bundled datasets and compute exact demo vector clipping, period aggregation and scenario calculations in browser (use validated spatial library, metric/geodesic areas/lengths; test consistency with server). No key, no paid API, no fake live display. Suitable for public EYSA presentation when backend unavailable.

**Mode B — Local operational dev:** Docker Compose or documented local environment, FastAPI, PostGIS, authorized raster and traffic imports, optional real provider key. Full arbitrary AOI analyses within ingested regional data coverage. Frontend configured to localhost API.

**Mode C — Hosted operational:** Same frontend deployed to Pages; secured HTTPS API on user-approved VPS. Scheduled traffic collection runs independently of whether a browser is open, only if plan terms allow. Secure authentication and rate limiting for public/live demo; bounded study area / date range. User-created private data should stay server-side. Public frontend must not expose admin functionality or provider key.

Do not rely on GitHub Pages to store time series, execute Python packages, run cron or host a database. The static demonstrator must remain useful without live backend. A separate repo or domain is not necessary for local development; suggested repository `carbon-twin` or `carbontwin`; example URL `https://mradhie.github.io/carbontwin/` is prospective only. Confirm actual account and domain. Suggested API host `carbontwin-api.geointel-tech.com` and future VPS folder `/opt/carbontwin` are optional and require approval; do not assume deployed or available.

### Recommended technologies

| Layer | Stack |
|---|---|
| Frontend | React, TypeScript strict, Vite, original responsive UI |
| ArcGIS | @arcgis/core ESM; MapView, Sketch editing, GraphicsLayer, FeatureLayer or client-side graphics; optional SceneView for contextual 3D |
| Static demo spatial compute | Turf or robust topology/projection library with explicitly validated CRS and surface lengths/areas; Web Worker for heavier operations |
| Backend | Python 3, FastAPI, Pydantic, SQLAlchemy or psycopg, Uvicorn |
| Spatial DB | PostgreSQL/PostGIS; migrations via Alembic or versioned SQL |
| Geospatial processing | GeoPandas, Shapely, PyProj, rasterio, NumPy; exact/weighted zonal statistics via verified library such as exactextract or cell-polygon intersection |
| ML | pandas, scikit-learn, XGBoost, joblib; optional quantile model/calibrated intervals |
| Task scheduling | Cron/systemd timer or container worker with DB lease/lock, not duplicate scheduler inside every web process |
| Visualisation | ArcGIS SDK map, meaningful charts in Recharts or equivalent |
| Testing | pytest, Vitest, Playwright, integration tests with test PostGIS |
| Deployment | Docker Compose for dev, Nginx HTTPS on approved VPS, GitHub Actions Pages build |

ArcGIS SDK basemap may require a valid entitlement and restricted credential. Provide neutral geographic map background and local layers with attribution if licensed basemap cannot load; use fallback accessible plan map/table if graphics fails. ArcGIS MapView drawing and spatial display must be real. Do not claim ArcGIS Spatial Analyst / ArcPy / cloud geoprocessing services unless actually used.

---

## 3. DATA ACQUISITION AND PROVENANCE

### Required input datasets

| Dataset | Suggested source | Role and caveat |
|---|---|---|
| Directable road network | Authorized OSM regional extract (e.g. Geofabrik), user/GIS road dataset | road geometry, directions, class; road class isn't vehicle count |
| Traffic speed current | TomTom Traffic Flow Segment Data, subject to key/plan/access | nearest segment speed, free-flow speed, travel time, confidence; not total vehicles |
| Historical traffic speed | TomTom Traffic Stats when authorized, or licensed recorded history/import | trial/paid access; historical aggregates may not be per-hour raw observations |
| Road traffic counts | KKR RTVM/BPJ or user's survey/counted stations | counts, AADT, directional/vehicle split; access and representativeness to verify |
| User land use | user GeoJSON, GPKG/shapefile upload, authorised processing | spatial categories and code mapping |
| Vegetation mask | user satellite classification (e.g. Sentinel-2 derived); optional ESA WorldCover contextual classification | true extent/class, acquisition date, accuracy, tree vs other vegetation where possible |
| Woody aboveground biomass | ESA CCI Biomass global product, authorised regional GeoTIFF | AGB density Mg dry biomass/ha, year, uncertainty, NoData/QA |
| Carbon coefficients | documented IPCC/Southeast Asian literature; user-approved class crosswalk | carbon fraction, density and growth/removal rates with uncertainty & applicability |
| Transport emission factor | COPERT/EMEP-EEA approach, local vehicle factors if available | speed/category/fuel dependence, unit and range |
| Optional forecast weather/calendar | authorized weather history/forecast, Malaysia holiday calendar | time-aligned features; skip if not supplied |

Never assume datasets have been downloaded, are complete or public when not verified. Record a dataset manifest: ID, source URL, attribution/license, vintage, acquisition timestamp, CRS, units, resolution, spatial extent, quality flags, data-access rights, SHA256, coverage and limitations. Separate raw data from derived results. Never publish the user's supplied land-use data without permission.

### Pilot setup

- Start with one georeferenced synthetic AOI in Johor with 20 short directed road segments at most, synthetic traffic profiles, synthetic land-use/vegetation polygons and tiny toy biomass raster. Label all records `synthetic_demo` and separate from real project.
- Real pilot: a selected part of Johor Bahru/Iskandar Puteri containing a limited set of main road corridors with traffic and land-cover information. Build a coverage boundary around imported data. Support arbitrary AOIs only inside available data; partial intersections are reported, never silently imputed as complete area.
- Provide CLI scripts:
  - `scripts/import_roads.py --input ... --source-id ...`
  - `scripts/import_landuse.py --input ... --crosswalk ...`
  - `scripts/import_vegetation.py --input ... --vintage ...`
  - `scripts/register_biomass.py --agb ... --uncertainty ... --year ...`
  - `scripts/import_traffic.py --csv ... --timezone Asia/Kuala_Lumpur`
  - `scripts/import_counts.py --csv ...`
  - `scripts/generate_demo.py --seed 2027`
  - `scripts/validate_data.py`
- For shapefile/GPKG import, require explicit CRS and validate geometry before reprojection, safe zip extraction with path/size caps, no arbitrary execution. For public implementation import privately through admin/local CLI, not open public uploads.
- Store canonical vectors in WGS84 EPSG:4326, longitude/latitude order. For Johor spatial lengths/areas use WGS84 / UTM zone 48N EPSG:32648 or validated appropriate metric projection; avoid degree-based measurement. Reproject AOI/line/raster footprint correctly, document transformation and tolerance. Do not distort biomass density when reprojecting/sampling: preserve mass with area-weighted extraction or appropriate native-grid intersected area, not naïve resampling sums.
- Distinguish vegetated vs tree/woody cover. A binary satellite vegetation mask may include grass, crops, palms and trees; cannot infer DBH/species or woody AGB from NDVI or binary green pixels alone. For unknown classes, show land-cover-only area and missing stock/removal factors.
- Land-use polygons may overlap: make a non-overlapping validated classification with explicit priorities and report unresolved overlaps. Vegetation mask intersects land use to quantify green cover within class, not to assume all of one land use is vegetated.

---

## 4. TRAFFIC COLLECTION, HISTORICAL MODES AND API QUOTA

### 4.1 TomTom adapter

Official documentation:
- https://docs.tomtom.com/traffic-api/documentation/tomtom-maps/v1/traffic-flow/flow-segment-data
- https://docs.tomtom.com/traffic-api/documentation/tomtom-maps/v1/product-information/market-coverage
- https://docs.tomtom.com/pricing

As documented in the prior project research, TomTom Traffic Flow Segment Data has a freemium allowance of 20,000 requests/month at that time, and the market coverage includes Malaysia. Verify actual current entitlements, quota and product endpoint at implementation. Do not assume every selected road is covered.

Example request (server only, key held in env):

```text
GET https://api.tomtom.com/traffic/services/4/flowSegmentData/absolute/10/json
    ?point=LAT,LON&unit=KMPH&key=SERVER_SIDE_ONLY
```

Verify required parameters against docs, do not log query string containing API key. Parse documented response fields: currentSpeed, freeFlowSpeed, currentTravelTime, freeFlowTravelTime, confidence, roadClosure if provided, coordinates/direction data when available. Save provider data timestamps if supplied, otherwise fetched_at UTC with timestamp_source=fetched_at; do not invent observation timestamps. Validate speed ranges and missing values. Store independent data freshness. Never misinterpret speed, travel time, traffic confidence or floating-car sample size as total flow.

### 4.2 Match road geometry

- Choose preconfigured sampled directed road segments (stable IDs); coordinate query returns the nearest matching roadway fragment, which may not correspond to intended segment/direction. Match provider geometry/direction and distance/overlap to road inventory, precompute candidates, flag ambiguous junctions/unmatched fragments. Do not assign one response blindly to adjacent parallel roads.
- Use unique segment/direction/time key. For duplicated provider fragment responses, avoid aggregating duplicate activity across repeated geometry. Directional count and directed road geometry must agree; bidirectional counts cannot be assigned unchanged to both directions.
- Record road match method, confidence, matched coverage and data source. Reject or mark uncertain matches. Leave unsupported roads N/A.
- Display map layer: speed, free-flow speed, confidence, freshness, covered roads and missing data status. Poll UI from backend cached output; do not call provider on every map pan, AOI or visitor.

### 4.3 Scheduler and limits

Initial real pilot: at most 20 configured segments, hourly acquisition. 20 × 24 × 31 = 14,880 attempted base requests in a 31-day month, prior to retries. Verify current plan quota; keep guard rail below allowance. Track attempted requests including retries, month reset per provider policy, rate and errors. Default collector disabled until key, terms approval and explicit enable flag. Use limited retries with exponential backoff, obey 429 Retry-After, stop on quota/auth failures. Handle failures without fake observations. Never circumvent quota or rotate keys to evade caps.

Example env config (without actual keys):

```dotenv
TRAFFIC_PROVIDER=tomtom
TOMTOM_API_KEY=
TRAFFIC_COLLECTOR_ENABLED=false
TRAFFIC_RETENTION_AUTHORISED=false
TRAFFIC_MODEL_TRAINING_AUTHORISED=false
TRAFFIC_MONTHLY_REQUEST_BUDGET=16000
TRAFFIC_SAMPLE_INTERVAL_MIN=60
MAX_TRACKED_SEGMENTS=20
APP_TIMEZONE=Asia/Kuala_Lumpur
```

If terms do not allow retaining raw/derived data, public map rendering or training, disable those paths; use permitted transient fetch with no historical claim, or authorised independently collected/imported counts and speeds. Review provider terms before enabling a production archive. Data retention, redistribution and derivative/model-training rights are separate questions from request quota. Provide purge/retention settings and private data policy.

### 4.4 Three historical modes plus future

1. **Current / latest:** latest actual API speed (with timestamp and age) joined to observed or modelled activity. Show a current hourly **rate** if only instantaneous speed available; do not present snapshot as a completed hour.
2. **Recorded history:** use only existing authorized dated observations in own database. Do not pretend data was collected before startup. Report missing hours and coverage. Store snapshots at known sample frequency, with documented step/linear interpolation and gap limit; no unlimited forward fill.
3. **Provider historical / imported:** TomTom Traffic Stats is a separate historical product, documented with limited trial availability, not unlimited free access. It may provide aggregated weekday/time-window statistics rather than true exact hourly observations depending on analysis request. Record actual temporal detail and source. Historical data may lag latest conditions; verify current access and licensing. Allow authorized historical CSV/GeoJSON imports, map data to segment IDs, preserve aggregation periods. Do not turn an average into invented individual observations.
4. **Modelled historical scenario:** if observations unavailable, optionally use a calibrated day-of-week/hour traffic profile, land-use/road-class and documented AADT; clearly label estimated historical, not actual. If counts missing, modelled volume is scenario-only with plausible user-approved inputs and ranges, not a validated historical estimate. Report missing historical requests honestly.
5. **Future:** forecast mode only when model passed data sufficiency and validation (Section 9); otherwise scenario assumptions, not ML prediction.

### 4.5 Time interval semantics

User chooses start and inclusive end calendar dates in Asia/Kuala_Lumpur (UTC+08). Convert to half-open interval [local start 00:00, day after end 00:00) then UTC internally; for current date truncate at now and identify partial period. Optional start/end hour. Reject reversed dates, no available historical period, excessive requests beyond cap; future dates switch to forecast/scenario mode. Analysis is interval overlap weighted; no double count at midnight. Store timezone and time grain explicitly. Missing sources are not zero.

---

## 5. CORE GIS ANALYSIS

1. User draws polygon or uploads WGS84 AOI GeoJSON; validate nonempty, topology, holes, geometry type, size, location, bounds and complexity. Reject invalid self-intersections or return reviewed repair, never change shape silently. Allow multipart AOI if nonoverlapping; remove overlaps through union.
2. Query vector spatial index; intersect each directed road with AOI, compute exact projected length km for clipped portion. If AOI contains only part of a road, use clipped length and same segment flow only if representative along it; document assumption. Drop zero-length touches. Do not clip only points or count entire roads.
3. Intersect land-use and vegetation coverage; report hectares by class, % of AOI, woody fraction if defensible, and unknown/no-data area.
4. Extract raster AGB within AOI using exact area fractions (weighted pixel intersection); use native resolution. Respect nodata/QA. Record valid area, coverage and vintage. Do not multiply an already per-total-pixel AGB density by vegetated fraction again; assess metadata, masks and density support. Mask to vegetation/woody areas only if consistent with product definition; if coarse mixed pixels, report limitation rather than invent fine detail. Land-use class summaries may be allocated proportionally to overlapped raster area, explicitly approximate.
5. Compute time-indexed emissions for clipped roads and selected interval. Aggregate to day/hour and roads. Optional reporting grid 250 m / 500 m / 1 km with length-based apportionment by clipped road geometry and raster intersection; global sum must equal AOI total within tolerance. Do not interpolate road emissions as pollutant concentrations.
6. Separate stock snapshot from flux in same reporting region. For historical stock reference choose appropriate data vintage (prefer latest known <= period reference), label date; nearest available if later must be clearly marked as later reference, not historical measurement. Do not infer weekly stock from annual maps.
7. Record denominator: covered network length by class, observed/modelled/missing segment-time-weighted length, data coverage for vegetation/AGB, modelled activity coverage and effective time coverage. Include direction/unique length conventions consistently.
8. Compare multiple AOIs only with common extent definitions, method, data vintages, time window and units. Compare per-ha/per-road-km where useful; do not combine stocks and rates in same axis without separate units.

---

## 6. MATHEMATICAL MODELS AND UNITS

### 6.1 Congestion index and delay

For current speed v_i and free-flow v_ff,i:
CI_i = 100 × max(0, 1 - v_i / v_ff,i), bounded 0–100 where v_ff,i > 0.
Validate closure and zero/missing speed. Delay for a traversed segment of length L km, if both speeds valid positive:
Delay_min = 60 × L × (1/v_i - 1/v_ff,i), optionally report nonnegative congestion delay. Do not use zero speed to divide, distinguish closure.

CI is an indicator, NOT traffic volume or direct CO₂ multiplier.

### 6.2 Traffic activity / missing volume

Ideal: directional hourly counts Q_i,k,t, vehicle/hour by category k. If only total directional hourly Q_i,t and category share p_i,k,t available, Q_i,k,t = Q_i,t × p_i,k,t, sum shares = 1. Validate count period, direction, fleet split and data provenance.

If only AADT (annual average daily traffic) is available, build calibrated day/hour profile:
Q_i,k,t = AADT_i × m_day(i,t) × p_hour(i,t) × p_vehicle(i,k,t) for 1-hour bins.
- m_day is dimensionless multiplier relative to AADT with weighted average across day types = 1.
- p_hour is fraction of daily vehicle passages in each hour; sum across 24 bins = 1 for each day type.
- AADT scope/direction and profile source must agree. Split both directions only with evidence/assumption explicitly labelled.
- For other interval durations convert count per bin to vehicle/hour or use counts × distance directly; never multiply time twice.

Optional model for missing counts: fit road-class/land-use/time features to independent observed count stations, validate held-out roads and time blocks. Provide error/uncertainty. Do NOT use only observed speed to invert to volume without calibrated traffic density/flow relationship (speed is not uniquely informative about volume). If no validated count model, use user-approved low/central/high scenario profiles and mark them as scenario, not observed total. If no volume scenario selected, show speed and possible per-vehicle emission intensity only; total emission = N/A.

### 6.3 Road transport tailpipe CO2

For clipped segment i, interval t, vehicle category k:
E_i,t = L_i × Δt_hours × Σ_k [ Q_i,k,t × EF_k(v_i,t) ].

- E_i,t kgCO₂ (not kgC).
- L_i clipped directional road length km.
- Q_i,k,t vehicle/hour.
- Δt_hours includes actual overlap with requested interval.
- EF_k(v) kgCO₂ per vehicle-km; use matching measured/estimated speed, vehicle technology/fuel, driving mode and documented valid speed range.

AOI total tCO₂ = Σ_i,t E_i,t / 1000.
Intensity kgCO₂/(road-km·hour) = E_i,t / (L_i × Δt), when denominators valid.
Optional AOI normalised intensity tCO₂/ha/period = E_AOI / area_ha.
Do not use density of stationary vehicles as flow; VKT approach uses time-binned vehicle passages.

**Emission factor approach:**
- Import verified vehicle-category/fuel/speed-bin factors from COPERT-compatible sources or local literature. Record source and factor version, fuel/fleet applicability, units (convert g/km to kg/km correctly), valid speeds, cold-start scope and interpolation rule. COPERT European factors require caution for Malaysian fleet and road conditions; flag transfer assumption, evaluate sensitivity. Prefer country-specific verified data if available.
- Speed-dependent interpolation between valid bins or documented functional relationship. For out-of-range speed, error/N/A or explicitly approved bounded scenario factor; no hidden extrapolation.
- Where only constant factors exist, legitimate fallback is VKT × constant EF (clearly label no dynamic speed dependence; current speed still drives congestion view). Fuel-based method alternative if fuel use litres known: CO₂ = litres × verified kgCO₂/litre factor, consistent boundary. Do not double count fuel method and VKT method.
- No invented actual factor coefficients. Synthetic known factors for demo/testing allowed only with visible synthetic flag. No extra idling/cold-start or lifecycle additions without consistent method preventing double count.
- Use low/central/high plausible or validated factor uncertainty and traffic-volume uncertainty; distinguish exploratory scenarios from statistical confidence intervals.

### 6.4 Aboveground carbon storage without tree inventory

Preferred raster model:
CS_AOI = Σ_p [ AGB_p × A_overlap,p × CF_p ].
- AGB_p = estimated dry woody aboveground biomass density (Mg/ha = tonne dry biomass/ha).
- A_overlap,p = usable overlapping area hectares consistent with product support and mask.
- CF_p = applicable carbon mass fraction. A documented illustrative default 0.47 may be used for suitable woody biomass with caveat; use species/class/climate-specific sourced values if available.
- CS_AOI in tonne C.
- Equivalent mass of CO₂ represented by stock = CS_AOI × 44/12 in tonne CO₂. Display as stock equivalent, NOT an avoided emission or annual flux.

Alternative class density approach:
CS_AOI = Σ_j A_j × CD_j
where A_j = vegetation area in land-cover class j (ha), CD_j = sourced aboveground carbon density tC/ha. Match class definitions (forest, woody urban vegetation, mangrove/palm, grass/crops, unknown), geography, biomass pool, year, method. Use locally relevant coefficients and uncertainty. If CD_j already carbon density, do not multiply carbon fraction again. Do not sum raster and land-class stock estimates over same area: use one authoritative method by spatial unit, show alternative method separately for sensitivity; report missing classes.

If only binary vegetation cover and no defensible density, report vegetated area but stock N/A, or allow explicit illustrative density assumption shown as scenario. Don't fabricate coefficient tables or treat NDVI as direct carbon.

### 6.5 Period vegetation sequestration / removal

Default no-inventory approach based on explicit annual net biomass carbon increment/removal rate by class:
S_period = Σ_j [ A_j × r_j × (D / days_in_year) ].
Here r_j is sourced net rate tCO₂/ha/year (if rate is tC/ha/year, convert once ×44/12). D = selected interval in days; split by calendar year if crossing leap years and use 365/366. If only gross growth known, report gross growth and clearly unknown net losses. If rates based on crown-cover area, use matching area, not total class area. If no justified rate, S_period=N/A; optional illustrative assumptions with ranges. Explicitly state weekly/hourly output is a time-prorated annual **modelled** rate, not directly measured seasonal uptake. Consider source seasonality only if evidence exists.

Optional annual stock-change method (distinct, not added to default):
ΔCS_annual = (CS_y2 - CS_y1)/(y2-y1) tC/year, using harmonised valid two-year same-pool datasets and comparable AOI extent; convert ×44/12 to equivalent signed annual change tCO₂/year. Use ESA provided change products/uncertainty if applicable. Report net stock change proxy rather than verified atmospheric removal when transfers, mortality/dead pools or land conversion are unaccounted. Do not infer week-specific removals, or counted stock changes from unaligned input years. If net stock decreases, indicate loss of living biomass; do not assume all becomes immediate atmospheric emission. Avoid using this and annual class rate together as double removal.

### 6.6 Indicative balance and carbon offset ratio

If both traffic emission and compatible estimated net removal are available for same period and AOI:
NCB_AOI = E_traffic_AOI - S_period, tCO₂/period.
Positive = estimated traffic source exceeds estimated vegetation removal. Negative = estimated vegetation removal exceeds estimated road-transport emissions under narrow boundary. Do not declare whole AOI carbon neutral or carbon negative.
Matching ratio (%) = 100 × S_period / E_traffic_AOI for positive E.
If either estimate unavailable or unreliable, show NCB and ratio N/A with reason, not zero. If using only gross biomass growth, do not describe balance as net atmospheric carbon balance; label indicative traffic versus gross growth comparison.
Store separate layers/columns for stock tC and flux tCO₂/period.

### 6.7 Scenario differences

Avoided traffic CO₂ = E_baseline - E_scenario, same period and boundary.
Additional modelled removal = S_scenario - S_baseline, same period.
Indicative balance improvement = NCB_baseline - NCB_scenario.
% balance improvement only if NCB_baseline > 0; otherwise absolute value, with status.
All baseline/alternative comparison inputs, units and assumptions must be explicit.

---

## 7. DATABASE SCHEMA AND REPRODUCIBILITY

Implement versioned migrations, geometry indexes and UTC timestamps. Use proper numeric/check constraints, unique keys, foreign keys. Suggested schema (add columns as required):

| Table | Essential fields |
|---|---|
| datasets | dataset_id UUID, type, source_uri, license, attribution, vintage, units, crs, bounds, checksum, authorized_use flags, quality_meta JSONB |
| road_segments | segment_id, direction, road_class, geometry(LineString/MultiLineString,4326), length_m, dataset_id, active, coverage_status |
| traffic_matches | segment_id, provider_fragment_id or geometry hash, match method/direction, confidence, valid_from/to, approved |
| traffic_speed | segment_id, interval_start_utc, interval_end_utc, fetched_at, speed_kmh, freeflow_kmh, confidence, source_id, provenance, quality_flag |
| traffic_counts | segment_id, interval_start/end, category, count or flow_per_hr, direction, provenance, uncertainty_low/high, dataset_id |
| traffic_profiles | road_class or station/segment, day_type, hour_bin, AADT, day_multiplier, hour_share, vehicle_share JSONB, source, validity |
| landuse | landuse_id, class_code, class_label, geom, dataset_id |
| vegetation | feature or raster_reference, class, vintage, data_id, geometry/extent, quality |
| raster_registry | dataset_id, local_path (private), layer_type, year, nodata, units, pixel_size, metadata, checksum |
| emission_factors | ef_id, category, fuel, technology, speed_min/max, factor_kgco2_per_vkm, factor_value_uncertainty, source_id, version |
| carbon_factors | factor_id, vegetation_class, method, density_tC_ha, annual_rate_tCO2_ha, carbon_fraction, applicability, range, source_id, version |
| aoi_jobs | job_id, aoi geom, local_date_start/end, timezone, utc bounds, mode, user/project reference, config_hash, status, timestamps |
| aoi_results | job_id, metric_key, value, units, source flags, coverage, low/high, missing reason |
| model_runs | model_id, model target, feature schema, train/test bounds, baseline metrics, test metrics, coverage, version, artifact path, authorization status |
| forecast_values | model_id, segment_id, target interval, prediction, interval_low/high, forecast_issued_at_utc, confidence/status |
| scenario_runs | run_id, parent_job_id, assumptions JSONB, result summaries, method, version, timestamp |
| provider_usage | provider, billing_period, attempted_requests, successes/failures, last_request_at, budget_status |

Separate synthetic, estimated and observed data with distinct projects/sources; no accidental joins. Store provenance at component/segment/time level, not just one overall "live" badge. Ingestion idempotent; unique (segment_id, interval, source) keys. Persist only if authorized. Keep raw restricted inputs private and exclude them from public repository. Document retention and deletion.

Recommended storage: raster files outside DB plus registry; DB stores vector/time series. Never expose filesystem paths to client. Use GiST index for geometry and timestamp/segment composite index; precompute validated geometry/road lengths. Batch inserts; query interval and AOI with parameterization. Avoid scanning entire region every UI action; cache reproducible aggregate results by input hashes/version if allowed.

---

## 8. AOI ANALYSIS API AND UI/UX

### API contracts

Implement tested endpoints with FastAPI OpenAPI schemas:
- GET /health — app/data service status, no secrets.
- GET /v1/catalog — sanitized dataset coverage/vintage/modes/authorised endpoint capability.
- GET /v1/traffic/latest — scoped bounded spatial extent, timestamps and stale status; no automatic provider calls.
- POST /v1/analysis — validate AOI (GeoJSON), local date bounds, timezone, mode, method inputs, optional report grid. Provide job ID if expensive, status/progress from actual phases.
- GET /v1/analysis/{id} — summary, coverage, provenance, uncertainty, temporal series and metrics.
- GET /v1/analysis/{id}/layers — authorised derived road/stock/vegetation/grid GeoJSON or paginated tiles/outputs; include proper units and provenance.
- POST /v1/scenarios — job ID + explicit scenario settings and horizon, returns comparable metrics from same boundary.
- GET /v1/forecast/status — available targets, date span, model quality, eligibility, training date, forecast horizon.
- POST /v1/forecast — bounded AOI and horizon; return only valid model or explicit unavailable/insufficient_data.
- GET /v1/export/{id} — authorized downloadable report/CSV/GeoJSON/JSON; no restricted source data leakage.

Example request conceptual:

```json
{
  "aoi": {"type": "Polygon", "coordinates": [[[103.635,1.55],[103.645,1.55],[103.645,1.56],[103.635,1.56],[103.635,1.55]]]},
  "start_date": "2026-12-14",
  "end_date": "2026-12-20",
  "timezone": "Asia/Kuala_Lumpur",
  "traffic_mode": "recorded_or_imported",
  "stock_method": "agb_raster",
  "sequestration_method": "class_annual_rate"
}
```

If this time range was not actually collected/imported, return missing/partial, not a fabricated answer. Default demo can contain this explicitly synthetic date range.

### User interface

Build an original, clean, premium GIS analytical workstation, not a generic card-heavy landing page. Responsive, embed-ready. Use informative labels, accessible text, tooltips with definitions/units, no filler, no fake badges. Prioritize map and genuinely computed KPIs.

**Default layout:** top toolbar / left input panel / central GIS map / right results panel / bottom time series and comparison drawer. On narrow iframe switch to map/analysis tabs; ensure map has nonzero width/height. Map remains usable without external basemap; no bogus map imagery.

1. **AOI & Time**
   - Load demo, Draw polygon, Upload GeoJSON (safe AOI only), reset/zoom; show area and coverage.
   - Start/end date, mode: Current / Recorded / Imported Historical / Estimated Profile / Forecast / Scenario.
   - Show available date intervals and dataset coverage, prevent requesting unsupported mode as observed.
   - Choose authorized vegetation & biomass vintage and assessment method.
   - Analyse button starts real operation; progress only from real job states. Show no-data/partial with actionable cause.

2. **Live Traffic**
   - Traffic speed map, congestion index, timestamps, confidence/stale flags. Distinct colour for missing.
   - Segment popup: road ID/class/direction, clipped length, speed, flow source, emission factor, estimated emissions.
   - Explicit badge stating live observed speed vs observed/modelled counts, provisioned source, last refresh and available scope. Do not show "live" when demo or stale.
   - API status, collector running/disabled, quota summary from real backend (only safe values), no provider keys shown.
   - Time scrubber uses real dated data; missing bins remain missing.

3. **Carbon Footprint**
   - Primary KPI: traffic CO₂ (tCO₂/period) and coverage.
   - Emission line/column chart per hour/day; bars by category, road class, top roads; map intensity and total.
   - Select grid/chloropleth map if computed. Include exact unit, active interval and legend; no misleading heatmap of air concentrations.

4. **Carbon Stock & Sequestration**
   - Land use map, vegetation mask, native-resolution biomass map, class summaries, stock vintage and valid coverage.
   - Aboveground carbon stock (tC); separate equivalent CO₂ stock; flux (estimated tCO₂/period) and uncertainty.
   - No individual-tree module mandatory. Show factor table and source/application.
   - Missing data explanatory state.

5. **Carbon Balance**
   - Compare consistent-period E and S; balance and matching ratio only when justified.
   - Distinguish standing stock and rates; dedicated panels/unit labels. Evidence status and uncertainty/ranges.
   - No "carbon neutral" claim.

6. **Prediction & What-if**
   - Prediction: train/validation status, forecast date selector, actual vs out-of-sample forecast chart and intervals if calibrated. Display forecast coverage, model version/accuracy, unavailable state.
   - Scenario sliders: traffic growth/reduction, fleet shift, vegetation loss/addition, carbon rate and horizon. Input conditions and feasibility. Baseline vs scenario difference map/chart.
   - If no future traffic profile/volume data, only user-declared scenario, not trained prediction. Keep assumptions visible; changing slider recalculates model, not arbitrary chart animation.

7. **Export & Methods**
   - Report AOI, time range, assumptions and source vintage/rights, data coverage, formula units, traffic mode, stock/removal distinctions, prediction performance and missing data.
   - Download CSV hourly/daily totals, authorized GeoJSON derived features, JSON analysis manifest and reproducible scenario report; print-friendly PDF via browser if appropriate. Iframe fallback open standalone for downloads.
   - User-owned data private by default. Do not expose provider-derived restricted fields or prohibited exports.

---

## 9. PREDICTIVE ANALYTICS

### 9.1 Short-term forecast (next 1–7 days; adjustable if supported)

Train XGBoost or LightGBM for traffic **speed and/or volume** per segment/time bin, then convert predicted activity using same emission equations. Forecasting observed/calibrated counts must be based on independent suitable volumes; speed-only history supports speed forecasting, not validated volume or total CO₂ forecast. If volume is scenario-based, combine predicted speed with explicitly scenario volume and label hybrid estimate.

Do not train on synthetic data and claim real prediction accuracy; synthetic training only tests pipeline. Model eligibility:
- Sufficient authorized history with representative weekday/weekend cycles and segment coverage. Initial configurable gate e.g. ≥8 weeks of hourly records, ≥80% coverage across included target segments, sufficient held-out temporal block (at least 14 days if feasible); prefer months of data and multiple seasons for official research. These example gates are engineering safeguards, not statistical guarantees.
- Date availability, missingness, holiday/property events and regime changes reviewed. If no sufficient history, disable model serving and present transparent future scenarios.
- Provider rights specifically permit modelling with data.

Targets:
- v_i,t speed; optionally Q_i,k,t volume if observed counts available and categories sufficient (or total volume plus sourced fleet mix).
- Emissions derive from predicted V and Q. Optional direct prediction of independently validated emission activity as a comparison only; outputs of assumed emission model are not independently measured labels.

Features known at forecast issuance:
- hour/day-of-week cyclical sin/cos, weekday/weekend, holiday flag from valid calendar;
- segment ID encoding/class, lanes when sourced, land use proportions;
- historical lagged targets (1, 24, 168 hours) with timestamp-aligned missingness, rolling means from strictly earlier values;
- weather only if authorized past observations and future forecasts issued before prediction time. No actual future weather, traffic or post-outcome feature in training/eval.
- If multi-step forecasts rely on lags, use recursive predictions or horizon-specific direct models; never fill future lag values with real future data during validation.

Validation:
- Chronological split; rolling-origin backtesting using time order, no random shuffle leakage. Compare persistence / same hour previous week / seasonal median baseline and simple model.
- Test MAE/RMSE for speed (km/h), volume (vehicles/h), E if independently established; MAPE only when denominator nonzero, report coverage and limitations.
- Report held-out results by lead time, road class, day/night, observed vs missing coverage. For generalisation to new road segments, spatial holdout separately.
- Uncertainty: empirical rolling-origin residual interval or calibrated quantile interval; evaluate empirical coverage on untouched test split. Without valid calibration label scenario range, not 95% prediction interval.
- Persist training snapshot metadata, hyperparameters, feature availability, seed, library versions, train/validation/test periods, metrics and coverage. Prevent unrestricted public retraining. Check model authorization before serving. Document drift and retraining trigger.
- If XGBoost fails to beat seasonal baseline on the chosen held-out metric, serve appropriate baseline or mark exploratory; do not claim ML superiority.
- Keep no fake future observations and no forecast issued after target timestamp labelled ex-ante prediction.

### 9.2 Long-term scenario modelling (1–20 years)

Long-term outcomes are **scenario projections**, not validated weekly ML forecast.

Traffic activity projection for a baseline same-season/time profile:
Q_y = Q_base × (1+g)^y × (1-r_y),
where g is annual demand growth and r_y is reduction relative to business-as-usual. Avoid negative or impossible flow, prevent double counting overlapping interventions. Can use scenario-specific fleet proportions per class/fuel summing to 1. If shift to EV, model tailpipe boundary correctly; separate well-to-wheel extension only with electricity factors. Do not assume congestion speeds automatically change with volume unless calibrated speed-flow model exists; otherwise use user-declared speed scenario or constant EF and clearly state assumption.

Vegetation area projection:
A_j,y = A_j,0 + added_vegetation_j,y - lost_vegetation_j,y, within AOI and eligible space. Existing stock plus change scenarios using appropriate class stock density and maturation/growth assumptions. For new planting, do not immediately assign mature-forest carbon stock/density. Model survival, maturity ramp, establishment lag, losses where evidence exists; otherwise user-specified scenario factors with labels and sensitivity. Use mutually exclusive area classes, prevent over-allocation beyond total site. Avoid adding both stock change and annual rates as independent benefits. For class area changes, stock snapshot at future horizon remains distinct from annual removals.

Show year-by-year projected traffic emission, stock, removal and indicative balance separately, assumptions, conservative/central/optimistic scenarios. No guarantee or prediction of actual urban growth. Do not present current land cover as actual future.

### 9.3 Optional spatial optimisation (after core validation)

Select eligible candidate planting/restoration polygons (exclude buildings, roads, water, no-plant zones; use real permission/constraint layers when available). Use binary/continuous area allocation, per-zone costs and estimated net removal benefit from cited class rates, with land/budget constraints. Optional traffic intervention choices only with explicit effects/cost assumptions; avoid optimising uncalibrated traffic diversion as real network behaviour. Multi-objective algorithm (e.g. NSGA-II) can maximise modelled additional removal/avoided transport emission and minimise cost.
- Benefit for each eligible area is transparent, same time/horizon.
- Budget/capacity constraints and infeasibility clear.
- Avoid claiming planting near an emitted hotspot "absorbs all its emissions" or attributing CO₂ removal to a nearby road; carbon accounting is AOI-wide stock/flux comparison.
- Return alternatives and trade-offs, not guaranteed global optimal plan.
- Core prediction and AOI calculations take priority; no heavy optimising feature until correct.

---

## 10. DATA COVERAGE, QUALITY, AND UNCERTAINTY

- For traffic, compute covered segment-hour length / expected segment-hour length (and directional scope), with categories observed-speed, imported historical speed, modelled profiles, no data. Report volume coverage separately. Include data freshness, unmatched roads, rejected samples and date-specific gaps.
- Use actual count/profile input validity period. Estimate period totals for valid supported combinations; if partial, label **partial reported total** and coverage; never quietly multiply observed portion to AOI total. An optional documented extrapolation to whole AOI should be separately identified and calibrated with uncertainty.
- For vegetation/biomass, report valid raster overlap area, vegetated/woody/unknown area, factor coverage and stock vintage. Missing raster cells are unknown unless product explicitly defines true zero. Distinguish NoData vs 0.
- Use input uncertainty ranges for traffic volume, speed-factor and carbon rates, and AGB per-pixel uncertainty where appropriate. Provide sensitivity low/central/high or Monte Carlo with declared distribution, correlations and seed if supported. Pixel errors may be spatially correlated; do not assume all independent to manufacture narrow uncertainty. Document how domain mismatch (urban mixed pixels, tropical coefficients, fleet transfer) affects validity.
- For AOI net comparison, preserve components and ranges; explicitly if bounds computed from conservative combinations or probabilistic model. If S or E unavailable, NCB unavailable.
- Validate source license and scientific suitability; flag observed speed != observed emissions, all model outputs remain estimates.
- Improve credibility through traffic count calibration and independent reference if available. Without field measurements, report internal correctness, sensitivity and transfer limitations, not "100% accuracy."

---

## 11. REPOSITORY STRUCTURE (SUGGESTED)

```text
carbontwin/
  README.md
  IMPLEMENTATION_PLAN.md
  DECISION_LOG.md
  .gitignore
  .env.example
  compose.yaml
  frontend/
    package.json
    package-lock.json
    vite.config.ts
    public/demo/
    src/
      app/
      components/
      gis/
      services/
      engine/demoEngine.ts
      workers/
      charts/
      pages/
      types/
    tests/
  backend/
    pyproject.toml
    app/
      main.py
      config.py
      api/
      db/
      providers/tomtom.py
      ingestion/
      spatial/
      models/traffic_emission.py
      models/carbon_stock.py
      models/sequestration.py
      models/balance.py
      forecast/
      scenarios/
      schemas/
    migrations/
    tests/
  scripts/
    generate_demo.py
    import_roads.py
    import_landuse.py
    import_vegetation.py
    register_biomass.py
    import_traffic.py
    import_counts.py
    validate_data.py
    train_forecast.py
    benchmark.py
  docs/
    DATA_DICTIONARY.md
    DATA_SOURCES_AND_LICENSES.md
    METHODS.md
    USER_GUIDE.md
    API_GUIDE.md
    ARCGIS_EXPERIENCE_BUILDER.md
    DEPLOYMENT.md
    VALIDATION_REPORT.md
    EYSA_DEMO_SCRIPT.md
  .github/workflows/deploy.yml
```

Real large/private data in external ignored directories; no private rasters, API keys, DB dumps, tokens, user exports or real dataset redistribution in public Git. Add reproducible synthetic fixtures and manifest. Use lockfiles, documented versions, environment variables, automatic schema migration tests. No hard-coded Contabo credentials.

---

## 12. DEPLOYMENT AND SECURITY

### Local

- Provide a documented one-command local development option through Docker Compose (PostGIS, backend, frontend or separate Vite process) and non-Docker alternative if practical.
- Run migrations, load synthetic sample, start app, test health and demo analysis. Provide Windows PowerShell and Linux instructions.
- Use .env.example only placeholders. Backend collector disabled default. Data-import and training administrative scripts run separately. Do not enable external provider traffic until the user configures key and confirms terms/quotas.
- Real-data modes and synthetic modes strictly separated. Local static frontend can run demo even if API unavailable, with visible mode.

### GitHub Pages

Configure Vite `base: './'` or exact repo base path; load bundled public assets via BASE_URL, hash routing or single page, correct worker bundling, no root-only paths. Test subpath. Build with locked deps and actual tests. GitHub Actions workflow checkout → setup compatible Node → npm ci → typecheck/test → build → upload dist → deploy official Pages action, verify action versions and permissions (pages write and id-token; least privilege). No server secrets in frontend or GitHub Pages variables (bundled config public). Provide expected .env frontend API URL only. Do not push until authorized. 
- The GitHub repository URL is not the hosted public URL. Copy verified HTTPS Pages URL after deployment. Use it in Experience Builder.
- If no backend or API health unavailable, static demo remains functional. Clearly label sample values, no fake live service.
- Document optional authorized ArcGIS basemap credential with restricted scopes/referrers; no service/admin secrets. Render local site layers without external credentials where feasible.

### Contabo operational backend (optional and authorized)

- Inspect clean VPS environment first (user has had prior security concerns; never reuse compromised credentials or trust unverified backup executables). Require explicit approval before server changes. Do not alter existing applications, Nginx configs or database without reviewing conflicts, backup and rollback.
- Proposed separate service/project folder, database user with least privilege, private PostGIS socket/network. Docker bind API to private loopback behind Nginx HTTPS; no public DB port. TLS cert and domain verified. No credentials in command output/logs, use .env permissions and rotation plan.
- Nginx reverse proxy API; strict CORS allowed GitHub Pages origin and local dev origin, not wildcard with credentials. The iframe's app origin is the Pages website. Limit public requests, AOI bounds/complexity, date length, max response size and job concurrency. Authenticate expensive/administrative jobs; protect private analyses and exports with access checks. CORS alone is not authentication. Public demo should use pre-approved demo scope, not open arbitrary provider querying.
- No public generic fetching or SQL endpoint. Use parameterized spatial queries; SSRF prevention by fixed allowed endpoints, validate uploads, limit decompression, sanitize properties, names and stored user text.
- Scheduled collector separate single instance with lock/lease, provider quota and stop switch. Data retention/backup per license and consent; no raw traffic data if retention disallowed.
- Document health checks, logs without secrets, backups of owned data/config, rollback, disk usage and monthly request monitoring. Verify HTTPS mixed-content absent, test frontend and iframe. No claim live server configured unless actually verified.

### ArcGIS Experience Builder

1. Deploy frontend to GitHub Pages (once authorized). Verify standalone HTTPS URL, map drawing, analysis output, loaders, API CORS and static fallback.
2. In authorized ArcGIS Online/Enterprise Experience Builder, add Embed widget; paste actual HTTPS Pages website address, not repository link.
3. Make widget full-width, adequate height, responsive. Optional `?embed=1` hides redundant outer navigation only.
4. Preview incognito/intended audience, verify 2D map, AOI draw, time selection, scenario, CSV exports, no frame/mixed content errors. If iframe policy blocks, use supported standalone link, no bypass.
5. Embed is iframe display; does not automatically give embedded app access to Experience Builder private map/auth/data. Optional manual publication of authorized outputs as ArcGIS hosted feature layer with user approval, license & costs; no auto-sharing private data.
6. Provide documentation page in experience: problem, data lineage, method, caveats, measured validation and demo link; if public, all demo data/services must permit public access. Actual license/account/credits and EYSA requirements to verify.

---

## 13. VALIDATION AND RESEARCH ACCEPTANCE TESTS

### Numerical fixture tests

1. AOI clips 2 km directed road to exactly 1 km; verify only 1 km counted. Road crossing hole and multipart AOI; zero-length contact excluded.
2. For 1 km, 100 veh/h, Δt=2 h, synthetic EF=0.2 kgCO₂/vkm, E=40 kgCO₂=0.04 tCO₂. Two categories: independently calculate sum; check directions and appropriate counts; g/km→kg/km conversion.
3. For hourly bins with half-hour selected, overlap weight 0.5, no boundary double count. Asia/Kuala_Lumpur midnight to UTC correct, inclusive end handled, current truncation, leap-day/year annual-rate proration.
4. Zero/missing/free-flow speed, closure, stale sample, confidence, unsupported EF range, missing count category, missing road; return N/A/partial, not false zeros. Speed alone not total emission.
5. AADT profile hour shares sum 1, day multipliers normalize calendar weighted mean, vehicle mix sum 1, direction reconciled.
6. Known AGB raster: 1 ha valid pixel at 100 t biomass/ha, AOI covers 0.5 ha, CF=0.47 → 23.5 tC, equivalent 86.1667 tCO₂. NoData not zero; partial variance/report coverage; no duplicate masking/density conversion.
7. Known class density: 2 ha × 30 tC/ha = 60 tC. Never add class and biomass method for same area.
8. Known sequestration: 10 ha × 4 tCO₂/ha/year × 7/365 = 0.767123 tCO₂ in non-leap year. If carbon rate tC/ha/year input, convert once. If no rate, N/A.
9. Net balance: 5 tCO₂ period emissions and 1 tCO₂ period removal = 4 tCO₂ indicative balance. Stock 60 tC must not be subtracted. Missing E/S yields N/A. % improvement with baseline<=0 returns N/A.
10. Grid/road/category/temporal aggregation sums match AOI total within tolerances (no overlaps).
11. CRS round-trip and known geometry length/area; validate raster overlap in same units. Prevent out-of-range AOI.
12. Scenario changes affects outputs according to formulas; no area over-allocation, invalid shares, growth or speed assumptions; baseline and scenario same scope.

### Ingestion and API tests

- Mock documented provider actual-shaped responses, 401/403, 429, 5xx, timeouts, invalid coordinates, duplicate query, mismatched fragment; verify no fabricated values and no key in logs.
- Quota counter counts attempts/retries, stops near limit; job lock prevents duplication; unauthorized retention/training flag disables paths.
- Import CSV with duplicate/invalid timestamps, timezone conversions, road ID and direction mapping, units, geometry QA.
- Access control for job/export, AOI/date/file limits and CORS. Static mode must never contact secret provider directly.
- Out-of-coverage analysis returns warning/bounds; unknown historical start date not made up.

### Forecast evaluation

- Chronological rolling-origin baseline vs XGBoost; no future leakage; fixture reproducibility, insufficient-data gating, stale model checks and model artifacts with metadata.
- Actual test data if authorized exists; otherwise only synthetic pipeline test, no report of predictive field accuracy.
- Compare 1h, 24h, 7-day horizons as supported. Report MAE/RMSE, coverage, bias, uncertainty and forecast skill relative to baseline. Explicit count vs speed targets.
- Sensitivity to volume assumptions, emission factors, biomass density and annual rates. Test low/central/high expected direction.
- Document that validation of code and internal consistency cannot substitute for field or actual emissions validation.

### End-to-end user tests

1. Launch local static demo, draw polygon/change AOI and observe actual recalculation of road length, vegetation, stock, period totals.
2. Change start/end date and verify date interval actually filters known synthetic records; no fake daily values.
3. Compare current/historical/estimated modes; unsupported historical dates show clear no data.
4. Toggle real GIS layers and view selected road/vegetation class metrics, checked against exported features.
5. Run forecast when allowed; otherwise see unavailable state and use scenario panel. Move sliders, compare actual calculated scenario outputs.
6. Select real imported AOI/data if supplied, verify units, coverage and accurate flags.
7. Export valid CSV/GeoJSON/JSON and report; verify totals and coordinate order.
8. Run offline/unconfigured/failed API standalone fallback banner. Test responsive keyboard controls and iframe resizing.
9. Production build tested under repository path, no 404s for worker/assets/SDK; authorized remote iframe verified if published.
10. Deliver written validation report with actual test results; list untested external integrations and limitations.

### Scientific benchmark plan

- Compare high/low speed factor assumption with constant EF baseline, but only compare actual measurement error if independent reference is present.
- Model comparison: persistence vs seasonal median vs XGBoost on same temporal split and available features.
- Stock cross-check: where both suitable AGB raster and class densities exist, compare estimates by class/AOI with caveat different spatial resolution, pools and years; note comparison is not independent ground truth. Do not force agreement or average arbitrarily.
- Try multiple AOIs and week ranges (same data support), validate coverage, sensitivity and spatial aggregation conservation.
- Use data records, not invented rows. Save benchmark csv/results with commit/data hash, date, seed and config. Label synthetic experiments vs real pilot.
- Obtain optional independent traffic counts and expert review before claiming research validity.

---

## 14. EYSA DEMONSTRATION AND RESEARCH OUTPUTS

Suggested five-minute demo:
1. Draw AOI over a corridor or urban catchment. Choose date range with actual available/synthetic-labelled data.
2. Show network clipping, speed map, count/source distinction and exact traffic CO₂ for period.
3. Overlay land use and satellite vegetated area. Display native biomass layer/reference year and estimate aboveground stock without tree inventory.
4. Compare dated emission and estimated period sequestration in same units, not subtract stock. Map where road emissions are concentrated and vegetation stocks occur.
5. Switch to future prediction. Explain actual model validation if enough authorized data exist; otherwise explicitly use scenario mode. Simulate lower traffic activity, fleet shift, vegetation change and see changed outputs.
6. Compare baseline with scenario and uncertainty/coverage. Export reproducible report.
7. Demonstrate in Experience Builder via embedded live site; include standalone fallback.

Research novelty framing (to substantiate through literature review, not claim world-first):
**AOI-driven spatiotemporal integration of traffic-related CO₂, satellite-derived biomass, vegetation removal estimates and uncertainty-aware forecasting/scenarios, with matching spatial/time boundaries rather than static carbon maps.**

Deliver:
- Methods (formula, source lineage, units, accounting boundary, limitations).
- Actual validation and benchmark tables.
- Architecture diagram, study dataset descriptions, original GIS screenshots from actual app.
- Data/ethics/license statement, reproducibility script and demo scenario.
- Clearly disclose current/historical access restrictions and data gaps; confirm eligibility and student contribution.

---

## 15. DEVELOPMENT PHASES AND ACCEPTANCE GATES

**Phase 0 — Bootstrap:** repo inspection, scaffold, dev build, test harness, docs & dependency pinning.

**Phase 1 — Synthetic functional AOI MVP:** deterministic road/landuse/vegetation/raster and hourly speed/count demo; true GIS clipping/zonal stats; date filtering; actual CO₂/stock/rate formulas. Tests must pass before visual polishing.

**Phase 2 — Real Data Import:** validated landuse/vegetation/AGB imports, dataset registry & CRS handling, road import, count import/profile model; provenance, coverage and N/A cases. No tree inventory.

**Phase 3 — Current Traffic & History:** TomTom adapter, safe key handling, matching, quota, scheduler disabled by default; authorised retention/import; coverage/date states. Test with mocked API first. Optional live verification only with authorized key and usage.

**Phase 4 — Prediction & Scenario:** feature pipeline, baseline & XGBoost training/backtest, gating model eligibility, uncertainty/metrics. If data absent, carry synthetic pipeline test + real mathematical scenario mode, not misleading ML. Short/long-term distinction.

**Phase 5 — ArcGIS UI & Reporting:** ArcGIS map with true layers, draw AOI, timelines and charts, comparison, reports, polished responsive user journey and static fallback. User actions genuinely calculate.

**Phase 6 — Validation:** test geometry, numerical known truth, missing cases, AOI coverage, sensitivity and benchmarks; actual reporting, performance and UI QA. Fix errors and list unvalidated external components.

**Phase 7 — Deployment Ready:** GitHub Pages build and workflow; optional backend Compose/Nginx template and security guide; Experience Builder embedding instructions. Publish only on authorized request and verify actual URLs.

### Definition of done

- Application runs locally from documented steps; no key required for synthetic mode.
- User can draw AOI, select available historical interval, estimate road-transport emissions, biomass carbon stock, period vegetation removal and comparison with uncertainty/coverage.
- No individual-tree inventory needed.
- Real traffic integration configurable and honest, backend continuous collection optional and rights-aware. Historical data not fabricated.
- ML pipeline works and gated by real data; what-if simulation functional regardless of ML availability.
- Computation verified with known fixture, missing cases, dates and spatial tests.
- ArcGIS interactive map, exported reproducible results, UI usable embedded and without paid services.
- GitHub Pages deploy-ready build plus optional VPS API. Live URLs/service claims only after verification.
- Include remaining limitations and user-supplied data requirements in final handoff.

---

## 16. OFFICIAL REFERENCES / DATA LINKS

Use current official sources when implementing; verify product versions and usage/rights. Do not copy proprietary datasets or large source passages.

- TomTom Flow Segment Data: https://docs.tomtom.com/traffic-api/documentation/tomtom-maps/v1/traffic-flow/flow-segment-data
- TomTom Traffic API market coverage: https://docs.tomtom.com/traffic-api/documentation/tomtom-maps/v1/product-information/market-coverage
- TomTom pricing: https://docs.tomtom.com/pricing
- TomTom Traffic Stats historical product: https://docs.tomtom.com/traffic-stats/documentation/product-information/introduction
- TomTom historical data latency and archive: https://docs.tomtom.com/traffic-stats/documentation/user-guide/how-it-works/data-archive-process
- TomTom Historical Traffic Volumes (separate product, not assumed free): https://www.tomtom.com/products/historical-traffic-volumes/
- KKR Road Traffic Volume Malaysia: https://rtvm.kkr.gov.my/
- OpenStreetMap copyright / license: https://www.openstreetmap.org/copyright
- ESA CCI Biomass data: https://climate.esa.int/en/projects/biomass/data/
- ESA WorldCover: https://worldcover.esa.int/
- IPCC 2006 Guidelines, Volume 4, Settlements: https://www.ipcc-nggip.iges.or.jp/public/2006gl/pdf/4_Volume4/V4_08_Ch8_Settlements.pdf
- IPCC 2006 Guidelines, Volume 4, Forest Land (carbon fraction): https://www.ipcc-nggip.iges.or.jp/public/2006gl/pdf/4_Volume4/V4_04_Ch4_Forest_Land.pdf
- COPERT methodology: https://copert.emisia.com/copert/methodology/
- ArcGIS Maps SDK for JavaScript: https://developers.arcgis.com/javascript/latest/
- ArcGIS Experience Builder Embed widget: https://doc.arcgis.com/en/experience-builder/12.1/configure-widgets/embed-widget.htm
- Vite static deployment guide: https://vite.dev/guide/static-deploy.html
- GitHub Pages automatic deployment: https://docs.github.com/en/get-started/start-your-journey/deploying-your-website-automatically

End of master specification. Begin Phase 0, implement and verify core mathematical/geospatial computation before adding advanced modelling and presentation. Deliver the actual app source and runnable tests, not a mockup.
