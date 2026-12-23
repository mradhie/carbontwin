import pytest
from datetime import datetime, timezone
from app.db.demo_store import DemoStore

NOW = datetime(2026, 12, 23, 4, tzinfo=timezone.utc)
AOI = {"type": "Polygon", "coordinates": [[[103.635, 1.55], [103.645, 1.55], [103.645, 1.56], [103.635, 1.56], [103.635, 1.55]]]}


@pytest.fixture(scope="session")
def store():
    return DemoStore()


@pytest.fixture
def req():
    return {"aoi": AOI, "start_date": "2026-12-14", "end_date": "2026-12-20", "timezone": "Asia/Kuala_Lumpur",
            "traffic_mode": "recorded_or_imported", "stock_method": "agb_raster", "sequestration_method": "class_annual_rate", "grid_m": 250}
