from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT / ".env", extra="ignore")
    app_env: str = "local"
    app_timezone: str = "Asia/Kuala_Lumpur"
    database_url: str = ""
    project: str = "demo"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    api_key: str = ""
    raster_dir: str = "data/private"
    max_aoi_km2: float = 100
    max_days: int = 92
    rate_limit_per_min: int = 60
    traffic_provider: str = "tomtom"
    tomtom_api_key: str = ""
    traffic_collector_enabled: bool = False
    traffic_retention_authorised: bool = False
    traffic_model_training_authorised: bool = False
    traffic_public_display_authorised: bool = False
    traffic_monthly_request_budget: int = 16000
    traffic_sample_interval_min: int = 60
    max_tracked_segments: int = 20


@lru_cache
def settings():
    return Settings()
