"""Safe storage for uploaded IFC files and uploaded-model metadata.

Design rules:
* Uploaded files are never executed.
* The original filename is only recorded, never used as a path.
* Each upload gets an opaque identifier and a fixed ``model.ifc`` name.
* Validation checks extension, size, and the STEP/IFC magic header.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional

from . import config

MODEL_ID_RE = re.compile(r"^ifc_[0-9a-f]{12}$")
IFC_MAGIC = b"ISO-10303-21;"


class UploadValidationError(ValueError):
    """Raised when an uploaded file is not an acceptable IFC file."""

    status_code = 422


def utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def new_model_id() -> str:
    return "ifc_" + uuid.uuid4().hex[:12]


def sanitize_filename(name: str) -> str:
    """Return a display-only filename with no path components."""

    base = os.path.basename(name or "model.ifc").replace("\\", "_").replace("/", "_")
    base = re.sub(r"[^A-Za-z0-9._ -]+", "_", base).strip(" .")
    if not base:
        base = "model.ifc"
    return base[:160]


def is_valid_model_id(model_id: str) -> bool:
    return bool(MODEL_ID_RE.match(model_id or ""))


def staging_dir() -> Path:
    path = config.UPLOADS_DIR / "_incoming"
    path.mkdir(parents=True, exist_ok=True)
    return path


def new_staging_path() -> Path:
    return staging_dir() / (uuid.uuid4().hex + ".part")


def validate_ifc_header(path: Path) -> None:
    """Check the STEP/IFC magic header. Raises UploadValidationError."""

    try:
        with path.open("rb") as handle:
            head = handle.read(4096)
    except OSError as exc:
        raise UploadValidationError("Could not read the uploaded file: %s" % exc)

    if head.startswith(b"\xef\xbb\xbf"):
        head = head[3:]
    head = head.lstrip()
    if not head.startswith(IFC_MAGIC):
        raise UploadValidationError(
            "The file does not start with the IFC/STEP header 'ISO-10303-21;'. "
            "Only IFC (STEP physical file) uploads are accepted."
        )


def file_sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def store_model(
    staged_path: Path,
    original_filename: str,
    metadata: dict,
    sha256: str,
) -> dict:
    """Move a validated staging file into its own model directory and record it."""

    model_id = new_model_id()
    model_dir = config.UPLOADS_DIR / model_id
    model_dir.mkdir(parents=True, exist_ok=False)
    target = model_dir / "model.ifc"
    try:
        os.replace(str(staged_path), str(target))
    except OSError:
        shutil.copyfile(str(staged_path), str(target))
        staged_path.unlink(missing_ok=True)

    record = {
        "model_id": model_id,
        "filename": sanitize_filename(original_filename),
        "stored_filename": "model.ifc",
        "size_bytes": target.stat().st_size,
        "sha256": sha256,
        "uploaded_at": utc_now(),
        "verified_reference_match": sha256.lower() == config.verified_ifc_sha256().lower(),
        "metadata": metadata,
    }
    write_json_atomic(model_dir / "meta.json", record)
    return record


def register_local_reference() -> dict:
    """Register the bundled verified IFC as a normal uploaded model."""

    if not config.VERIFIED_IFC.is_file():
        raise FileNotFoundError(str(config.VERIFIED_IFC))

    # Reuse an existing record when one already points at the same hash.
    for record in list_models():
        if record.get("sha256") == config.verified_ifc_sha256().lower():
            return record

    model_id = new_model_id()
    model_dir = config.UPLOADS_DIR / model_id
    model_dir.mkdir(parents=True, exist_ok=True)
    target = model_dir / "model.ifc"
    shutil.copyfile(str(config.VERIFIED_IFC), str(target))
    metadata = extract_metadata_safe(target)
    record = {
        "model_id": model_id,
        "filename": config.VERIFIED_IFC.name,
        "stored_filename": "model.ifc",
        "size_bytes": target.stat().st_size,
        "sha256": config.verified_ifc_sha256(),
        "uploaded_at": utc_now(),
        "verified_reference_match": True,
        "metadata": metadata,
        "source": "bundled verified reference",
    }
    write_json_atomic(model_dir / "meta.json", record)
    return record


def extract_metadata_safe(ifc_path: Path) -> dict:
    """Import the extractor lazily to avoid a circular import."""

    from .ifc_extractor import extract_model_metadata

    return extract_model_metadata(ifc_path)


def write_json_atomic(path: Path, payload: dict) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    os.replace(str(tmp), str(path))


def load_model(model_id: str) -> Optional[dict]:
    if not is_valid_model_id(model_id):
        return None
    model_dir = config.UPLOADS_DIR / model_id
    meta_path = model_dir / "meta.json"
    if not meta_path.is_file():
        return None
    try:
        return json.loads(meta_path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def model_ifc_path(model_id: str) -> Optional[Path]:
    if not is_valid_model_id(model_id):
        return None
    path = config.UPLOADS_DIR / model_id / "model.ifc"
    return path if path.is_file() else None


def list_models() -> List[dict]:
    records = []
    if not config.UPLOADS_DIR.is_dir():
        return records
    for entry in config.UPLOADS_DIR.iterdir():
        if not entry.is_dir() or not is_valid_model_id(entry.name):
            continue
        meta_path = entry / "meta.json"
        if not meta_path.is_file():
            continue
        try:
            record = json.loads(meta_path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        records.append(record)
    records.sort(key=lambda item: item.get("uploaded_at", ""), reverse=True)
    return records


def delete_model(model_id: str) -> bool:
    if not is_valid_model_id(model_id):
        return False
    model_dir = config.UPLOADS_DIR / model_id
    if not model_dir.is_dir():
        return False
    shutil.rmtree(model_dir, ignore_errors=True)
    return True


def summarize_model(record: dict) -> dict:
    """Return a compact model description for API list endpoints."""

    metadata = record.get("metadata") or {}
    return {
        "model_id": record.get("model_id"),
        "filename": record.get("filename"),
        "size_bytes": record.get("size_bytes"),
        "sha256": record.get("sha256"),
        "uploaded_at": record.get("uploaded_at"),
        "verified_reference_match": record.get("verified_reference_match", False),
        "schema": metadata.get("schema"),
        "project_name": metadata.get("project_name"),
        "building_name": metadata.get("building_name"),
        "element_count": metadata.get("element_count"),
        "storey_count": len(metadata.get("storeys") or []),
        "material_count": len(metadata.get("materials") or []),
        "warnings": metadata.get("warnings") or [],
        "missing_data": metadata.get("missing_data") or [],
    }
