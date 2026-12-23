from _cli import im, parser, run
a = parser("Register aboveground biomass rasters (Mg/ha)", ("--agb", {"required": True}), ("--uncertainty", {}), ("--year", {"required": True, "type": int}), ("--units", {"default": "Mg/ha"})).parse_args()
run(lambda u: im.register_biomass(u, a.project, a.agb, a.year, a.license, a.uncertainty, a.units))
