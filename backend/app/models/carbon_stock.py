"""Aboveground carbon stock (blueprint 6.4). Stock is tC, never a flux."""
C_TO_CO2 = 44 / 12


def stock_from_agb(agb_mg_ha, area_ha, carbon_fraction):
    return agb_mg_ha * area_ha * carbon_fraction


def stock_from_density(area_ha, density_tc_ha):
    return area_ha * density_tc_ha


def co2_equivalent(tc):
    return tc * C_TO_CO2


def annual_stock_change(cs1, cs2, y1, y2):
    """tC per year; negative means loss of living biomass."""
    if y2 <= y1:
        raise ValueError("second year must be later")
    return (cs2 - cs1) / (y2 - y1)
