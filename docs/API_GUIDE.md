# API guide

Interactive schema: `/docs`. Send `X-API-Key` when `API_KEY` is set (always for `PROJECT=real`).

| Endpoint | Purpose |
|---|---|
| `GET /health` | Service and database state |
| `GET /v1/catalog` | Coverage, dates, datasets, limits, collector state |
| `GET /v1/source-layers/{roads,landuse,vegetation}` | Source layers as GeoJSON |
| `GET /v1/traffic/latest` | Latest stored hour; never calls the provider |
| `POST /v1/analysis` | Run an analysis; returns results and `job_id` |
| `GET /v1/analysis/{id}`, `/layers` | Saved result; map layers |
| `POST /v1/scenarios` | What-if projection for a `job_id` |
| `GET /v1/forecast/status`, `POST /v1/forecast` | Model state; forecast for an area. 409 if no model qualifies |
| `GET /v1/export/{id}?format=json,csv,geojson` | Download (one format) |

```json
{"aoi": {"type": "Polygon", "coordinates": [[[103.635,1.55],[103.645,1.55],[103.645,1.56],[103.635,1.56],[103.635,1.55]]]},
 "start_date": "2026-12-14", "end_date": "2026-12-20", "traffic_mode": "recorded_or_imported", "grid_m": 250}
```

Limits: 92 days, 100 km2, 2,000 vertices, 512 kB per request, 60 POST requests a minute per client. Invalid input returns 422 with a reason.
