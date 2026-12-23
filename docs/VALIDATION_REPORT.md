# Validation report

## Public site on open data, 2026-12-23

| Check | Result |
|---|---|
| Model tests | 48 passed |
| Production build in headless Chromium: three pages, live Esri tiles, drawing, upload, export, Malay, phone width, embed | 8 passed |

For seven places the browser model was compared with a separate Python calculation from the full-resolution sources: area within 0.01 %, biomass within 0.5 %, road length by class within 1 % (or 0.1 km), land classes within 3 % (or 0.2 % of the place).

**This shows that the arithmetic is right, not that the CO2 is right.** No total has been compared with fuel sales, a local inventory or field plots. TomTom was tested with a simulated reply, not a real key.

Main weaknesses, largest first: 66 % of mapped road length in the district has no volume; most of the total comes from one modelled volume; speed is assumed; UK vehicle factors; forest growth rates applied to urban trees.

The Skudai counts swing sharply (149,199 in 2018, 88,738 in 2019, 42,046 in 2021). They are used as published. Part of that may be a change in counting.

## Optional API

All data in this section are synthetic. These tests show that the software calculates as specified. **They do not show that any result is true for a real place.**

## Tests run

| Suite | Result |
|---|---|
| Backend: numerics, engine, API, provider (mocked), forecast | 50 passed |
| Backend: PostGIS import, isolation, quota, collector | 8 passed |
| Docker Compose stack against the fixture | Same totals to 12 digits |

The known answers in blueprint section 13 (1-12) are covered: clipping, holes, 40 kg CO2 case, half-hour overlap, time zone, 23.5 t C, 60 t C, 0.767123 t CO2, balance of 4, conservation over grid, road, category and time.

While a Docker build was using most of the PC's memory, three browser tests twice missed a 5-second limit because the page was still loading. The limit is now 20 seconds, and three further cold starts passed 24 of 24. Normal page load was 0.5-1.0 s.

## Forecast backtest (synthetic)

Unseen last 14 days, mean absolute error:

| Target | Last value | Same hour last week | Median of 4 weeks | XGBoost | Used | 90 % interval coverage |
|---|---|---|---|---|---|---|
| Speed (km/h) | 4.43 | 2.43 | 1.97 | 1.90 | XGBoost | 90.1 % |
| Volume (veh/h) | 548.9 | 71.1 | 56.7 | 63.2 | Median of 4 weeks | 94.7 % |

XGBoost is 3.7 % better than the median for speed and 11.5 % worse for volume. The test block can demote XGBoost to the baseline, so the reported error of the chosen method can be slightly optimistic. There are only two test weeks. Generalising to new roads was not tested.

## Sensitivity

`docs/benchmark.csv` compares factor and stock methods over four areas and two weeks. The two stock methods differ because they use different inputs; neither is ground truth.

## Not validated

- Real traffic, counts, land use, vegetation, biomass or emission factors. None have been supplied.
- Live TomTom calls: only documented-shape mock replies were used.
- GitHub Pages, GitHub Actions, Experience Builder and any VPS: files are ready, nothing was published.
- Accuracy against field measurements. This needs independent counts and expert review.
