from _cli import im, parser, run
a = parser("Import counts CSV: segment_id,interval_start,interval_end,category,count", ("--csv", {"required": True}), ("--timezone", {"default": "Asia/Kuala_Lumpur"}), ("--source-id", {}),
           ("--rel-low", {"type": float, "default": .9}), ("--rel-high", {"type": float, "default": 1.1})).parse_args()
run(lambda u: im.import_counts(u, a.project, a.csv, a.license, a.timezone, a.source_id, a.rel_low, a.rel_high))
