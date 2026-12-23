export type Ring = [number, number][]
export type Aoi = { type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] }
export type Mode = 'current' | 'recorded_or_imported' | 'estimated_profile' | 'forecast'
export type Status = 'complete' | 'partial' | 'unavailable'
export interface Req {
  aoi: Aoi; start_date?: string; end_date?: string; start_hour?: number; end_hour?: number; timezone?: string; traffic_mode: Mode
  ef_method?: 'speed_dependent' | 'constant'; stock_method?: 'agb_raster' | 'class_density' | 'none'
  sequestration_method?: 'class_annual_rate' | 'none'; grid_m?: 250 | 500 | 1000 | null
}
export interface Feature<P = any> { type: 'Feature'; geometry: any; properties: P }
export interface FC<P = any> { type: 'FeatureCollection'; features: Feature<P>[] }
export interface DemoData {
  manifest: any; factors: any; profiles: any; traffic: any; agb: any; forecast: any
  roads: FC; landuse: FC; vegetation: FC
}
export interface Metric { value: number | null; low: number | null; high: number | null; unit: string; status: Status }
export interface Segment {
  segment_id: string; name: string | null; road_class: string; direction: string; length_km: number; mean_speed_kmh: number | null; free_flow_kmh: number | null
  congestion_index: number | null; vehicles: number | null; co2_t: number | null; intensity_kg_km_h: number | null; covered_fraction: number; provenance: string; geometry: any
}
export interface GridCell { id: string; area_ha: number; co2_t: number | null; stock_tc: number | null; geometry: any }
export interface Result {
  job_id?: string; engine: string; method_version: string; data_status: string; traffic_mode: Mode
  interval: { start_utc: string; end_utc: string; hours: number; truncated: boolean; timezone: string }
  aoi: { area_ha: number; inside_coverage_fraction: number }
  network: { directed_length_km: number; by_class_km: Record<string, number> }
  coverage: { expected_km_h: number; covered_km_h: number; fraction: number; speed_fraction: number; volume_fraction: number; gaps_km_h: Record<string, number> }
  emissions: Metric & { range_kind: string; per_ha: number | null; by_category: Record<string, number>; by_class: Record<string, number>; series: { start: string; co2_t: number | null; covered_fraction: number }[] }
  segments: Segment[]
  vegetation: { area_ha: number; share_of_aoi: number; by_class_ha: Record<string, number>; landuse_ha: Record<string, number>; vegetation_by_landuse_ha: Record<string, number>; landuse_unmapped_ha: number; plantable_ha: number; woody_ha: number; vintage: number | null }
  stock: Metric & { co2_equivalent_t: number | null; method: string; vintage: number | null; valid_ha: number; nodata_ha: number; coverage_fraction: number; class_density_comparison: { value: number | null; low: number; high: number; classes_without_factor: string[] } }
  removal: Metric & { coverage_fraction: number; classes_without_factor: string[]; by_class: Record<string, number>; year_fraction: number; basis: string }
  balance: Metric & { matching_ratio_pct: number | null; reason: string | null }
  grid: GridCell[]; notes: string[]
}
export interface ScenarioSettings {
  horizon_years: number; growth_pct: number; reduction_pct: number; ev_share_pct: number; added_ha: number; lost_ha: number
  survival_pct: number; maturity_years: number; rate_level: 'low' | 'central' | 'high'
}
export interface ScenarioYear {
  year: number; baseline_co2_t: number | null; scenario_co2_t: number | null; baseline_removal_t: number | null; scenario_removal_t: number | null
  baseline_stock_tc: number | null; scenario_stock_tc: number | null; baseline_balance_t: number | null; scenario_balance_t: number | null
}
export interface ScenarioResult {
  settings: ScenarioSettings; years: ScenarioYear[]; assumptions: string[]
  at_horizon: { avoided_co2_t: number | null; additional_removal_t: number | null; balance_improvement_t: number | null; balance_improvement_pct: number | null }
}
