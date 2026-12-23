# Implementation plan

Source: `CarbonTwin_Claude_Code_Master.md`. Status is updated only after the related tests have run.

| Phase | Scope | Status |
|---|---|---|
| 0 | Scaffold, pinned dependencies, test harness | done |
| 1 | Synthetic data, GIS clipping, zonal statistics, CO2/stock/removal formulas | done |
| 2 | Import of roads, land use, vegetation, biomass, counts, speeds; registry; PostGIS | done |
| 3 | TomTom adapter, matching, quota, collector (off by default) | done |
| 4 | Forecast pipeline with gate; scenarios | done |
| 5 | ArcGIS UI, charts, export | done |
| 6 | Validation report | done |
| 7 | GitHub Pages workflow, Compose/Nginx templates, guides | done |

"Done" means built and tested with synthetic data and mocked provider replies. Still open, and needing the owner:

- [ ] Publish to GitHub Pages and check the live URL
- [ ] Embed the live URL in Experience Builder
- [ ] Supply real roads, counts, land use, vegetation, biomass and sourced factors
- [ ] Confirm TomTom storage, display and training rights
- [ ] Independent validation of real results
- [ ] Optional: spatial optimisation (blueprint 9.3)
