"""Central configuration for the NDMA earthquake simulation web app.

All paths are derived from this file so the service can be started from any
working directory.  Nothing here is user controlled: the API only accepts
identifiers that resolve through the registries below.
"""

from __future__ import annotations

import hashlib
import os
from pathlib import Path

APP_DIR = Path(__file__).resolve().parent
BACKEND_DIR = APP_DIR.parent
WEB_APP_DIR = BACKEND_DIR.parent
WORKSPACE_DIR = WEB_APP_DIR.parent

RUNS_DIR = WEB_APP_DIR / "runs"
UPLOADS_DIR = RUNS_DIR / "uploads"
JOBS_DIR = RUNS_DIR / "jobs"
FRONTEND_DIST = WEB_APP_DIR / "frontend" / "dist"

# ---------------------------------------------------------------------------
# Verified sources (never modified by the web app; read-only inputs)
# ---------------------------------------------------------------------------
BENCHMARK_DIR = WORKSPACE_DIR / "01_RESULTS" / "Example4"
BENCHMARK_TCL = BENCHMARK_DIR / "Example4_Frame3D_DDM.tcl"
BENCHMARK_GROUND_MOTIONS = {
    "FN": BENCHMARK_DIR / "tabasfn.txt",
    "FP": BENCHMARK_DIR / "tabasfp.txt",
}
# The validated Tcl sources this auxiliary section file.
BENCHMARK_AUX_FILES = [BENCHMARK_DIR / "rcsection.tcl"]

VERIFIED_IFC = WORKSPACE_DIR / "02_RESULTS" / "OpenBIMtoFEM" / "StructuralModel.ifc"
VERIFIED_STEP = WORKSPACE_DIR / "02_RESULTS" / "OpenBIMtoFEM" / "Facade.step"

IFC_WORKFLOW_DIR = WORKSPACE_DIR / "03_RESULTS" / "IFC_to_Earthquake"
IFC_WORKFLOW_SCRIPT = IFC_WORKFLOW_DIR / "ifc_to_earthquake.py"
IFC_DIAGNOSTIC_GM = IFC_WORKFLOW_DIR / "test_acceleration_mm_s2.txt"

OPENSEES_EXE = (
    WORKSPACE_DIR
    / "_tools"
    / "OpenSees3.8.0"
    / "OpenSees3.8.0"
    / "bin"
    / "OpenSees.exe"
)

# The exact IFC that the verified conversion assets belong to.
VERIFIED_IFC_SHA256 = "4f36b0b28dbada681567eb7107616c2e259236028fc746a5ce6c851031d63fb7"

# ---------------------------------------------------------------------------
# Limits and timeouts
# ---------------------------------------------------------------------------
MAX_UPLOAD_BYTES = 250 * 1024 * 1024  # 250 MB
MIN_UPLOAD_BYTES = 64
MAX_IFC_ELEMENTS_INDEXED = 20000

BENCHMARK_TIMEOUT_S = 600
IFC_TIMEOUT_S = 3600
JOB_HISTORY_LIMIT = 50

# The IFC diagnostic is deliberately short.  It is a numerical procedure test,
# not an engineering demand analysis.
IFC_DIAGNOSTIC_STEPS = 5

ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
    "http://localhost:8000",
    "http://127.0.0.1:8000",
]

# ---------------------------------------------------------------------------
# Verified IFC hash (computed once, lazily)
# ---------------------------------------------------------------------------
_verified_hash_cache = None


def verified_ifc_sha256() -> str:
    """Return the SHA-256 of the verified reference IFC.

    Falls back to the recorded constant when the file is not present so the
    API can still describe the model.
    """

    global _verified_hash_cache
    if _verified_hash_cache:
        return _verified_hash_cache
    try:
        digest = hashlib.sha256(VERIFIED_IFC.read_bytes()).hexdigest()
    except OSError:
        digest = VERIFIED_IFC_SHA256
    _verified_hash_cache = digest
    return digest


# ---------------------------------------------------------------------------
# Analysis model registry
# ---------------------------------------------------------------------------
ANALYSIS_MODELS = {
    "example4_frame3d_ddm": {
        "id": "example4_frame3d_ddm",
        "name": "Example 4 — 3D RC Frame (DDM benchmark)",
        "kind": "benchmark",
        "status": "validated",
        "description": (
            "The validated OpenSees Example 4 three-storey, one-bay-per-direction "
            "reinforced-concrete frame with direct differentiation sensitivity "
            "recorders. Executed unchanged with the bundled Tabas FN+FP records."
        ),
        "provenance": (
            "Independent benchmark from 01_RESULTS/Example4. It is NOT generated "
            "from, and is not comparable with, any uploaded IFC model."
        ),
        "ground_motion_ids": ["tabas_fn_fp"],
        "disabled_ground_motions": {
            "tabas_fn_only": "Not validated. The benchmark applies both horizontal components simultaneously; splitting the pair requires a new validation run.",
            "tabas_fp_only": "Not validated. The benchmark applies both horizontal components simultaneously; splitting the pair requires a new validation run.",
        },
        "solver": "OpenSees 3.8.0 (validated Tcl engine, controlled subprocess)",
        "units": {
            "native": "kN, kPa, t, m, s (metric; the Tcl header comment 'kips, in, sec' is stale)",
            "display_displacement": "mm",
            "display_acceleration": "mm/s²",
            "display_drift": "ratio / %",
        },
        "time_step_s": 0.01,
        "nsteps": 2500,
        "duration_s": 25.0,
        "ground_motion_dt_s": 0.02,
        "static_steps": 3,
        "expected_output_rows": 2503,
        "element_level_mapping": False,
        "element_level_mapping_note": (
            "The benchmark has no IFC element mapping. IFC element result "
            "colouring is disabled; only selection highlighting is enabled."
        ),
        "analytical_geometry": {
            "kind": "frame3d",
            "unit": "m",
            "storey_height_m": 3.6576,
            "bay_x_m": 6.096,
            "bay_y_m": 6.096,
            "nodes": {
                "1": [-3.048, 3.048, 0.0],
                "2": [3.048, 3.048, 0.0],
                "3": [3.048, -3.048, 0.0],
                "4": [-3.048, -3.048, 0.0],
                "5": [-3.048, 3.048, 3.6576],
                "6": [3.048, 3.048, 3.6576],
                "7": [3.048, -3.048, 3.6576],
                "8": [-3.048, -3.048, 3.6576],
                "9": [0.0, 0.0, 3.6576],
                "10": [-3.048, 3.048, 7.3152],
                "11": [3.048, 3.048, 7.3152],
                "12": [3.048, -3.048, 7.3152],
                "13": [-3.048, -3.048, 7.3152],
                "14": [0.0, 0.0, 7.3152],
                "15": [-3.048, 3.048, 10.9728],
                "16": [3.048, 3.048, 10.9728],
                "17": [3.048, -3.048, 10.9728],
                "18": [-3.048, -3.048, 10.9728],
                "19": [0.0, 0.0, 10.9728],
            },
            "columns": [
                [1, 5], [2, 6], [3, 7], [4, 8],
                [5, 10], [6, 11], [7, 12], [8, 13],
                [10, 15], [11, 16], [12, 17], [13, 18],
            ],
            "beams": [
                [5, 6], [6, 7], [7, 8], [8, 5],
                [10, 11], [11, 12], [12, 13], [13, 10],
                [15, 16], [16, 17], [17, 18], [18, 15],
            ],
            "diaphragm_nodes": [9, 14, 19],
            "note": "Schematic node/member layout transcribed from the validated Tcl. The analytical model is not the uploaded IFC.",
        },
    },
    "ifc_verified_reference": {
        "id": "ifc_verified_reference",
        "name": "IFC-derived reference — masonry/timber façade",
        "kind": "ifc_derived",
        "status": "experimental",
        "description": (
            "Linear-elastic tetrahedral model converted from the verified "
            "StructuralModel.ifc/STEP workflow. Five-step diagnostic run with a "
            "synthetic acceleration pulse and no damping."
        ),
        "provenance": (
            "Experimental IFC-derived workflow from 03_RESULTS/IFC_to_Earthquake. "
            "Requires the uploaded IFC to match the verified reference byte-for-byte. "
            "Results are not engineering demand estimates."
        ),
        "ground_motion_ids": ["ifc_diagnostic_pulse"],
        "disabled_ground_motions": {
            "tabas_fn_fp": "Not enabled for the IFC diagnostic. Tabas is validated only against Example 4; the IFC model has no documented damping or unit consistency for that record.",
        },
        "solver": "OpenSeesPy (verified IFC-to-earthquake module, controlled subprocess)",
        "units": {
            "native": "mm, s, model force units (see workflow config)",
            "display_displacement": "mm",
            "display_acceleration": "mm/s²",
            "display_drift": "ratio / %",
            "display_base_shear": "model force units",
        },
        "time_step_s": 0.02,
        "nsteps": IFC_DIAGNOSTIC_STEPS,
        "duration_s": 0.1,
        "ground_motion_dt_s": 0.02,
        "expected_output_rows": IFC_DIAGNOSTIC_STEPS,
        "element_level_mapping": False,
        "element_level_mapping_note": (
            "Mapping is material-group-level only; the supplied STEP labels use "
            "material names rather than GlobalIds. Element-level result colouring "
            "is disabled."
        ),
        "analytical_geometry": {
            "kind": "mesh_extent",
            "unit": "mm",
            "note": (
                "The 22,079-node tetrahedral mesh is not rendered in the browser. "
                "The analytical view shows the mesh extent and IFC storey levels "
                "only, as a schematic."
            ),
        },
        "requires_verified_ifc": True,
    },
}

# ---------------------------------------------------------------------------
# Ground-motion registry
# ---------------------------------------------------------------------------
GROUND_MOTIONS = {
    "tabas_fn_fp": {
        "id": "tabas_fn_fp",
        "name": "Tabas 1978 — fault normal + fault parallel (validated pair)",
        "kind": "recorded_pair",
        "files": {"FN": BENCHMARK_GROUND_MOTIONS["FN"].name, "FP": BENCHMARK_GROUND_MOTIONS["FP"].name},
        "dt_s": 0.02,
        "scale_factor": 9.8,
        "scale_factor_note": "g = 9.8 exactly as defined in the validated Tcl and applied by timeSeries Path -factor.",
        "amplitude_units": "Record amplitudes are in g; the validated Tcl scales them by 9.8 (timeSeries Path -factor) to m/s².",
        "nrows": 2650,
        "enabled": True,
        "validated_with": ["example4_frame3d_ddm"],
        "notes": [
            "Both horizontal components are applied simultaneously by the validated model.",
            "The ground-motion time step is 0.02 s; the analysis time step is 0.01 s.",
        ],
    },
    "tabas_fn_only": {
        "id": "tabas_fn_only",
        "name": "Tabas 1978 — fault normal only",
        "kind": "recorded_single",
        "enabled": False,
        "dt_s": 0.02,
        "scale_factor": 9.8,
        "reason": "Not validated as a standalone benchmark case. Requires a new validation run.",
    },
    "tabas_fp_only": {
        "id": "tabas_fp_only",
        "name": "Tabas 1978 — fault parallel only",
        "kind": "recorded_single",
        "enabled": False,
        "dt_s": 0.02,
        "scale_factor": 9.8,
        "reason": "Not validated as a standalone benchmark case. Requires a new validation run.",
    },
    "ifc_diagnostic_pulse": {
        "id": "ifc_diagnostic_pulse",
        "name": "Diagnostic verification pulse (synthetic, not an earthquake)",
        "kind": "synthetic_diagnostic",
        "file": IFC_DIAGNOSTIC_GM.name,
        "dt_s": 0.02,
        "scale_factor": 1.0,
        "amplitude_units": "mm/s²",
        "nrows": 6,
        "enabled": True,
        "validated_with": ["ifc_verified_reference"],
        "notes": [
            "Six-sample pulse: 0, +1, 0, -1, 0, 0 mm/s².",
            "This checks the numerical procedure only; it is not engineering demand data.",
        ],
    },
}


def ensure_directories() -> None:
    for path in (RUNS_DIR, UPLOADS_DIR, JOBS_DIR):
        path.mkdir(parents=True, exist_ok=True)


def environment_snapshot() -> dict:
    """Return capability information for /api/health."""

    return {
        "python": os.sys.version.split()[0],
        "opensees_exe": {
            "path": str(OPENSEES_EXE),
            "exists": OPENSEES_EXE.is_file(),
        },
        "verified_ifc": {
            "path": str(VERIFIED_IFC),
            "exists": VERIFIED_IFC.is_file(),
            "sha256": verified_ifc_sha256(),
        },
        "verified_step": {
            "path": str(VERIFIED_STEP),
            "exists": VERIFIED_STEP.is_file(),
        },
        "ifc_workflow": {
            "path": str(IFC_WORKFLOW_SCRIPT),
            "exists": IFC_WORKFLOW_SCRIPT.is_file(),
        },
        "benchmark": {
            "tcl": str(BENCHMARK_TCL),
            "exists": BENCHMARK_TCL.is_file(),
            "ground_motions_exist": all(p.is_file() for p in BENCHMARK_GROUND_MOTIONS.values()),
        },
        "frontend_build": {
            "path": str(FRONTEND_DIST),
            "exists": (FRONTEND_DIST / "index.html").is_file(),
        },
    }
