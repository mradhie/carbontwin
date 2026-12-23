# Decision log

| Decision | Reason |
|---|---|
| Two engines (Python and browser) with a parity fixture | The static demo must calculate for real without a server. Ten cases must agree to 1e-6. |
| Lengths and areas in EPSG:32648 | Same plane basis in both engines. Scale error in Johor is below 0.1 % in area. |
| Biomass pixels are intersected as polygons on their native grid | Keeps mass; nothing is resampled. |
| No balance when traffic coverage is below 80 % | Engineering safeguard, not a statistical rule. Partial totals are never scaled up. |
| Emission range multiplies the low/high volume and factor ranges | Conservative combination. It is labelled as a range, not a confidence interval. |
| Biomass uncertainty is treated as fully correlated between pixels | Avoids a falsely narrow range. |
| Hour range is one continuous window from start date to end date | Simple half-open interval. It is not a daily repeating window. |
| XGBoost is used only if it beats the baseline on calibration and test data | Blueprint 9.1. In the demo it wins for speed and loses for volume, so volume uses the seasonal median. |
| Analysis endpoint runs synchronously and returns a job ID | Requests are capped in size; a queue would add moving parts without need. |
| Real project requires `API_KEY` | Imported data are private by default. |
| Synthetic factors cannot be imported into the real project | Prevents test coefficients from appearing in real results. |
| PROJ and GDAL variables are cleared inside the app process | PostgreSQL 13 on the development PC points `PROJ_LIB` at an incompatible database. |
| Section 9.3 optimisation is not built | The blueprint marks it optional, after core validation with real data. |
