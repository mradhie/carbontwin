from _cli import im, parser, run
a = parser("Import land use", ("--input", {"required": True}), ("--crosswalk", {}), ("--vintage", {})).parse_args()
run(lambda u: im.import_landuse(u, a.project, a.input, a.license, a.crosswalk, a.vintage))
