# Data sources and licences

Only the synthetic demo files are included. Their checksums are in `frontend/public/demo/manifest.json`. **No real dataset has been downloaded or imported.**

| Source | Use | Status and what to check |
|---|---|---|
| TomTom Flow Segment Data | Current speed | Endpoint and fields checked 2026-12-23. Pricing page lists 20,000 free requests a month. The pages read say nothing about storage, display or model training: read the terms or ask TomTom before setting those flags to true. |
| KKR RTVM, or your own survey | Vehicle counts | Access and reuse terms to be confirmed. |
| OpenStreetMap | Roads; optional background | ODbL, attribution required. |
| ESA CCI Biomass | Biomass and uncertainty | Check version, year and terms on download. |
| ESA WorldCover | Land-cover context | Check version and terms. |
| COPERT / EMEP-EEA, IPCC, local studies | Factors | European vehicle factors may not fit the Malaysian fleet. Record the table and page used. |
| ArcGIS Maps SDK for JavaScript | Map display | Esri terms apply. No Esri basemap or key is used. |

Speed is not a vehicle count. Without counts or a stated AADT profile, total CO2 stays N/A.
