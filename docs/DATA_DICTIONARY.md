# Data dictionary

## Public site, `frontend/public/data/`

| File | Content |
|---|---|
| `manifest.json` | Sources, dates, licences, grids, class lists, SHA-256 |
| `roads.json` | Per road: name, class index, share of the two-way count (0.5 or 1), station or null, longitude/latitude line |
| `places.json` | Place outlines |
| `traffic.json` | Vehicles per day by station and year; vehicle mix in percent |
| `factors.json` | Vehicle and vegetation factors with sources |
| `cover.bin.gz` | One byte per 20 m cell, row by row from the north-west: land cover x 16 + land use. 0 = outside |
| `biomass.bin.gz` | Little-endian 16-bit integers: biomass grid (t/ha), then its standard deviation |

## Optional API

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
- Factor and profile JSON files use the layout of `backend/demo_data/factors.json` and `profiles.json`. Copy the layout, not the numbers.
- Crosswalk JSON: `{"source class": {"class_code": "open_space", "planting_eligible": true}}`.
- Database tables: `backend/migrations/001_init.sql`.
