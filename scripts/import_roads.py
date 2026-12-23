from _cli import im, parser, run
a = parser("Import directed roads (GeoJSON, GPKG, zipped shapefile)", ("--input", {"required": True}), ("--source-id", {"required": True})).parse_args()
run(lambda u: im.import_roads(u, a.project, a.input, a.source_id, a.license))
