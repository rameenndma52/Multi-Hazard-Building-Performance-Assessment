"""IFC-to-FEM conversion gate.

The web build deliberately does not invent a conversion for arbitrary IFC
files.  The verified conversion assets (STEP geometry + material mapping)
exist only for the reference model that was validated in Stage 2/3.  This
module exposes that limitation as a structured, user-visible state instead of
silently substituting a different model.
"""

from __future__ import annotations

from typing import Optional

from . import config


class ConversionUnavailable(RuntimeError):
    """Raised when verified conversion assets do not exist for a model."""

    def __init__(self, message: str, details: Optional[dict] = None):
        super().__init__(message)
        self.details = details or {}


def conversion_status(record: Optional[dict]) -> dict:
    """Return whether the IFC-derived workflow can run for this model."""

    if record is None:
        return {
            "available": False,
            "reason": "No IFC model is loaded. Upload an IFC or load the verified sample first.",
            "verified_reference_match": False,
        }

    sha = (record.get("sha256") or "").lower()
    expected = config.verified_ifc_sha256().lower()
    if sha != expected:
        return {
            "available": False,
            "reason": (
                "This IFC does not match the verified reference model. The verified "
                "IFC-to-FEM conversion assets (STEP geometry and material mapping) "
                "exist only for StructuralModel.ifc. No conversion is fabricated for "
                "other files."
            ),
            "verified_reference_match": False,
            "model_sha256": sha,
            "verified_sha256": expected,
        }

    missing = []
    if not config.VERIFIED_STEP.is_file():
        missing.append(str(config.VERIFIED_STEP))
    if not config.IFC_WORKFLOW_SCRIPT.is_file():
        missing.append(str(config.IFC_WORKFLOW_SCRIPT))
    if not config.IFC_DIAGNOSTIC_GM.is_file():
        missing.append(str(config.IFC_DIAGNOSTIC_GM))
    if missing:
        return {
            "available": False,
            "reason": "Verified conversion assets are missing: " + ", ".join(missing),
            "verified_reference_match": True,
            "missing_assets": missing,
        }

    return {
        "available": True,
        "reason": (
            "The uploaded IFC matches the verified reference byte-for-byte. The "
            "verified STEP geometry and material-group mapping will be used."
        ),
        "verified_reference_match": True,
        "step_file": str(config.VERIFIED_STEP),
        "mapping_level": "material-group-level",
        "element_level_mapping": False,
    }


def require_conversion(record: Optional[dict]) -> dict:
    status = conversion_status(record)
    if not status.get("available"):
        raise ConversionUnavailable(status.get("reason", "Conversion unavailable."), status)
    return status
