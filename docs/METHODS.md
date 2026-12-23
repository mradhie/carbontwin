# Methods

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
