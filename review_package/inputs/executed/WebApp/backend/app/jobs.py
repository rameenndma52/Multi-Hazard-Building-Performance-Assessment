"""Simulation job orchestration.

Jobs are real solver runs executed sequentially in a single background worker.
Every job gets its own output directory.  A job record and its log survive a
backend restart; jobs that were interrupted are marked failed, never re-run
silently.
"""

from __future__ import annotations

import json
import re
import threading
import time
import traceback
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional

from . import config, conversion, storage
from .solvers.benchmark import run_benchmark
from .solvers.ifc import run_ifc_derived
from .solvers.runner import SolverError, read_tail

JOB_ID_RE = re.compile(r"^job_[0-9]{8}_[0-9]{6}_[0-9a-f]{8}$")
SAFE_ARTIFACT_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._ -]{0,180}$")


class JobError(ValueError):
    status_code = 400


def utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def new_job_id() -> str:
    return datetime.now().strftime("job_%Y%m%d_%H%M%S_") + uuid.uuid4().hex[:8]


def is_valid_job_id(job_id: str) -> bool:
    return bool(JOB_ID_RE.match(job_id or ""))


class JobManager:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._jobs: Dict[str, dict] = {}
        self._executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="ndma-solver")
        self._load_existing()

    # ------------------------------------------------------------------
    # Persistence
    # ------------------------------------------------------------------
    def _persist(self, record: dict) -> None:
        run_dir = config.JOBS_DIR / record["job_id"]
        run_dir.mkdir(parents=True, exist_ok=True)
        storage.write_json_atomic(run_dir / "job.json", record)

    def _append_log(self, run_dir: Path, message: str) -> None:
        line = "%s  %s\n" % (utc_now(), message)
        path = Path(run_dir) / "job.log"
        try:
            with path.open("a", encoding="utf-8") as handle:
                handle.write(line)
        except OSError:
            pass

    def _load_existing(self) -> None:
        if not config.JOBS_DIR.is_dir():
            return
        for entry in config.JOBS_DIR.iterdir():
            if not entry.is_dir() or not is_valid_job_id(entry.name):
                continue
            meta_path = entry / "job.json"
            if not meta_path.is_file():
                continue
            try:
                record = json.loads(meta_path.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue
            if record.get("job_id") != entry.name:
                continue
            if record.get("status") in ("queued", "running"):
                record["status"] = "failed"
                record["phase"] = "failed"
                record["message"] = "The backend restarted before this job finished."
                record["finished_at"] = utc_now()
                record["duration_s"] = None
                record["error"] = {
                    "type": "BackendRestart",
                    "message": "The backend restarted before this job finished. Submit it again.",
                    "hint": "Completed jobs are preserved. Interrupted jobs are not re-run automatically.",
                }
                try:
                    self._persist(record)
                except OSError:
                    pass
            self._jobs[record["job_id"]] = record

    # ------------------------------------------------------------------
    # Creation
    # ------------------------------------------------------------------
    def create_job(
        self,
        analysis_model_id: str,
        ground_motion_id: str,
        ifc_model_id: Optional[str] = None,
    ) -> dict:
        model = config.ANALYSIS_MODELS.get(analysis_model_id)
        if model is None:
            raise JobError("Unknown analysis model '%s'." % analysis_model_id)
        ground_motion = config.GROUND_MOTIONS.get(ground_motion_id)
        if ground_motion is None:
            raise JobError("Unknown ground-motion record '%s'." % ground_motion_id)
        if not ground_motion.get("enabled"):
            raise JobError(
                ground_motion.get("reason")
                or "Ground motion '%s' is not enabled." % ground_motion_id
            )
        if ground_motion_id not in model.get("ground_motion_ids", []):
            raise JobError(
                "Ground motion '%s' is not validated for analysis model '%s'."
                % (ground_motion_id, analysis_model_id)
            )

        ifc_record = None
        if ifc_model_id:
            ifc_record = storage.load_model(ifc_model_id)
            if ifc_record is None:
                raise JobError("The uploaded IFC model '%s' was not found." % ifc_model_id)

        if model.get("requires_verified_ifc"):
            if ifc_record is None:
                raise JobError(
                    "This analysis model requires the verified IFC. Upload the "
                    "reference IFC or use 'Load verified IFC sample' first."
                )
            status = conversion.conversion_status(ifc_record)
            if not status.get("available"):
                raise JobError(status.get("reason", "Verified conversion is unavailable."))

        job_id = new_job_id()
        run_dir = config.JOBS_DIR / job_id
        run_dir.mkdir(parents=True, exist_ok=False)

        record = {
            "job_id": job_id,
            "status": "queued",
            "phase": "queued",
            "progress": 0,
            "message": "Queued. One solver job runs at a time.",
            "created_at": utc_now(),
            "started_at": None,
            "finished_at": None,
            "duration_s": None,
            "analysis_model_id": analysis_model_id,
            "analysis_model_name": model.get("name"),
            "analysis_model_kind": model.get("kind"),
            "analysis_model_status": model.get("status"),
            "ground_motion_id": ground_motion_id,
            "ground_motion_name": ground_motion.get("name"),
            "ifc_model_id": ifc_model_id,
            "ifc_model_filename": ifc_record.get("filename") if ifc_record else None,
            "ifc_model_sha256": ifc_record.get("sha256") if ifc_record else None,
            "error": None,
            "result_status": None,
            "result_summary": None,
            "artifacts_dir": None,
            "can_download_results": False,
        }
        with self._lock:
            self._jobs[job_id] = record
            self._persist(record)
        self._append_log(
            run_dir,
            "Job created: model=%s ground_motion=%s ifc=%s"
            % (analysis_model_id, ground_motion_id, ifc_model_id or "none"),
        )
        self._executor.submit(self._run, job_id)
        return self.get_job(job_id)  # type: ignore[return-value]

    # ------------------------------------------------------------------
    # Execution
    # ------------------------------------------------------------------
    def _progress(self, job_id: str, phase: str, percent: int, message: str) -> None:
        with self._lock:
            record = self._jobs.get(job_id)
            if record is None:
                return
            record["status"] = "running"
            record["phase"] = phase
            record["progress"] = max(0, min(100, int(percent)))
            record["message"] = message
            if not record.get("started_at"):
                record["started_at"] = utc_now()
            try:
                self._persist(record)
            except OSError:
                pass
        self._append_log(config.JOBS_DIR / job_id, "[%s %d%%] %s" % (phase, percent, message))

    def _fail(self, job_id: str, exc: Exception, run_dir: Path, started: float) -> None:
        if isinstance(exc, SolverError):
            error = {
                "type": "SolverError",
                "message": str(exc),
                "hint": "See solver.log for the full solver output.",
                "log_tail": (exc.log_tail or "")[-6000:],
                "details": exc.details,
            }
        elif isinstance(exc, conversion.ConversionUnavailable):
            error = {
                "type": "ConversionUnavailable",
                "message": str(exc),
                "hint": "The web app does not fabricate conversions for unverified IFC files.",
                "details": exc.details,
            }
        else:
            error = {
                "type": type(exc).__name__,
                "message": str(exc),
                "hint": "See job.log and solver.log for details.",
            }
        with self._lock:
            record = self._jobs.get(job_id)
            if record is None:
                return
            record["status"] = "failed"
            record["phase"] = "failed"
            record["message"] = "Simulation failed."
            record["finished_at"] = utc_now()
            record["duration_s"] = round(time.monotonic() - started, 3)
            record["error"] = error
            record["can_download_results"] = False
            try:
                self._persist(record)
            except OSError:
                pass
        self._append_log(run_dir, "FAILED: %s: %s" % (type(exc).__name__, exc))

    def _run(self, job_id: str) -> None:
        started = time.monotonic()
        run_dir = config.JOBS_DIR / job_id
        with self._lock:
            record = dict(self._jobs.get(job_id) or {})
        if not record:
            return

        def progress(phase: str, percent: int, message: str) -> None:
            self._progress(job_id, phase, percent, message)

        try:
            self._progress(job_id, "preparing", 2, "Validating job inputs.")
            if record["analysis_model_kind"] == "benchmark":
                payload = run_benchmark(run_dir, record["ground_motion_id"], progress)
                artifacts_dir = run_dir
            else:
                model_record = storage.load_model(record.get("ifc_model_id") or "")
                if model_record is None:
                    raise SolverError("The uploaded IFC model is no longer available.")
                payload = run_ifc_derived(
                    run_dir, model_record, record["ground_motion_id"], progress
                )
                artifacts_dir = run_dir / "outputs"

            summary = self._summarize(payload)
            with self._lock:
                record = self._jobs.get(job_id)
                if record is None:
                    return
                record["status"] = "completed"
                record["phase"] = "completed"
                record["progress"] = 100
                record["message"] = (
                    "Simulation completed."
                    if payload.get("status") == "completed"
                    else "Simulation finished with warnings."
                )
                record["finished_at"] = utc_now()
                record["duration_s"] = round(time.monotonic() - started, 3)
                record["result_status"] = payload.get("status")
                record["result_summary"] = summary
                record["artifacts_dir"] = str(artifacts_dir.relative_to(config.RUNS_DIR)).replace("\\", "/")
                record["can_download_results"] = True
                record["error"] = None
                try:
                    self._persist(record)
                except OSError:
                    pass
            self._append_log(
                run_dir,
                "COMPLETED with result status '%s' in %.1f s."
                % (payload.get("status"), time.monotonic() - started),
            )
        except Exception as exc:  # noqa: BLE001 - every failure must be visible
            self._fail(job_id, exc, run_dir, started)
            try:
                (run_dir / "failure_traceback.txt").write_text(
                    traceback.format_exc(), encoding="utf-8"
                )
            except OSError:
                pass

    def _summarize(self, payload: dict) -> dict:
        metrics = payload.get("metrics") or {}
        displacement = metrics.get("max_displacement") or {}
        drift = metrics.get("peak_storey_drift") or {}
        acceleration = metrics.get("peak_acceleration") or {}
        base = metrics.get("base_reactions") or {}
        return {
            "status": payload.get("status"),
            "max_displacement": {
                "value": displacement.get("value"),
                "unit": displacement.get("unit"),
                "node": displacement.get("node"),
                "time_s": displacement.get("time_s"),
            },
            "peak_storey_drift": {
                "value": drift.get("value"),
                "percent": drift.get("percent"),
                "storey": drift.get("storey"),
                "time_s": drift.get("time_s"),
            },
            "peak_acceleration": {
                "value": acceleration.get("value"),
                "unit": acceleration.get("unit"),
                "node": acceleration.get("node"),
                "time_s": acceleration.get("time_s"),
            },
            "base_reactions": {
                "available": base.get("available"),
                "value": base.get("value"),
                "unit": base.get("unit"),
                "status": base.get("status"),
                "reason": base.get("reason"),
            },
            "provenance": payload.get("provenance"),
        }

    # ------------------------------------------------------------------
    # Queries
    # ------------------------------------------------------------------
    def get_job(self, job_id: str) -> Optional[dict]:
        if not is_valid_job_id(job_id):
            return None
        with self._lock:
            record = self._jobs.get(job_id)
            return json.loads(json.dumps(record)) if record else None

    def list_jobs(self, limit: int = 20) -> List[dict]:
        with self._lock:
            records = [json.loads(json.dumps(item)) for item in self._jobs.values()]
        records.sort(key=lambda item: item.get("created_at", ""), reverse=True)
        return records[: max(1, min(limit, config.JOB_HISTORY_LIMIT))]

    def get_result(self, job_id: str) -> Optional[dict]:
        record = self.get_job(job_id)
        if not record or not record.get("can_download_results"):
            return None
        artifacts_dir = record.get("artifacts_dir")
        if not artifacts_dir:
            return None
        base = (config.RUNS_DIR / artifacts_dir).resolve()
        filename = "web_results.json" if record.get("analysis_model_kind") == "ifc_derived" else "results.json"
        candidates = [base / filename]
        if record.get("analysis_model_kind") == "ifc_derived":
            # The IFC-derived solver keeps the parsed payload at the run root
            # while the full artifact set lives in outputs/.
            candidates.append(base.parent / filename)
        runs_root = config.RUNS_DIR.resolve()
        for candidate in candidates:
            path = candidate.resolve()
            if not str(path).startswith(str(runs_root)) or not path.is_file():
                continue
            try:
                return json.loads(path.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                return None
        return None

    def get_artifact_path(self, job_id: str, filename: str) -> Optional[Path]:
        record = self.get_job(job_id)
        if not record:
            return None
        artifacts_dir = record.get("artifacts_dir")
        if not artifacts_dir:
            return None
        if not SAFE_ARTIFACT_RE.match(filename or ""):
            return None
        if filename in (".", "..") or ".." in filename:
            return None
        base = (config.RUNS_DIR / artifacts_dir).resolve()
        path = (base / filename).resolve()
        if path.parent != base or not path.is_file():
            return None
        return path

    def get_log(self, job_id: str, which: str = "job") -> Optional[dict]:
        record = self.get_job(job_id)
        if not record:
            return None
        run_dir = config.JOBS_DIR / job_id
        if which == "solver":
            path = run_dir / "solver.log"
            label = "solver.log"
        elif which == "traceback":
            path = run_dir / "failure_traceback.txt"
            label = "failure_traceback.txt"
        else:
            path = run_dir / "job.log"
            label = "job.log"
        if not path.is_file():
            return {"name": label, "available": False, "content": ""}
        return {
            "name": label,
            "available": True,
            "content": read_tail(path, 400),
            "bytes": path.stat().st_size,
        }


job_manager = JobManager()
