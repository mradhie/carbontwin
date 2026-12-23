# User guide

1. **Draw area**, upload a GeoJSON polygon, or enter coordinates. Results update when the area is complete.
2. Choose the traffic source and dates, then press **Analyse**.
3. Read the tabs. "Partial data" means some road-hours are missing; the Traffic tab lists why.
4. Click a road or grid cell for its values. Move **Speed on map** to see one hour.
5. Export under **Methods & export**.

| Traffic source | Meaning |
|---|---|
| Recorded or imported | Only stored records. Dates without records give N/A. |
| Latest stored hour | A rate in t CO2 per hour, not a total. |
| Estimated from daily average | Modelled from AADT profiles. Not observed. |
| Forecast | Next 7 days after the last record, if a model exists. |

## Use your own data

Needs PostGIS (`DATABASE_URL` in `.env`). Run `python -m app.db.migrate` in `backend`, then from the project folder:

```powershell
$py = "backend\.venv\Scripts\python"
& $py scripts\import_roads.py --input roads.gpkg --source-id my-roads --license "Own data"
& $py scripts\import_landuse.py --input landuse.gpkg --crosswalk crosswalk.json --vintage 2025 --license "Own data"
& $py scripts\import_vegetation.py --input vegetation.gpkg --vintage 2025 --license "Own data"
& $py scripts\register_biomass.py --agb data\private\agb.tif --uncertainty data\private\agb_sd.tif --year 2022 --license "ESA CCI terms"
& $py scripts\import_traffic.py --csv speeds.csv --license "..."
& $py scripts\import_counts.py --csv counts.csv --license "..."
& $py scripts\import_factors.py --factors factors.json --profiles profiles.json --source "Full citation"
```

Then set `PROJECT=real` and `API_KEY`, and start the API. Column names are in `DATA_DICTIONARY.md`. Each import checks the file and stops with a reason if something is wrong.

A green/not-green vegetation mask is enough for area. Stock and removal also need a biomass map or sourced class factors.
