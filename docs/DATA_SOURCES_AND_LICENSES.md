# Data sources and licences

Files are in `frontend/public/data/`, with checksums in `manifest.json`. All were read on 2026-12-23.

| Source | Date | Used for | Licence and limits |
|---|---|---|---|
| OpenStreetMap, Geofabrik extract | 2026-12-22 | Roads, land use, boundaries | ODbL 1.0. Credit required. `roads.json`, `places.json` and the land-use part of `cover.bin.gz` are derived databases under ODbL. 43 % of the district has no OSM land-use class. |
| ESA WorldCover v200 | 2021 | Land cover, 10 m (every second pixel shipped) | CC BY 4.0 |
| ESA CCI Biomass v7.0 | 2023 | Above-ground biomass and its standard deviation, about 100 m | Free use with credit |
| Statistik Pengangkutan Malaysia 2025, Table 1.12 | 2016-2025 | Average daily traffic, 12 Johor stations | Published statistics, quoted with source |
| Malaysia Transport Statistics 2021-2024, Table 1.14 | 2021-2024 | Vehicle mix at JR204. The 2025 edition prints N/A. | As above |
| UK DfT TAG Data Book v2.04, Table A 1.3.8 | 2015 fleet | Litres per km by speed | OGL v3.0. UK fleet. |
| UK Government GHG factors 2026 v1.2 | 2026 | kg CO2 per litre (100 % mineral fuel); average motorbike per km | OGL v3.0 |
| Malaysia BTR1, Tables SIC6.12 and SIC6.15 | Dec 2024 | Growth rates for forest, mangrove, oil palm | UNFCCC submission, quoted with source |
| Esri World Street Map, Imagery, Gray Canvas | Live | Basemaps, credit shown on the map | Esri terms. Used without a key; check the terms before heavy or commercial use. |
| TomTom Flow Segment Data | Live, optional | Speed, with the visitor's own key | Terms on storage could not be read, so nothing is stored. |

Looked for and not available openly: KKR RTVM counts (login required), expressway counts, hourly profiles, a Malaysian speed-based CO2 factor. The IPCC chapters could not be downloaded; the 0.47 carbon fraction was confirmed only through a secondary source.
