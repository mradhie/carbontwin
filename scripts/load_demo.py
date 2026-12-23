"""Load the synthetic demo into PostGIS (project 'demo')."""
from _cli import im, run
run(lambda u: print("speeds, counts:", im.load_demo(u)))
