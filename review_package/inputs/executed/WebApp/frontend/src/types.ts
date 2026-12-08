// Shared response types for the NDMA earthquake simulation API.
// These mirror the FastAPI payloads in 04_WEB_APP/backend/app.

export interface HealthCapabilities {
  python: string;
  opensees_exe: { path: string; exists: boolean };
  verified_ifc: { path: string; exists: boolean; sha256: string };
  verified_step: { path: string; exists: boolean };
  ifc_workflow: { path: string; exists: boolean };
  benchmark: { tcl: string; exists: boolean; ground_motions_exist: boolean };
  frontend_build: { path: string; exists: boolean };
}

export interface Health {
  status: string;
  app: string;
  time: string;
  capabilities: HealthCapabilities;
  packages: Record<string, string>;
  counts: { uploaded_models: number; jobs: number };
  limits: {
    max_upload_bytes: number;
    benchmark_timeout_s: number;
    ifc_timeout_s: number;
  };
}

export interface AnalysisModel {
  id: string;
  name: string;
  kind: "benchmark" | "ifc_derived" | string;
  status: string;
  description: string;
  provenance: string;
  solver: string;
  units: Record<string, string>;
  time_step_s: number;
  nsteps: number;
  duration_s: number;
  ground_motion_dt_s: number | null;
  ground_motion_ids: string[];
  disabled_ground_motions: Record<string, string>;
  element_level_mapping: boolean;
  element_level_mapping_note: string | null;
  analytical_geometry: AnalyticalGeometry | null;
  requires_verified_ifc: boolean;
  available: boolean;
  unavailable_reason: string | null;
  conversion: ConversionStatus | null;
}

export interface FrameGeometry {
  kind: "frame3d";
  unit: string;
  storey_height_m: number;
  bay_x_m: number;
  bay_y_m: number;
  nodes: Record<string, [number, number, number]>;
  columns: [number, number][];
  beams: [number, number][];
  diaphragm_nodes: number[];
  note: string;
}

export interface MeshExtentGeometry {
  kind: "mesh_extent";
  unit: string;
  note: string;
}

export type AnalyticalGeometry = FrameGeometry | MeshExtentGeometry;

export interface GroundMotion {
  id: string;
  name: string;
  kind: string;
  enabled: boolean;
  reason: string | null;
  dt_s: number | null;
  scale_factor: number | null;
  scale_factor_note: string | null;
  amplitude_units: string | null;
  nrows: number | null;
  validated_with: string[];
  notes: string[];
}

export interface ConversionStatus {
  available: boolean;
  reason: string;
  verified_reference_match: boolean;
  model_sha256?: string;
  verified_sha256?: string;
  step_file?: string;
  mapping_level?: string;
  element_level_mapping?: boolean;
  missing_assets?: string[];
}

export interface ModelSummary {
  model_id: string;
  filename: string;
  size_bytes: number;
  sha256: string;
  uploaded_at: string;
  verified_reference_match: boolean;
  schema: string;
  project_name: string;
  building_name: string;
  element_count: number;
  storey_count: number;
  material_count: number;
  warnings: string[];
  missing_data: string[];
  conversion_available?: boolean;
}

export interface StoreyRow {
  name: string;
  global_id: string;
  elevation_raw: number | null;
  elevation_m: number | null;
}

export interface MaterialRow {
  name: string;
  global_id: string;
  densities: { property_set: string; property: string; value: number }[];
}

export interface ElementRow {
  express_id: number;
  global_id: string;
  ifc_type: string;
  name: string;
  object_type: string;
  predefined_type: string;
  tag: string;
  storey: string;
  material: string;
}

export interface GlobalIdSample {
  global_id: string;
  ifc_type: string;
  name: string;
}

export interface ModelMetadata {
  schema: string;
  project_name: string;
  site_name: string;
  building_name: string;
  length_unit_scale_m: number | null;
  spatial_element_count: number;
  element_count: number;
  indexed_element_count: number;
  element_types: Record<string, number>;
  storeys: StoreyRow[];
  materials: MaterialRow[];
  global_id_sample: GlobalIdSample[];
  warnings: string[];
  missing_data: string[];
  extraction_note: string;
}

export interface ModelDetail {
  model: ModelSummary;
  metadata: ModelMetadata;
  conversion: ConversionStatus;
  message?: string;
}

export interface PropertyGroup {
  name: string;
  properties: { name: string; value: unknown }[];
}

export interface ElementDetail {
  express_id: number;
  global_id: string;
  ifc_type: string;
  name: string;
  description: string;
  object_type: string;
  tag: string;
  predefined_type: string;
  storey: string;
  material: string;
  type_name: string;
  property_groups: PropertyGroup[];
  quantity_groups: PropertyGroup[];
  note: string;
}

export interface JobError {
  type: string;
  message: string;
  hint?: string;
  log_tail?: string;
  details?: Record<string, unknown>;
}

export interface ResultSummary {
  status: string;
  max_displacement: {
    value: number | null;
    unit: string | null;
    node: string | null;
    time_s: number | null;
  };
  peak_storey_drift: {
    value: number | null;
    percent: number | null;
    storey: string | null;
    time_s: number | null;
  };
  peak_acceleration: {
    value: number | null;
    unit: string | null;
    node: string | null;
    time_s: number | null;
  };
  base_reactions: {
    available: boolean | null;
    value: number | null;
    unit: string | null;
    status: string | null;
    reason: string | null;
  };
  provenance: string;
}

export interface JobRecord {
  job_id: string;
  status: "queued" | "running" | "completed" | "failed" | string;
  phase: string;
  progress: number;
  message: string;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  duration_s: number | null;
  analysis_model_id: string;
  analysis_model_name: string;
  analysis_model_kind: string;
  analysis_model_status: string;
  ground_motion_id: string;
  ground_motion_name: string;
  ifc_model_id: string | null;
  ifc_model_filename: string | null;
  ifc_model_sha256: string | null;
  error: JobError | null;
  result_status: string | null;
  result_summary: ResultSummary | null;
  artifacts_dir: string | null;
  can_download_results: boolean;
}

export interface Metric {
  available: boolean;
  value: number | null;
  unit?: string | null;
  percent?: number | null;
  node?: string | null;
  level?: string | null;
  storey?: string | null;
  time_s?: number | null;
  source?: string;
  reason?: string;
  status?: string;
  by_storey?: { storey: string; peak_ratio: number; peak_percent: number; time_s: number }[];
}

export interface Artifact {
  name: string;
  size_bytes: number;
  kind: string;
}

export interface ResultsPayload {
  status: string;
  finished_at: string;
  analysis: string;
  provenance: string;
  inputs: Record<string, any>;
  metrics: {
    max_displacement: Metric;
    peak_storey_drift: Metric;
    peak_acceleration: Metric;
    base_reactions: Metric;
  };
  convergence?: Record<string, any>;
  time_histories: Record<string, any>;
  assumptions: string[];
  missing_data: string[];
  limitations: string[];
  artifacts: Artifact[];
  artifact_files?: Record<string, string>;
  benchmark?: Record<string, any>;
  solver_process?: {
    returncode: number;
    duration_s: number;
    timed_out: boolean;
    log: string;
  };
  mapping?: Record<string, any>;
  output_row_count?: number;
  non_finite_values?: string[];
}
