from _cli import im, parser, run
a = parser("Import vegetation polygons", ("--input", {"required": True}), ("--vintage", {"required": True, "type": int})).parse_args()
run(lambda u: im.import_vegetation(u, a.project, a.input, a.license, a.vintage))
