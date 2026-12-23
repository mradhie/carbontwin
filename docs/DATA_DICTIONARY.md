# Data dictionary

| File | Required columns | Optional |
|---|---|---|
| Roads (lines, one per direction) | `segment_id`, `direction`, `road_class` | `name`, `free_flow_kmh`, `aadt` (one direction), `tracked` |
| Land use (polygons, no overlaps) | `class_code` | `planting_eligible` |
| Vegetation (polygons, no overlaps) | `class_code` | |
| Speeds CSV | `segment_id`, `interval_start`, `interval_end`, `speed_kmh` | |
| Counts CSV | `segment_id`, `interval_start`, `interval_end`, `category`, `count` | |
| Biomass raster | dry aboveground biomass, Mg/ha of total pixel area, with CRS and NoData | matching uncertainty raster |

- Vector files need a CRS. Timestamps are ISO 8601; without an offset they are read as Kuala Lumpur time.
- `count` is vehicles in the interval for that segment's direction. `category` is `total` or a name used in the factor file. `total` is split with the vehicle shares in the profile file.
- Factor and profile JSON files use the layout of `frontend/public/demo/factors.json` and `profiles.json`. Copy the layout, not the numbers.
- Crosswalk JSON: `{"source class": {"class_code": "open_space", "planting_eligible": true}}`.
- Database tables: `backend/migrations/001_init.sql`.
