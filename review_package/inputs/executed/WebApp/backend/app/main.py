"""FastAPI application for the NDMA BIM-integrated earthquake simulation app.

The API only orchestrates real, server-owned workflows:
* IFC upload / read-only property extraction.
* The validated Example 4 OpenSees benchmark.
* The verified IFC-derived experimental workflow.

No endpoint accepts a script, command, or arbitrary path from the user.
"""

from __future__ import annotations

import hashlib
import logging
import mimetypes
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from starlette.concurrency import run_in_threadpool

from . import config, conversion, storage
from .ifc_extractor import IfcExtractionError, get_element_detail
from .jobs import JobError, job_manager, utc_now
from .results import list_artifacts
from .schemas import CreateJobRequest

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("ndma.api")

config.ensure_directories()

app = FastAPI(
    title="NDMA BIM Earthquake Simulation API",
    version="1.0.0",
    description=(
        "Local BIM-integrated earthquake simulation. Uploads are parsed read-only; "
        "simulations run only the validated Example 4 benchmark and the verified "
        "IFC-derived experimental workflow."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------
def _public_metadata(metadata: dict) -> dict:
    return {key: value for key, value in metadata.items() if key != "elements"}


def _model_payload(record: dict) -> dict:
    return {
        "model": storage.summarize_model(record),
        "metadata": _public_metadata(record.get("metadata") or {}),
        "conversion": conversion.conversion_status(record),
    }


def _package_versions() -> dict:
    versions = {}
    try:
        from importlib.metadata import version
    except Exception:  # pragma: no cover
        return versions
    for name in ("fastapi", "starlette", "pydantic", "ifcopenshell", "openseespy", "numpy"):
        try:
            versions[name] = version(name)
        except Exception:
            versions[name] = "unknown"
    return versions


# ---------------------------------------------------------------------------
# Health and registries
# ---------------------------------------------------------------------------
@app.get("/api/health")
def health() -> dict:
    return {
        "status": "ok",
        "app": "NDMA BIM Earthquake Simulation",
        "time": utc_now(),
        "capabilities": config.environment_snapshot(),
        "packages": _package_versions(),
        "counts": {
            "uploaded_models": len(storage.list_models()),
            "jobs": len(job_manager.list_jobs(limit=config.JOB_HISTORY_LIMIT)),
        },
        "limits": {
            "max_upload_bytes": config.MAX_UPLOAD_BYTES,
            "benchmark_timeout_s": config.BENCHMARK_TIMEOUT_S,
            "ifc_timeout_s": config.IFC_TIMEOUT_S,
        },
    }


@app.get("/api/analysis-models")
def analysis_models(ifc_model_id: Optional[str] = Query(default=None)) -> dict:
    record = storage.load_model(ifc_model_id) if ifc_model_id else None
    items = []
    for model in config.ANALYSIS_MODELS.values():
        conversion_info = None
        available = True
        reason = None
        if model.get("requires_verified_ifc"):
            conversion_info = conversion.conversion_status(record)
            available = bool(conversion_info.get("available"))
            reason = None if available else conversion_info.get("reason")
        items.append(
            {
                "id": model["id"],
                "name": model["name"],
                "kind": model["kind"],
                "status": model["status"],
                "description": model["description"],
                "provenance": model["provenance"],
                "solver": model["solver"],
                "units": model["units"],
                "time_step_s": model["time_step_s"],
                "nsteps": model["nsteps"],
                "duration_s": model["duration_s"],
                "ground_motion_dt_s": model.get("ground_motion_dt_s"),
                "ground_motion_ids": model["ground_motion_ids"],
                "disabled_ground_motions": model.get("disabled_ground_motions", {}),
                "element_level_mapping": model.get("element_level_mapping", False),
                "element_level_mapping_note": model.get("element_level_mapping_note"),
                "analytical_geometry": model.get("analytical_geometry"),
                "requires_verified_ifc": model.get("requires_verified_ifc", False),
                "available": available,
                "unavailable_reason": reason,
                "conversion": conversion_info,
            }
        )
    return {"models": items, "ifc_model_id": ifc_model_id, "ifc_model_loaded": record is not None}


@app.get("/api/ground-motions")
def ground_motions() -> dict:
    items = []
    for motion in config.GROUND_MOTIONS.values():
        items.append(
            {
                "id": motion["id"],
                "name": motion["name"],
                "kind": motion["kind"],
                "enabled": bool(motion.get("enabled")),
                "reason": motion.get("reason"),
                "dt_s": motion.get("dt_s"),
                "scale_factor": motion.get("scale_factor"),
                "scale_factor_note": motion.get("scale_factor_note"),
                "amplitude_units": motion.get("amplitude_units"),
                "nrows": motion.get("nrows"),
                "validated_with": motion.get("validated_with", []),
                "notes": motion.get("notes", []),
            }
        )
    return {"ground_motions": items}


# ---------------------------------------------------------------------------
# IFC upload and extraction
# ---------------------------------------------------------------------------
@app.post("/api/ifc/upload")
async def upload_ifc(file: UploadFile = File(...)) -> dict:
    filename = file.filename or "model.ifc"
    if not filename.lower().endswith(".ifc"):
        raise HTTPException(status_code=422, detail="Only files with the .ifc extension are accepted.")

    staged = storage.new_staging_path()
    total = 0
    digest = hashlib.sha256()
    try:
        with staged.open("wb") as handle:
            while True:
                chunk = await file.read(1024 * 1024)
                if not chunk:
                    break
                total += len(chunk)
                if total > config.MAX_UPLOAD_BYTES:
                    raise HTTPException(
                        status_code=413,
                        detail="The IFC file exceeds the %d MB upload limit."
                        % (config.MAX_UPLOAD_BYTES // (1024 * 1024)),
                    )
                handle.write(chunk)
                digest.update(chunk)
    except HTTPException:
        staged.unlink(missing_ok=True)
        raise
    except OSError as exc:
        staged.unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail="Could not store the upload: %s" % exc)
    finally:
        await file.close()

    if total < config.MIN_UPLOAD_BYTES:
        staged.unlink(missing_ok=True)
        raise HTTPException(status_code=422, detail="The uploaded file is empty or too small.")

    try:
        storage.validate_ifc_header(staged)
    except storage.UploadValidationError as exc:
        staged.unlink(missing_ok=True)
        raise HTTPException(status_code=422, detail=str(exc))

    try:
        metadata = await run_in_threadpool(storage.extract_metadata_safe, staged)
    except IfcExtractionError as exc:
        staged.unlink(missing_ok=True)
        raise HTTPException(status_code=422, detail=str(exc))
    except Exception as exc:
        staged.unlink(missing_ok=True)
        logger.exception("IFC extraction failed")
        raise HTTPException(status_code=422, detail="IFC extraction failed: %s" % exc)

    record = storage.store_model(staged, filename, metadata, digest.hexdigest())
    logger.info("Stored IFC model %s (%s bytes)", record["model_id"], record["size_bytes"])
    payload = _model_payload(record)
    payload["message"] = (
        "IFC stored and parsed. The benchmark is independent of this model."
    )
    if not record.get("verified_reference_match"):
        payload["message"] += (
            " IFC-derived analysis is unavailable for this file because verified "
            "conversion assets exist only for the reference model."
        )
    return payload


@app.post("/api/ifc/sample")
async def load_sample() -> dict:
    try:
        record = await run_in_threadpool(storage.register_local_reference)
    except FileNotFoundError:
        raise HTTPException(status_code=404, detail="The bundled verified IFC was not found.")
    except IfcExtractionError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    payload = _model_payload(record)
    payload["message"] = "Bundled verified IFC reference registered and parsed."
    return payload


@app.get("/api/ifc/models")
def list_ifc_models() -> dict:
    records = storage.list_models()
    models = []
    for record in records:
        summary = storage.summarize_model(record)
        summary["conversion_available"] = conversion.conversion_status(record).get("available", False)
        models.append(summary)
    return {"models": models, "count": len(models)}


@app.get("/api/ifc/models/{model_id}")
def get_ifc_model(model_id: str) -> dict:
    record = storage.load_model(model_id)
    if record is None:
        raise HTTPException(status_code=404, detail="IFC model not found.")
    return _model_payload(record)


@app.get("/api/ifc/models/{model_id}/elements")
async def get_ifc_elements(model_id: str, offset: int = 0, limit: int = 5000) -> dict:
    record = storage.load_model(model_id)
    if record is None:
        raise HTTPException(status_code=404, detail="IFC model not found.")
    metadata = record.get("metadata") or {}
    elements = metadata.get("elements") or []
    limit = max(1, min(int(limit), 20000))
    offset = max(0, int(offset))
    return {
        "model_id": model_id,
        "element_count": metadata.get("element_count"),
        "offset": offset,
        "limit": limit,
        "storeys": metadata.get("storeys") or [],
        "materials": metadata.get("materials") or [],
        "elements": elements[offset : offset + limit],
    }


@app.get("/api/ifc/models/{model_id}/elements/{express_id}")
async def get_ifc_element(model_id: str, express_id: int) -> dict:
    path = storage.model_ifc_path(model_id)
    if path is None:
        raise HTTPException(status_code=404, detail="IFC model not found.")
    try:
        return await run_in_threadpool(get_element_detail, path, express_id)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except IfcExtractionError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


@app.get("/api/ifc/models/{model_id}/file")
def get_ifc_file(model_id: str) -> FileResponse:
    record = storage.load_model(model_id)
    path = storage.model_ifc_path(model_id)
    if record is None or path is None:
        raise HTTPException(status_code=404, detail="IFC model not found.")
    return FileResponse(
        path,
        media_type="application/x-step",
        filename=record.get("filename") or "model.ifc",
        headers={"Cache-Control": "no-store"},
    )


# ---------------------------------------------------------------------------
# Jobs
# ---------------------------------------------------------------------------
@app.post("/api/jobs", status_code=202)
def create_job(request: CreateJobRequest) -> dict:
    try:
        return job_manager.create_job(
            request.analysis_model_id,
            request.ground_motion_id,
            request.ifc_model_id,
        )
    except JobError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/api/jobs")
def list_jobs(limit: int = 20) -> dict:
    jobs = job_manager.list_jobs(limit)
    return {"jobs": jobs, "count": len(jobs)}


@app.get("/api/jobs/{job_id}")
def get_job(job_id: str) -> dict:
    record = job_manager.get_job(job_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Job not found.")
    return record


@app.get("/api/jobs/{job_id}/results")
def get_results(job_id: str) -> JSONResponse:
    record = job_manager.get_job(job_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Job not found.")
    payload = job_manager.get_result(job_id)
    if payload is None:
        raise HTTPException(
            status_code=409,
            detail="Results are not available yet. Job status: %s." % record.get("status"),
        )
    return JSONResponse(content=payload, headers={"Cache-Control": "no-store"})


@app.get("/api/jobs/{job_id}/log")
def get_job_log(job_id: str, which: str = "job") -> dict:
    if which not in ("job", "solver", "traceback"):
        raise HTTPException(status_code=400, detail="which must be job, solver, or traceback.")
    payload = job_manager.get_log(job_id, which)
    if payload is None:
        raise HTTPException(status_code=404, detail="Job not found.")
    return payload


@app.get("/api/jobs/{job_id}/artifacts")
def get_artifacts(job_id: str) -> dict:
    record = job_manager.get_job(job_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Job not found.")
    artifacts_dir = record.get("artifacts_dir")
    if not artifacts_dir:
        return {"job_id": job_id, "artifacts": [], "results": record.get("result_summary")}
    base = (config.RUNS_DIR / artifacts_dir).resolve()
    if not base.is_dir():
        return {"job_id": job_id, "artifacts": [], "results": record.get("result_summary")}
    return {
        "job_id": job_id,
        "artifacts_dir": artifacts_dir,
        "artifacts": list_artifacts(base),
        "results": record.get("result_summary"),
    }


@app.get("/api/jobs/{job_id}/artifacts/{filename}")
def download_artifact(job_id: str, filename: str) -> FileResponse:
    path = job_manager.get_artifact_path(job_id, filename)
    if path is None:
        raise HTTPException(status_code=404, detail="Artifact not found.")
    media_type, _ = mimetypes.guess_type(str(path))
    if path.suffix.lower() == ".csv":
        media_type = "text/csv"
    elif path.suffix.lower() in (".json", ".log", ".out", ".txt"):
        media_type = "text/plain"
    return FileResponse(
        path,
        media_type=media_type or "application/octet-stream",
        filename=filename,
        headers={"Cache-Control": "no-store"},
    )


@app.get("/api/jobs/{job_id}/results/csv")
def download_results_csv(job_id: str) -> FileResponse:
    record = job_manager.get_job(job_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Job not found.")
    for candidate in ("results.csv", "web_results.csv"):
        path = job_manager.get_artifact_path(job_id, candidate)
        if path is not None:
            return FileResponse(
                path,
                media_type="text/csv",
                filename="%s_%s" % (job_id, candidate),
            )
    raise HTTPException(status_code=404, detail="No results CSV is available for this job.")


# ---------------------------------------------------------------------------
# Optional static frontend (production build)
# ---------------------------------------------------------------------------
def _frontend_index() -> Optional[Path]:
    index = config.FRONTEND_DIST / "index.html"
    return index if index.is_file() else None


@app.get("/", include_in_schema=False)
def root():
    index = _frontend_index()
    if index is not None:
        return FileResponse(index)
    return JSONResponse(
        {
            "message": "NDMA earthquake simulation API is running.",
            "frontend": "Not built yet. Run `npm run build` in 04_WEB_APP/frontend, or use the Vite dev server on port 5173.",
            "health": "/api/health",
            "docs": "/docs",
        }
    )


@app.get("/{full_path:path}", include_in_schema=False)
def static_frontend(full_path: str):
    if full_path.startswith("api/") or full_path in ("docs", "openapi.json", "redoc"):
        raise HTTPException(status_code=404, detail="Not found.")
    dist = config.FRONTEND_DIST.resolve()
    candidate = (dist / full_path).resolve()
    if str(candidate).startswith(str(dist)) and candidate.is_file():
        return FileResponse(candidate)
    index = _frontend_index()
    if index is not None:
        return FileResponse(index)
    raise HTTPException(status_code=404, detail="Frontend build not found.")
