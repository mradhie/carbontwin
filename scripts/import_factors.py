from _cli import im, parser, run
a = parser("Import emission/carbon factors and optional AADT profiles (JSON, same layout as the demo files)", ("--factors", {"required": True}), ("--profiles", {}), ("--source", {"required": True}), licensed=False).parse_args()
def go(u):
    im.import_factors(u, a.project, a.factors, a.source)
    if a.profiles:
        im.import_profiles(u, a.project, a.profiles, a.source)
run(go)
