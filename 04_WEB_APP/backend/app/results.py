"""Results processing for the two real solver workflows.

All values are read from actual solver output files.  Nothing is synthesised.
If a quantity was not recorded by the validated model it is reported as
unavailable, with the reason.
"""

from __future__ import annotations

import csv
import json
import math
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional

import numpy as np

# The validated Tcl header still says "kips, in, sec", but every numeric value
# in it is metric: fc = 27579.04 kPa (27.58 MPa), fy = 248200 kPa (248 MPa),
# E = 2.1e8 kPa (210 GPa), bar area 0.00051 m2, bay 6.096 m, and the lumped
# mass (30 t/floor) balances the applied gravity load (12 x 74 kN) at g = 9.8.
# OpenSees is unit-agnostic, so node.out displacements are in METRES.
M_TO_MM = 1000.0
STOREY_HEIGHT_M = 3.6576  # from the validated Tcl
BENCHMARK_NODES = {
    "9": {"columns": (1, 2, 3), "level": "Level 1", "elevation_m": 3.6576},
    "14": {"columns": (7, 8, 9), "level": "Level 2", "elevation_m": 7.3152},
    "19": {"columns": (13, 14, 15), "level": "Level 3", "elevation_m": 10.9728},
}


class ResultsError(RuntimeError):
    pass


def utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _round(value, digits=6):
    if value is None:
        return None
    if isinstance(value, (int, np.integer)):
        return int(value)
    if isinstance(value, (float, np.floating)):
        if not math.isfinite(float(value)):
            return None
        return round(float(value), digits)
    return value


def _series(values, digits=6):
    return [_round(float(value), digits) for value in np.asarray(values).tolist()]


def _downsample(*arrays, max_points: int = 1200):
    length = len(arrays[0]) if arrays else 0
    if length == 0:
        return [np.array([]) for _ in arrays]
    stride = max(1, int(math.ceil(length / float(max_points))))
    indices = list(range(0, length, stride))
    if indices[-1] != length - 1:
        indices.append(length - 1)
    return [np.asarray(array)[indices] for array in arrays]


def _read_xy_csv(path: Path) -> List[dict]:
    rows = []
    if not path.is_file():
        return rows
    with path.open("r", encoding="utf-8", newline="") as handle:
        for row in csv.DictReader(handle):
            rows.append(row)
    return rows


def parse_benchmark_node_out(path: Path) -> dict:
    """Parse the validated ``node.out`` recorder file.

    Columns: pseudo-time, then six DOFs for node 9, node 14 and node 19.
    The first three rows are the static gravity steps (pseudo-time 1, 2, 3).
    """

    if not path.is_file():
        raise ResultsError("The benchmark did not produce node.out at %s." % path)
    try:
        raw = np.loadtxt(str(path), dtype=float)
    except Exception as exc:
        raise ResultsError("Could not parse node.out: %s" % exc)
    if raw.ndim == 1:
        raw = raw.reshape(1, -1)
    if raw.shape[1] != 19:
        raise ResultsError(
            "node.out has %d columns; the validated recorder writes 19 "
            "(time + 3 nodes x 6 DOF)." % raw.shape[1]
        )
    if raw.shape[0] < 10:
        raise ResultsError("node.out has only %d rows; the benchmark should write 2503." % raw.shape[0])

    times = raw[:, 0]
    diffs = np.diff(times)
    dynamic_candidates = np.where(diffs < 0.5)[0]
    if len(dynamic_candidates) == 0:
        raise ResultsError("Could not locate the transient portion of node.out.")
    dynamic_start = int(dynamic_candidates[0]) + 1
    static_time = float(times[dynamic_start - 1]) if dynamic_start > 0 else 0.0
    dynamic_times = times[dynamic_start:] - static_time
    dt = float(np.median(np.diff(dynamic_times)))

    return {
        "raw": raw,
        "dynamic_start": dynamic_start,
        "static_steps": dynamic_start,
        "static_end_time_s": static_time,
        "time_s": dynamic_times,
        "dt_s": dt,
        "dynamic_rows": int(raw.shape[0] - dynamic_start),
        "total_rows": int(raw.shape[0]),
    }


def process_benchmark(run_dir: Path, run_meta: dict) -> dict:
    run_dir = Path(run_dir)
    parsed = parse_benchmark_node_out(run_dir / "node.out")
    time_s = parsed["time_s"]
    dt = parsed["dt_s"]
    raw = parsed["raw"]
    start = parsed["dynamic_start"]

    node_series = {}
    for node, info in BENCHMARK_NODES.items():
        cols = info["columns"]
        u_m = raw[start:, list(cols)]
        u_mm = u_m * M_TO_MM
        u_mag = np.linalg.norm(u_mm, axis=1)
        node_series[node] = {
            "displacement_components_mm": u_mm,
            "displacement_magnitude_mm": u_mag,
        }

    # Acceleration derived from recorded displacement (central second difference).
    for node, series in node_series.items():
        u = series["displacement_components_mm"]
        acc = np.zeros_like(u)
        if len(time_s) >= 3:
            acc[1:-1] = (u[2:] - 2.0 * u[1:-1] + u[:-2]) / (dt * dt)
            acc[0] = acc[1]
            acc[-1] = acc[-2]
        series["acceleration_components_mm_s2"] = acc
        series["acceleration_magnitude_mm_s2"] = np.linalg.norm(acc, axis=1)

    # Peak displacement / acceleration.
    peak_disp = {"value": -1.0, "node": None, "time_s": None}
    peak_acc = {"value": -1.0, "node": None, "time_s": None}
    for node, series in node_series.items():
        idx = int(np.argmax(series["displacement_magnitude_mm"]))
        value = float(series["displacement_magnitude_mm"][idx])
        if value > peak_disp["value"]:
            peak_disp = {"value": value, "node": node, "time_s": float(time_s[idx]), "level": BENCHMARK_NODES[node]["level"]}
        idx = int(np.argmax(series["acceleration_magnitude_mm_s2"]))
        value = float(series["acceleration_magnitude_mm_s2"][idx])
        if value > peak_acc["value"]:
            peak_acc = {"value": value, "node": node, "time_s": float(time_s[idx]), "level": BENCHMARK_NODES[node]["level"]}

    # Storey drift along excitation direction 1 (x), centre-column nodes.
    ux9 = node_series["9"]["displacement_components_mm"][:, 0]
    ux14 = node_series["14"]["displacement_components_mm"][:, 0]
    ux19 = node_series["19"]["displacement_components_mm"][:, 0]
    height_mm = STOREY_HEIGHT_M * M_TO_MM
    drift = {
        "1": ux9 / height_mm,
        "2": (ux14 - ux9) / height_mm,
        "3": (ux19 - ux14) / height_mm,
    }
    peak_drift = {"value": -1.0, "storey": None, "time_s": None}
    peak_drift_by_storey = []
    for storey, values in drift.items():
        idx = int(np.argmax(np.abs(values)))
        value = float(abs(values[idx]))
        peak_drift_by_storey.append(
            {
                "storey": storey,
                "peak_ratio": _round(value, 9),
                "peak_percent": _round(value * 100.0, 6),
                "time_s": _round(float(time_s[idx]), 4),
            }
        )
        if value > peak_drift["value"]:
            peak_drift = {
                "value": value,
                "storey": storey,
                "time_s": float(time_s[idx]),
                "percent": value * 100.0,
            }

    # CSV with the full dynamic response.
    csv_path = run_dir / "results.csv"
    with csv_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        header = ["time_s"]
        for node in ("9", "14", "19"):
            header += [
                "node%s_ux_mm" % node,
                "node%s_uy_mm" % node,
                "node%s_uz_mm" % node,
                "node%s_disp_mag_mm" % node,
                "node%s_accel_mag_mm_s2" % node,
            ]
        header += ["drift_storey1", "drift_storey2", "drift_storey3"]
        writer.writerow(header)
        for i in range(len(time_s)):
            row = [_round(float(time_s[i]), 6)]
            for node in ("9", "14", "19"):
                series = node_series[node]
                row += [
                    _round(float(series["displacement_components_mm"][i, 0]), 9),
                    _round(float(series["displacement_components_mm"][i, 1]), 9),
                    _round(float(series["displacement_components_mm"][i, 2]), 9),
                    _round(float(series["displacement_magnitude_mm"][i]), 9),
                    _round(float(series["acceleration_magnitude_mm_s2"][i]), 9),
                ]
            row += [
                _round(float(drift["1"][i]), 12),
                _round(float(drift["2"][i]), 12),
                _round(float(drift["3"][i]), 12),
            ]
            writer.writerow(row)

    # Compact time histories for the browser charts.
    t_ds, = _downsample(time_s)
    node_histories = {}
    for node, series in node_series.items():
        _, disp_ds, acc_ds, ux_ds = _downsample(
            time_s,
            series["displacement_magnitude_mm"],
            series["acceleration_magnitude_mm_s2"],
            series["displacement_components_mm"][:, 0],
        )
        node_histories[node] = {
            "level": BENCHMARK_NODES[node]["level"],
            "displacement_mm": _series(disp_ds),
            "acceleration_mm_s2": _series(acc_ds),
            # Signed lateral displacement along the excitation direction (x),
            # used by the viewer to animate the sway.
            "ux_mm": _series(ux_ds),
        }
    _, d1, d2, d3 = _downsample(time_s, drift["1"], drift["2"], drift["3"])

    payload = {
        "status": "completed",
        "finished_at": utc_now(),
        "analysis": "nonlinear_dynamic_time_history",
        "provenance": (
            "Independent validated Example 4 benchmark (OpenSees 3.8.0). "
            "This result is NOT generated from the uploaded IFC and is not "
            "comparable with the IFC-derived reference model."
        ),
        "inputs": {
            "analysis_model_id": "example4_frame3d_ddm",
            "ground_motion_id": run_meta.get("ground_motion_id"),
            "time_step_s": _round(dt, 9),
            "nsteps": parsed["dynamic_rows"],
            "duration_s": _round(float(time_s[-1]), 6),
            "static_steps_excluded": parsed["static_steps"],
            "native_units": "kN, kPa, m, s (metric; the Tcl header comment is stale)",
            "units_schema": "si-v2",
            "display_units": {
                "displacement": "mm",
                "acceleration": "mm/s²",
                "storey_drift": "ratio and %",
            },
            "ground_motion": run_meta.get("ground_motion"),
            "recorded_nodes": {
                node: {
                    "level": info["level"],
                    "elevation_m": info["elevation_m"],
                }
                for node, info in BENCHMARK_NODES.items()
            },
        },
        "metrics": {
            "max_displacement": {
                "available": True,
                "value": _round(peak_disp["value"], 6),
                "unit": "mm",
                "node": peak_disp["node"],
                "level": peak_disp.get("level"),
                "time_s": _round(peak_disp["time_s"], 4),
                "source": "direct node displacement recorder (recorded in metres, shown in mm)",
            },
            "peak_storey_drift": {
                "available": True,
                "value": _round(peak_drift["value"], 9),
                "unit": "ratio",
                "percent": _round(peak_drift["percent"], 6),
                "storey": peak_drift["storey"],
                "time_s": _round(peak_drift["time_s"], 4),
                "source": (
                    "centre-column relative displacement / 3.6576 m storey height, "
                    "excitation direction 1"
                ),
                "by_storey": peak_drift_by_storey,
            },
            "peak_acceleration": {
                "available": True,
                "value": _round(peak_acc["value"], 6),
                "unit": "mm/s²",
                "node": peak_acc["node"],
                "level": peak_acc.get("level"),
                "time_s": _round(peak_acc["time_s"], 4),
                "source": (
                    "derived from the recorded displacement by central second "
                    "difference; not a direct acceleration recorder"
                ),
            },
            "base_reactions": {
                "available": False,
                "status": "not_recorded",
                "reason": (
                    "The validated Example 4 Tcl records nodal displacement and DDM "
                    "sensitivities only. No reaction recorder is defined, so base "
                    "shear and base reactions are not reported."
                ),
            },
        },
        "time_histories": {
            "time_s": _series(t_ds),
            "nodes": node_histories,
            "storey_drift": {
                "time_s": _series(_downsample(time_s)[0]),
                "storey_1": _series(d1),
                "storey_2": _series(d2),
                "storey_3": _series(d3),
            },
            "downsampled_to_max_points": 1200,
        },
        "assumptions": [
            "The validated Tcl is executed unchanged inside an isolated run directory.",
            "The static gravity steps (pseudo-time 1-3) are excluded from demand metrics.",
            "Nodal displacement is recorded in metres at nodes 9, 14 and 19 (centre column, floors 1-3) and converted to mm with 1 m = 1000 mm. The Tcl header comment 'kips, in, sec' is stale; the input values are metric (kN, kPa, m).",
            "Acceleration is derived from the recorded displacement by central second difference, not recorded directly.",
            "Storey drift is computed along excitation direction 1 using a 3.6576 m storey height from the validated Tcl.",
            "The web application does not add or change damping, mass, sections, or ground-motion scaling.",
        ],
        "missing_data": [
            "Base reactions and base shear: not recorded by the validated Tcl.",
            "Element-level stress, strain and damage: not computed by this benchmark.",
            "IFC element mapping: not available for the benchmark; element result colouring is disabled.",
            "Roof/floor absolute acceleration: not directly recorded; values shown are derived.",
        ],
        "limitations": [
            "Example 4 validates the dynamic solution procedure only. Its RC-frame response is not a demand estimate for the uploaded IFC building.",
            "The Tcl header comment states kip, in, s, but the numeric input is metric (fc = 27.58 MPa, E = 210 GPa, bay 6.096 m, mass 30 t balancing 12 x 74 kN of gravity load). The validated input is retained unchanged; only output unit conversion follows the metric reading.",
            "Ground-motion scale factor g = 9.8 is retained exactly as defined in the validated Tcl.",
        ],
        "artifacts": [],
    }

    # Round the time axis for the drift chart (shared axis).
    payload["time_histories"]["storey_drift"]["time_s"] = _series(t_ds)

    json_path = run_dir / "results.json"
    json_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    payload["artifacts"] = list_artifacts(run_dir)
    payload["artifact_files"] = {
        "results_json": "results.json",
        "results_csv": "results.csv",
        "node_out": "node.out",
    }
    return payload


def process_ifc(run_dir: Path, run_meta: dict) -> dict:
    """Process the verified IFC-derived workflow outputs."""

    run_dir = Path(run_dir)
    out_dir = run_dir / "outputs"
    summary_path = out_dir / "dynamic_summary.json"
    if not summary_path.is_file():
        raise ResultsError("The IFC workflow did not produce dynamic_summary.json.")
    try:
        summary = json.loads(summary_path.read_text(encoding="utf-8"))
    except Exception as exc:
        raise ResultsError("Could not parse dynamic_summary.json: %s" % exc)

    base_shear_rows = _read_xy_csv(out_dir / "base_shear_time_history.csv")
    disp_rows = _read_xy_csv(out_dir / "max_displacement_time_history.csv")
    acc_rows = _read_xy_csv(out_dir / "max_acceleration_time_history.csv")
    drift_rows = _read_xy_csv(out_dir / "storey_drift_estimate.csv")

    def values(rows, key):
        result = []
        for row in rows:
            try:
                result.append(float(row.get(key, "nan")))
            except (TypeError, ValueError):
                result.append(float("nan"))
        return result

    def times(rows):
        result = []
        for row in rows:
            try:
                result.append(float(row.get("time_s", "nan")))
            except (TypeError, ValueError):
                result.append(float("nan"))
        return result

    base_shear_values = values(base_shear_rows, "value")
    disp_values = values(disp_rows, "value")
    acc_values = values(acc_rows, "value")

    # Peak storey drift from the per-step estimate.
    drift_pairs: Dict[str, List[dict]] = {}
    for row in drift_rows:
        key = "%s → %s" % (row.get("lower_storey", "?"), row.get("upper_storey", "?"))
        drift_pairs.setdefault(key, []).append(row)
    peak_drift = {"value": 0.0, "pair": None, "time_s": None}
    drift_series: Dict[str, List[float]] = {}
    drift_time: List[float] = []
    for pair, rows in drift_pairs.items():
        series = []
        for row in rows:
            try:
                ratio = float(row.get("drift_ratio_selected_direction", "nan"))
                t = float(row.get("time_s", "nan"))
            except (TypeError, ValueError):
                continue
            if math.isfinite(ratio):
                series.append(ratio)
                drift_time.append(t)
                if abs(ratio) > abs(peak_drift["value"]):
                    peak_drift = {"value": abs(ratio), "pair": pair, "time_s": t}
        drift_series[pair] = series

    results = summary.get("results") or {}
    convergence = summary.get("convergence") or {}
    requested = convergence.get("requested_steps")
    completed = convergence.get("completed_steps")
    status = "completed" if summary.get("status") == "completed" and requested == completed else "partial_or_failed"

    # Combined CSV for convenience.
    csv_path = out_dir / "web_results.csv"
    length = max(len(disp_values), len(acc_values), len(base_shear_values))
    with csv_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["step", "time_s", "max_displacement_mm", "max_acceleration_mm_s2", "base_shear"])
        for i in range(length):
            writer.writerow(
                [
                    i + 1,
                    _round(times(disp_rows)[i], 6) if i < len(disp_rows) else "",
                    _round(disp_values[i], 9) if i < len(disp_values) else "",
                    _round(acc_values[i], 9) if i < len(acc_values) else "",
                    _round(base_shear_values[i], 9) if i < len(base_shear_values) else "",
                ]
            )

    t_disp = times(disp_rows)
    t_acc = times(acc_rows)
    t_shear = times(base_shear_rows)

    payload = {
        "status": status,
        "finished_at": utc_now(),
        "analysis": "linear_elastic_dynamic_time_history",
        "provenance": (
            "Experimental IFC-derived workflow from 03_RESULTS/IFC_to_Earthquake. "
            "Results are non-authoritative and are not comparable with Example 4."
        ),
        "inputs": {
            "analysis_model_id": "ifc_verified_reference",
            "ground_motion_id": run_meta.get("ground_motion_id"),
            "time_step_s": (summary.get("config") or {}).get("time_step_s"),
            "nsteps": requested,
            "duration_s": round(sum([float(v) for v in t_disp if math.isfinite(v)]), 6) if t_disp else None,
            "static_steps_excluded": 0,
            "native_units": "mm, s, model force units",
            "display_units": {
                "displacement": "mm",
                "acceleration": "mm/s²",
                "storey_drift": "ratio and %",
                "base_shear": "model force units",
            },
            "ground_motion": run_meta.get("ground_motion"),
            "mesh": summary.get("mesh"),
            "model": summary.get("model"),
        },
        "metrics": {
            "max_displacement": {
                "available": True,
                "value": _round(results.get("max_displacement_sample_mm"), 9),
                "unit": "mm",
                "source": (
                    "maximum among 20 recorded nodes; not a global model maximum"
                ),
            },
            "peak_storey_drift": {
                "available": bool(drift_series) and peak_drift["pair"] is not None,
                "value": _round(peak_drift["value"], 9),
                "unit": "ratio",
                "percent": _round(peak_drift["value"] * 100.0, 6),
                "storey": peak_drift["pair"],
                "time_s": _round(peak_drift["time_s"], 4),
                "source": "geometric z-binning estimate from the verified workflow",
            },
            "peak_acceleration": {
                "available": True,
                "value": _round(results.get("max_acceleration_sample_mm_s2"), 9),
                "unit": "mm/s²",
                "source": "maximum among 20 recorded nodes; not a global model maximum",
            },
            "base_reactions": {
                "available": bool(base_shear_values),
                "status": "calculated" if base_shear_values else "not_available",
                "value": _round(results.get("max_base_shear"), 9),
                "unit": "model force units",
                "source": "sum of recorded base reactions over 20 reaction nodes",
            },
        },
        "convergence": convergence,
        "time_histories": {
            "displacement": {
                "time_s": [_round(v, 6) for v in t_disp],
                "value": [_round(v, 9) for v in disp_values],
            },
            "acceleration": {
                "time_s": [_round(v, 6) for v in t_acc],
                "value": [_round(v, 9) for v in acc_values],
            },
            "base_shear": {
                "time_s": [_round(v, 6) for v in t_shear],
                "value": [_round(v, 9) for v in base_shear_values],
            },
            "storey_drift": [
                {
                    "pair": pair,
                    "value": [_round(v, 12) for v in series],
                }
                for pair, series in drift_series.items()
            ],
            "storey_drift_time_s": [_round(v, 6) for v in drift_time[: len(next(iter(drift_series.values()), []))]] if drift_series else [],
        },
        "assumptions": [
            "The verified IFC-to-earthquake module is executed unchanged in a controlled subprocess.",
            "Damping is taken from the verified configuration; it is 'none' because the IFC has no damping property.",
            "The ground motion is the synthetic diagnostic pulse, not an earthquake record.",
            "The mesh size (2500 mm) is a numerical setting, not an engineering property.",
            "Material properties come from the verified conversion of the reference IFC; no property is invented by the web app.",
        ],
        "missing_data": [
            "Damping ratio/model: not defined in the IFC.",
            "Ground motion: the IFC has none; the diagnostic pulse is supplied explicitly.",
            "Reinforcement, member sections, connections and diaphragm data: unavailable from the IFC.",
            "Element-level IFC-to-result mapping: unverified (material-group-level only).",
            "Design-code acceptance criteria: not defined.",
            "Soil-structure interaction and foundation flexibility: not defined.",
        ],
        "limitations": list(summary.get("limitations") or []) + [
            "Five steps and a synthetic pulse check the numerical procedure only.",
            "Displacement and acceleration are sampled at 20 nodes, not the full 22,079-node mesh.",
            "Base shear is in the model's force units; the unit system is not fully documented in the IFC.",
        ],
        "mapping": {
            "level": (summary.get("mapping") or {}).get("mapping_level", "material-group-level"),
            "element_level_verified": False,
            "note": "Element-level result colouring is disabled because mapping is material-group-level.",
        },
        "artifacts": [],
    }

    json_path = run_dir / "web_results.json"
    json_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    payload["artifacts"] = list_artifacts(out_dir)
    payload["artifact_files"] = {
        "results_json": "web_results.json",
        "results_csv": "web_results.csv",
        "summary_json": "dynamic_summary.json",
        "base_shear_csv": "base_shear_time_history.csv",
        "storey_drift_csv": "storey_drift_estimate.csv",
    }
    return payload


def list_artifacts(directory: Path) -> List[dict]:
    directory = Path(directory)
    if not directory.is_dir():
        return []
    items = []
    for entry in sorted(directory.iterdir()):
        if not entry.is_file():
            continue
        suffix = entry.suffix.lower().lstrip(".") or "file"
        items.append(
            {
                "name": entry.name,
                "size_bytes": entry.stat().st_size,
                "kind": suffix,
            }
        )
    return items


def inspect_for_bad_values(payload: dict) -> List[str]:
    """Return a list of non-finite numeric values found in a result payload."""

    problems = []

    def walk(node, path):
        if isinstance(node, dict):
            for key, value in node.items():
                walk(value, "%s.%s" % (path, key) if path else str(key))
        elif isinstance(node, list):
            for index, value in enumerate(node):
                walk(value, "%s[%d]" % (path, index))
        elif isinstance(node, float) and not math.isfinite(node):
            problems.append(path)

    walk(payload, "")
    return problems
