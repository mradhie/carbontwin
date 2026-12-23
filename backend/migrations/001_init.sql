CREATE EXTENSION IF NOT EXISTS postgis;
CREATE TABLE projects (
  project text PRIMARY KEY, coverage geometry(MultiPolygon,4326), vegetation_year int);
CREATE TABLE datasets (
  dataset_id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project text NOT NULL REFERENCES projects ON DELETE CASCADE,
  type text NOT NULL, title text NOT NULL, source_uri text, license text NOT NULL, attribution text, vintage text, units text, crs text,
  bounds geometry(Polygon,4326), checksum text NOT NULL, provenance text NOT NULL CHECK (provenance IN ('synthetic_demo','observed','imported','modelled')),
  authorized_use jsonb NOT NULL DEFAULT '{}', quality_meta jsonb NOT NULL DEFAULT '{}', acquired_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project, type, checksum),
  CHECK ((project = 'demo') = (provenance = 'synthetic_demo')));
CREATE TABLE road_segments (
  project text NOT NULL REFERENCES projects ON DELETE CASCADE, segment_id text NOT NULL, name text, direction text NOT NULL, road_class text NOT NULL,
  free_flow_kmh double precision CHECK (free_flow_kmh > 0), aadt double precision CHECK (aadt >= 0),
  geom geometry(MultiLineString,4326) NOT NULL, length_m double precision NOT NULL CHECK (length_m > 0), dataset_id uuid NOT NULL REFERENCES datasets,
  active boolean NOT NULL DEFAULT true, tracked boolean NOT NULL DEFAULT false, PRIMARY KEY (project, segment_id));
CREATE INDEX ON road_segments USING gist (geom);
CREATE TABLE traffic_matches (
  project text NOT NULL, segment_id text NOT NULL, fragment_hash text NOT NULL, method text NOT NULL, status text NOT NULL CHECK (status IN ('accepted','ambiguous','rejected')),
  distance_m double precision, heading_diff_deg double precision, overlap double precision, valid_from timestamptz NOT NULL DEFAULT now(), valid_to timestamptz,
  PRIMARY KEY (project, segment_id, fragment_hash), FOREIGN KEY (project, segment_id) REFERENCES road_segments ON DELETE CASCADE);
CREATE TABLE traffic_speed (
  project text NOT NULL, segment_id text NOT NULL, interval_start_utc timestamptz NOT NULL, interval_end_utc timestamptz NOT NULL, fetched_at timestamptz,
  timestamp_source text NOT NULL DEFAULT 'interval', speed_kmh double precision CHECK (speed_kmh BETWEEN 0 AND 250), freeflow_kmh double precision CHECK (freeflow_kmh > 0),
  confidence double precision CHECK (confidence BETWEEN 0 AND 1), road_closure boolean, source_id text NOT NULL, provenance text NOT NULL, quality_flag text,
  CHECK (interval_end_utc > interval_start_utc), PRIMARY KEY (project, segment_id, interval_start_utc, source_id),
  FOREIGN KEY (project, segment_id) REFERENCES road_segments ON DELETE CASCADE);
CREATE INDEX ON traffic_speed (project, interval_start_utc);
CREATE TABLE traffic_counts (
  project text NOT NULL, segment_id text NOT NULL, interval_start_utc timestamptz NOT NULL, interval_end_utc timestamptz NOT NULL, category text NOT NULL,
  flow_per_hr double precision NOT NULL CHECK (flow_per_hr >= 0), rel_low double precision NOT NULL DEFAULT 0.9, rel_high double precision NOT NULL DEFAULT 1.1,
  source_id text NOT NULL, provenance text NOT NULL, dataset_id uuid REFERENCES datasets,
  CHECK (interval_end_utc > interval_start_utc), PRIMARY KEY (project, segment_id, interval_start_utc, category, source_id),
  FOREIGN KEY (project, segment_id) REFERENCES road_segments ON DELETE CASCADE);
CREATE INDEX ON traffic_counts (project, interval_start_utc);
CREATE TABLE traffic_profiles (
  project text NOT NULL REFERENCES projects ON DELETE CASCADE, road_class text NOT NULL, day_type text NOT NULL CHECK (day_type IN ('weekday','saturday','sunday')),
  hour_bin int NOT NULL CHECK (hour_bin BETWEEN 0 AND 23), aadt double precision NOT NULL, day_multiplier double precision NOT NULL, hour_share double precision NOT NULL,
  speed_fraction double precision, vehicle_share jsonb NOT NULL, rel_low double precision NOT NULL, rel_high double precision NOT NULL,
  valid_from date NOT NULL, valid_to date NOT NULL, source text NOT NULL, PRIMARY KEY (project, road_class, day_type, hour_bin));
CREATE TABLE landuse (
  project text NOT NULL REFERENCES projects ON DELETE CASCADE, landuse_id text NOT NULL, class_code text NOT NULL, class_label text, planting_eligible boolean NOT NULL DEFAULT false,
  geom geometry(MultiPolygon,4326) NOT NULL, dataset_id uuid NOT NULL REFERENCES datasets, PRIMARY KEY (project, landuse_id));
CREATE INDEX ON landuse USING gist (geom);
CREATE TABLE vegetation (
  project text NOT NULL REFERENCES projects ON DELETE CASCADE, veg_id text NOT NULL, class_code text NOT NULL, vintage int NOT NULL,
  geom geometry(MultiPolygon,4326) NOT NULL, dataset_id uuid NOT NULL REFERENCES datasets, quality jsonb NOT NULL DEFAULT '{}', PRIMARY KEY (project, veg_id));
CREATE INDEX ON vegetation USING gist (geom);
CREATE TABLE raster_registry (
  dataset_id uuid NOT NULL REFERENCES datasets ON DELETE CASCADE, project text NOT NULL, local_path text NOT NULL, layer_type text NOT NULL CHECK (layer_type IN ('agb','agb_se')),
  year int NOT NULL, nodata double precision, units text NOT NULL, pixel_size double precision[], metadata jsonb NOT NULL DEFAULT '{}', checksum text NOT NULL,
  PRIMARY KEY (project, layer_type, year));
CREATE TABLE emission_factors (
  project text NOT NULL REFERENCES projects ON DELETE CASCADE, category text NOT NULL, fuel text NOT NULL DEFAULT 'fleet mix', technology text NOT NULL DEFAULT 'fleet mix',
  speed_kmh double precision, factor_kgco2_per_vkm double precision NOT NULL CHECK (factor_kgco2_per_vkm >= 0), rel_low double precision NOT NULL, rel_high double precision NOT NULL,
  source text NOT NULL, version text NOT NULL);
COMMENT ON COLUMN emission_factors.speed_kmh IS 'NULL = constant factor';
CREATE UNIQUE INDEX ON emission_factors (project, category, coalesce(speed_kmh, -1));
CREATE TABLE carbon_factors (
  project text NOT NULL REFERENCES projects ON DELETE CASCADE, vegetation_class text NOT NULL, woody boolean, density_tc_ha double precision[], annual_rate_tco2_ha double precision[],
  carbon_fraction double precision[], basis text NOT NULL, applicability text, source text NOT NULL, version text NOT NULL, PRIMARY KEY (project, vegetation_class));
CREATE TABLE aoi_jobs (
  job_id uuid PRIMARY KEY, project text NOT NULL, aoi geometry(Geometry,4326) NOT NULL, local_date_start date, local_date_end date, timezone text NOT NULL,
  utc_start timestamptz, utc_end timestamptz, mode text NOT NULL, config_hash text NOT NULL, status text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), result jsonb);
CREATE TABLE aoi_results (
  job_id uuid NOT NULL REFERENCES aoi_jobs ON DELETE CASCADE, metric_key text NOT NULL, value double precision, units text NOT NULL, status text NOT NULL, coverage double precision,
  low double precision, high double precision, missing_reason text, PRIMARY KEY (job_id, metric_key));
CREATE TABLE model_runs (
  model_id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project text NOT NULL, target text NOT NULL, details jsonb NOT NULL, status text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE forecast_values (
  model_id uuid NOT NULL REFERENCES model_runs ON DELETE CASCADE, segment_id text NOT NULL, target_start_utc timestamptz NOT NULL, forecast_issued_at_utc timestamptz NOT NULL,
  prediction double precision NOT NULL, interval_low double precision, interval_high double precision, status text NOT NULL,
  CHECK (target_start_utc >= forecast_issued_at_utc), PRIMARY KEY (model_id, segment_id, target_start_utc));
CREATE TABLE scenario_runs (
  run_id uuid PRIMARY KEY, parent_job_id uuid REFERENCES aoi_jobs ON DELETE CASCADE, assumptions jsonb NOT NULL, summary jsonb NOT NULL, method text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE provider_usage (
  provider text NOT NULL, billing_period text NOT NULL, attempted_requests int NOT NULL DEFAULT 0, successes int NOT NULL DEFAULT 0, failures int NOT NULL DEFAULT 0,
  last_request_at timestamptz, PRIMARY KEY (provider, billing_period));
