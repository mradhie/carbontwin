from datetime import date
from typing import Any, Literal, Optional
from uuid import UUID
from pydantic import BaseModel, ConfigDict, Field


class AnalysisRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    aoi: dict[str, Any]
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    start_hour: float = Field(0, ge=0, lt=24)
    end_hour: float = Field(24, gt=0, le=24)
    timezone: Literal["Asia/Kuala_Lumpur"] = "Asia/Kuala_Lumpur"
    traffic_mode: Literal["current", "recorded_or_imported", "estimated_profile", "forecast"] = "recorded_or_imported"
    ef_method: Literal["speed_dependent", "constant"] = "speed_dependent"
    stock_method: Literal["agb_raster", "class_density", "none"] = "agb_raster"
    sequestration_method: Literal["class_annual_rate", "none"] = "class_annual_rate"
    grid_m: Optional[Literal[250, 500, 1000]] = None


class ScenarioRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    job_id: UUID
    horizon_years: int = Field(10, ge=1, le=20)
    growth_pct: float = Field(2, ge=-10, le=10)
    reduction_pct: float = Field(0, ge=0, le=100)
    ev_share_pct: float = Field(0, ge=0, le=100)
    added_ha: float = Field(0, ge=0)
    lost_ha: float = Field(0, ge=0)
    survival_pct: float = Field(80, ge=0, le=100)
    maturity_years: float = Field(20, ge=1, le=60)
    rate_level: Literal["low", "central", "high"] = "central"
