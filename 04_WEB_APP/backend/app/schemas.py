"""Request/response schemas for the web API."""

from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, Field


class CreateJobRequest(BaseModel):
    analysis_model_id: str = Field(..., min_length=1, max_length=80)
    ground_motion_id: str = Field(..., min_length=1, max_length=80)
    ifc_model_id: Optional[str] = Field(
        default=None,
        max_length=80,
        description=(
            "Optional uploaded IFC used for provenance / IFC-derived analysis. "
            "The benchmark job does not use the uploaded IFC geometry."
        ),
    )


class CreateSampleRequest(BaseModel):
    pass
