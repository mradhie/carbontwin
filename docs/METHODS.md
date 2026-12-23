# Methods

## Public site (`frontend/src/core/model.ts`)

- **Vehicle CO2** = road length x carriageway share x vehicles per day x 365 x sum over types (share x kg CO2/km at speed v). A one-way carriageway gets half of the two-way count.
- **kg CO2/km** = (a/v + b + c v + d v^2) x kg CO2 per litre. A speed outside a curve's valid range uses the nearest valid speed. Motorcycles use a constant.
- **Volume**: JR204 for all of Lebuhraya Skudai, JR218 for all of Lebuhraya Pasir Gudang, the median of 12 Johor stations for other trunk and primary roads, nothing for the rest. One station stands for a whole corridor, which is a simplification.
- **Range**: speed from 20 to 70 km/h, and the quartiles of the 12 stations for modelled roads. It is not a confidence interval, and it leaves out factor, mix and count error.
- **History**: each year's count and mix at one fixed speed and vehicle technology. Years without a mix survey use the 2022-2024 mean.
- **Now**: the latest daily average divided by 24. With a TomTom key, sampled roads use live speed; volume stays an average.
- **Stock** = biomass x 0.47, plus or minus one standard deviation, treated as fully correlated. Above ground only.
- **Uptake** = area x rate for tree cover, mangrove and oil palm. Tree cover: 4.3 / 5.7 / 9.1 t dry matter/ha/yr x 0.47 x 44/12. BTR1 prints "t C/ha"; reading it as carbon would give about twice the national removal in its Table SIC6.2, so it is read as dry matter. **This is our interpretation and needs an expert check.**
- **Difference** = vehicle CO2 minus uptake. Stock is never subtracted. Low road coverage is stated beside it.
- **Scenario**: user settings only. Tree planting reaches its full rate after 10 years.

## Optional API (`backend/app/engine.py`)

Boundary: road-transport tailpipe CO2, living aboveground vegetation carbon, and modelled vegetation removal. Nothing else is included.

| Quantity | Formula | Unit |
|---|---|---|
| Congestion index | 100 x max(0, 1 - v / v_freeflow) | % |
| Emission | L x hours x sum over categories (Q x EF(v)) | kg CO2 |
| Flow from AADT | AADT x day multiplier x hour share x vehicle share | veh/h |
| Stock, biomass map | sum (AGB x overlap area x carbon fraction) | t C |
| Stock, class density | sum (area x density) | t C |
| CO2 equivalent of stock | stock x 44/12 | t CO2 |
| Removal | sum (area x annual rate x days / 365 or 366) | t CO2 per period |
| Balance | emission - removal | t CO2 per period |

- Roads are clipped to the area. A segment's flow and speed are assumed to hold along its whole length.
- EF is interpolated between speed points. A speed outside the table gives no result, with the reason.
- A missing speed, count or factor makes that road-hour missing, not zero. Coverage = usable km x h / expected km x h.
- Biomass is per hectare of total pixel area, so it is not multiplied by vegetation share again.
- The two stock methods are alternatives and are never added.
- Dates are Kuala Lumpur days, turned into a half-open UTC interval.
- Removal is an annual rate shared out over the period, not a measurement for that week.
- Scenario: baseline is growth only. Traffic reduction and electric share grow linearly to the horizon. New trees ramp linearly to maturity after survival losses. Speeds do not change.
- Forecast: 168 hours ahead. Features use only values before the issue time. Data are split by time into training, calibration and a final 14-day test. Intervals are split-conformal at 90 %.

`carbon_stock.annual_stock_change` holds the two-year change formula. It is tested but not shown in the UI, because the demo has one biomass year.
