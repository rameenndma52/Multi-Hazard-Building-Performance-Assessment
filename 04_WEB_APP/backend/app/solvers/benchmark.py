"""Real Example 4 benchmark execution.

The validated Tcl file is copied unchanged into an isolated run directory and
executed by the bundled OpenSees 3.8.0 binary.  No user input reaches the
command line.  The run is rejected if the source benchmark files are missing.
"""

from __future__ import annotations

import hashlib
import json
import shutil
from pathlib import Path
from typing import Callable

import numpy as np

from .. import config
from ..results import inspect_for_bad_values, process_benchmark
from .runner import SolverError, read_tail, run_process


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with Path(path).open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def run_benchmark(
    run_dir: Path,
    ground_motion_id: str,
    progress: Callable[[str, int, str], None],
) -> dict:
    run_dir = Path(run_dir)
    ground_motion = config.GROUND_MOTIONS.get(ground_motion_id)
    if not ground_motion or not ground_motion.get("enabled"):
        raise SolverError("Ground motion '%s' is not enabled for the benchmark." % ground_motion_id)
    if ground_motion_id not in config.ANALYSIS_MODELS["example4_frame3d_ddm"]["ground_motion_ids"]:
        raise SolverError("Ground motion '%s' is not validated for Example 4." % ground_motion_id)

    if not config.OPENSEES_EXE.is_file():
        raise SolverError(
            "The bundled OpenSees executable was not found at %s. "
            "The web app will not substitute a mock solver." % config.OPENSEES_EXE
        )
    if not config.BENCHMARK_TCL.is_file():
        raise SolverError("The validated benchmark Tcl was not found at %s." % config.BENCHMARK_TCL)
    for label, path in config.BENCHMARK_GROUND_MOTIONS.items():
        if not path.is_file():
            raise SolverError("The %s ground-motion file was not found at %s." % (label, path))
    for path in config.BENCHMARK_AUX_FILES:
        if not path.is_file():
            raise SolverError("A required benchmark auxiliary file was not found at %s." % path)

    progress("preparing", 5, "Copying the validated benchmark into an isolated run directory.")
    tcl_target = run_dir / config.BENCHMARK_TCL.name
    shutil.copyfile(str(config.BENCHMARK_TCL), str(tcl_target))
    shutil.copyfile(str(config.BENCHMARK_GROUND_MOTIONS["FN"]), str(run_dir / "tabasfn.txt"))
    shutil.copyfile(str(config.BENCHMARK_GROUND_MOTIONS["FP"]), str(run_dir / "tabasfp.txt"))
    for path in config.BENCHMARK_AUX_FILES:
        shutil.copyfile(str(path), str(run_dir / path.name))

    provenance = {
        "source_directory": str(config.BENCHMARK_DIR),
        "tcl": {
            "filename": config.BENCHMARK_TCL.name,
            "sha256": _sha256(config.BENCHMARK_TCL),
            "bytes": config.BENCHMARK_TCL.stat().st_size,
        },
        "ground_motions": {
            label: {
                "filename": path.name,
                "sha256": _sha256(path),
                "bytes": path.stat().st_size,
            }
            for label, path in config.BENCHMARK_GROUND_MOTIONS.items()
        },
        "auxiliary_files": {
            path.name: {
                "sha256": _sha256(path),
                "bytes": path.stat().st_size,
            }
            for path in config.BENCHMARK_AUX_FILES
        },
        "note": "Copied unmodified. The web app does not edit the validated Tcl or the records.",
    }
    (run_dir / "run_inputs.json").write_text(
        json.dumps(provenance, indent=2), encoding="utf-8"
    )

    progress("executing", 15, "Starting OpenSees 3.8.0 (validated benchmark).")
    process_info = run_process(
        command=[str(config.OPENSEES_EXE), config.BENCHMARK_TCL.name],
        cwd=run_dir,
        timeout_s=config.BENCHMARK_TIMEOUT_S,
        log_path=run_dir / "solver.log",
    )
    progress("processing", 80, "OpenSees finished; parsing recorded response.")

    node_out = run_dir / "node.out"
    if not node_out.is_file():
        raise SolverError(
            "OpenSees exited successfully but node.out was not produced.",
            log_tail=read_tail(run_dir / "solver.log"),
        )

    try:
        raw = np.loadtxt(str(node_out), dtype=float)
    except Exception as exc:
        raise SolverError("Could not read node.out: %s" % exc)
    if raw.ndim != 2 or raw.shape[1] != 19:
        raise SolverError(
            "node.out has an unexpected shape %s; expected 19 columns." % (raw.shape,)
        )
    if not np.isfinite(raw).all():
        raise SolverError("node.out contains NaN or Inf values; the run is not valid.")
    if raw.shape[0] < config.ANALYSIS_MODELS["example4_frame3d_ddm"]["expected_output_rows"] - 3:
        raise SolverError(
            "node.out has only %d rows; the validated benchmark writes 2503."
            % raw.shape[0]
        )

    result_meta = {
        "ground_motion_id": ground_motion_id,
        "ground_motion": ground_motion,
    }
    payload = process_benchmark(run_dir, result_meta)
    payload["benchmark"] = provenance
    payload["solver_process"] = {
        "returncode": process_info["returncode"],
        "duration_s": process_info["duration_s"],
        "timed_out": process_info["timed_out"],
        "log": "solver.log",
    }
    payload["output_row_count"] = int(raw.shape[0])
    payload["non_finite_values"] = inspect_for_bad_values(payload)
    if payload["non_finite_values"]:
        raise SolverError(
            "The parsed results contain non-finite values: %s"
            % ", ".join(payload["non_finite_values"][:10])
        )
    (run_dir / "results.json").write_text(
        json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    progress("finalizing", 95, "Results parsed and written.")
    return payload
