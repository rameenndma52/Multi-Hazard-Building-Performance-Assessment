"""Verify outputs from the experimental IFC-to-OpenSees diagnostic run."""

import csv
import json
import math
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE / "outputs"


def read_text(path):
    return Path(path).read_text(encoding="utf-8-sig", errors="replace")


def count_rows(path):
    with Path(path).open("r", encoding="utf-8-sig", errors="replace") as handle:
        return sum(1 for _ in handle)


def has_nonfinite(path):
    with Path(path).open("r", encoding="utf-8-sig", errors="replace") as handle:
        for line in handle:
            if re.search(r"(?i)(nan|inf|infinity)", line):
                return True
            for token in line.split():
                try:
                    value = float(token)
                except ValueError:
                    continue
                if not math.isfinite(value):
                    return True
    return False


def has_value_columns(path):
    with Path(path).open("r", encoding="utf-8-sig", errors="replace") as handle:
        for line in handle:
            if len(line.split()) < 2:
                return False
    return True


def main():
    checks = {}

    log_path = OUT / "ifc_earthquake_run.log"
    log = read_text(log_path) if log_path.is_file() else ""
    checks["run_log_exists"] = log_path.is_file()
    checks["run_exit_code_zero"] = "EXIT_CODE=0" in log
    checks["no_python_traceback"] = "Traceback (most recent call last)" not in log
    checks["no_pathseries_warning"] = "PathSeries::PathSeries() - could not open file" not in log

    summary_path = OUT / "dynamic_summary.json"
    summary = {}
    if summary_path.is_file():
        summary = json.loads(read_text(summary_path))
    checks["summary_exists"] = summary_path.is_file()
    checks["summary_status_completed"] = summary.get("status") == "completed"
    convergence = summary.get("convergence", {})
    checks["all_steps_completed"] = (
        convergence.get("completed_steps") == convergence.get("requested_steps")
        and convergence.get("requested_steps") == 5
    )
    checks["no_convergence_failures"] = not convergence.get("failures")

    gm = summary.get("ground_motion", {})
    checks["ground_motion_original_path_recorded"] = bool(gm.get("path"))
    checks["ground_motion_runtime_path_recorded"] = bool(gm.get("runtime_path"))
    checks["runtime_path_exists"] = Path(gm["runtime_path"]).is_file() if gm.get("runtime_path") else False
    checks["runtime_path_is_space_free"] = (
        " " not in gm["runtime_path"] if gm.get("runtime_path") else False
    )

    setup = summary.get("dynamic_setup", {})
    checks["setup_records_both_paths"] = (
        bool(setup.get("ground_motion_path_original"))
        and bool(setup.get("ground_motion_path_runtime"))
    )

    copied_files = summary.get("recorders", {}).get("copied_files", {})
    checks["recorder_copy_all_nonempty"] = (
        len(copied_files) == 5
        and all(item.get("bytes", 0) > 0 for item in copied_files.values())
    )

    recorder_files = [
        "node_displacement.out",
        "node_acceleration.out",
        "element_stress.out",
        "element_strain.out",
        "base_reaction.out",
    ]
    for name in recorder_files:
        path = OUT / name
        checks["exists_" + name] = path.is_file()
        checks["nonempty_" + name] = path.is_file() and count_rows(path) > 1
        checks["finite_" + name] = path.is_file() and not has_nonfinite(path)

    for name in ("element_stress.out", "element_strain.out"):
        path = OUT / name
        checks["value_columns_" + name] = path.is_file() and has_value_columns(path)

    scalar_files = [
        "max_displacement_time_history.csv",
        "max_acceleration_time_history.csv",
        "base_shear_time_history.csv",
        "storey_drift_estimate.csv",
    ]
    for name in scalar_files:
        path = OUT / name
        checks["exists_" + name] = path.is_file()
        checks["has_data_" + name] = path.is_file() and count_rows(path) > 1
        checks["finite_" + name] = path.is_file() and not has_nonfinite(path)

    mapping_files = [
        "ifc_global_id_candidates.csv",
        "element_to_ifc_map.csv",
        "node_to_ifc_material_map.csv",
    ]
    for name in mapping_files:
        path = OUT / name
        checks["exists_" + name] = path.is_file()
        checks["nonempty_" + name] = path.is_file() and count_rows(path) > 1

    audit_path = OUT / "ifc_audit.json"
    audit = {}
    if audit_path.is_file():
        audit = json.loads(read_text(audit_path))
    checks["ifc_audit_exists"] = audit_path.is_file()
    checks["ifc_structured_elements_651"] = audit.get("structured_element_count") == 651
    checks["ifc_materials_8"] = len(audit.get("materials", [])) == 8
    checks["unusual_densities_flagged"] = len(audit.get("unusual_density_flags", [])) >= 2
    checks["mapping_level_is_group"] = (
        summary.get("mapping", {}).get("mapping_level") == "material-group-level"
    )

    results = summary.get("results", {})
    checks["results_max_displacement_finite"] = math.isfinite(
        float(results.get("max_displacement_sample_mm", 0.0))
    )
    checks["results_max_acceleration_finite"] = math.isfinite(
        float(results.get("max_acceleration_sample_mm_s2", 0.0))
    )
    checks["results_base_shear_finite"] = math.isfinite(
        float(results.get("max_base_shear", 0.0))
    )

    passed = all(checks.values())
    report = {"passed": passed, "checks": checks}
    print(json.dumps(report, indent=2))
    return 0 if passed else 1


if __name__ == "__main__":
    sys.exit(main())
