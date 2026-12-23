import os

# Another PostGIS/GDAL install can set these machine-wide and point pyproj/rasterio at an old proj.db.
# The pinned wheels carry their own data, so ignore them in this process only.
for _k in ("PROJ_LIB", "PROJ_DATA", "GDAL_DATA", "GDAL_DRIVER_PATH"):
    os.environ.pop(_k, None)
