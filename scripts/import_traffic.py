from _cli import im, parser, run
a = parser("Import speeds CSV: segment_id,interval_start,interval_end,speed_kmh", ("--csv", {"required": True}), ("--timezone", {"default": "Asia/Kuala_Lumpur"}), ("--source-id", {})).parse_args()
run(lambda u: im.import_speeds(u, a.project, a.csv, a.license, a.timezone, a.source_id))
