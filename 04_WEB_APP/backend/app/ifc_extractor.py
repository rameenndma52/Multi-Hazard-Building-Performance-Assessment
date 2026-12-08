"""IFC property extraction — a separate, read-only module.

This module uses ifcopenshell only.  It never computes engineering results and
never fills missing engineering properties with assumed values.  Everything it
cannot find in the IFC is reported as missing data.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List, Optional

import ifcopenshell
import ifcopenshell.util.element as ifc_element
import ifcopenshell.util.unit as ifc_unit


class IfcExtractionError(RuntimeError):
    """Raised when the uploaded file cannot be parsed as IFC."""


def _text(value: Any) -> str:
    if value is None:
        return ""
    try:
        return str(value)
    except Exception:  # pragma: no cover - defensive
        return ""


def _json_value(value: Any) -> Any:
    if value is None or isinstance(value, (bool, int, float, str)):
        return value
    if isinstance(value, (list, tuple)):
        return [_json_value(item) for item in value]
    if isinstance(value, dict):
        return {str(key): _json_value(item) for key, item in value.items()}
    return _text(value)


def _get_psets(element: Any) -> Dict[str, Dict[str, Any]]:
    try:
        psets = ifc_element.get_psets(element)
    except Exception:
        return {}
    result = {}
    for name, values in (psets or {}).items():
        if isinstance(values, dict):
            result[_text(name)] = {_text(key): _json_value(val) for key, val in values.items()}
    return result


def _get_quantities(element: Any) -> Dict[str, Dict[str, Any]]:
    try:
        quantities = ifc_element.get_quantities(element)
    except Exception:
        return {}
    result = {}
    for name, values in (quantities or {}).items():
        if isinstance(values, dict):
            result[_text(name)] = {_text(key): _json_value(val) for key, val in values.items()}
    return result


def _material_name(element: Any) -> str:
    material = None
    try:
        material = ifc_element.get_material(element)
    except Exception:
        material = None

    if material is None:
        try:
            element_type = ifc_element.get_type(element)
        except Exception:
            element_type = None
        if element_type is not None:
            try:
                material = ifc_element.get_material(element_type)
            except Exception:
                material = None

    if material is None:
        return ""

    if material.is_a("IfcMaterial"):
        return _text(material.Name)

    if material.is_a("IfcMaterialLayerSetUsage"):
        material = material.ForLayerSet

    if material.is_a("IfcMaterialLayerSet"):
        names = []
        for layer in getattr(material, "MaterialLayers", []) or []:
            if layer.Material and layer.Material.Name:
                names.append(_text(layer.Material.Name))
        if names:
            return names[0]
        return _text(getattr(material, "LayerSetName", ""))

    if material.is_a("IfcMaterialProfileSet"):
        profiles = getattr(material, "MaterialProfiles", []) or []
        for profile in profiles:
            if profile.Material and profile.Material.Name:
                return _text(profile.Material.Name)
        return _text(getattr(material, "Name", ""))

    if material.is_a("IfcMaterialConstituentSet"):
        for constituent in getattr(material, "MaterialConstituents", []) or []:
            if constituent.Material and constituent.Material.Name:
                return _text(constituent.Material.Name)

    return _text(getattr(material, "Name", ""))


def _storey_for(element: Any) -> str:
    try:
        container = ifc_element.get_container(element)
    except Exception:
        return ""
    depth = 0
    while container is not None and depth < 8:
        if container.is_a("IfcBuildingStorey"):
            return _text(container.Name)
        container = getattr(container, "Decomposes", None)
        if container:
            container = container[0].RelatingObject
        else:
            container = None
        depth += 1
    return ""


def _si_length_scale(ifc_file: Any) -> Optional[float]:
    try:
        return float(ifc_unit.calculate_unit_scale(ifc_file))
    except Exception:
        return None


def _density_entries(material: Any) -> List[dict]:
    entries = []
    for pset_name, properties in _get_psets(material).items():
        for prop_name, value in properties.items():
            if "density" not in prop_name.lower():
                continue
            if isinstance(value, (int, float)):
                entries.append(
                    {
                        "property_set": pset_name,
                        "property": prop_name,
                        "value": float(value),
                    }
                )
    return entries


def _first_name(ifc_file: Any, ifc_type: str) -> str:
    try:
        items = ifc_file.by_type(ifc_type)
    except Exception:
        return ""
    if not items:
        return ""
    return _text(getattr(items[0], "Name", ""))


def extract_model_metadata(ifc_path: Path) -> dict:
    """Extract a conservative metadata summary from an IFC file."""

    try:
        ifc_file = ifcopenshell.open(str(ifc_path))
    except Exception as exc:
        raise IfcExtractionError("ifcopenshell could not parse the IFC file: %s" % exc)

    schema = _text(getattr(ifc_file, "schema", ""))
    length_scale = _si_length_scale(ifc_file)

    storey_rows = []
    for storey in ifc_file.by_type("IfcBuildingStorey"):
        elevation = getattr(storey, "Elevation", None)
        elevation_value = None
        try:
            elevation_value = float(elevation) if elevation is not None else None
        except (TypeError, ValueError):
            elevation_value = None
        storey_rows.append(
            {
                "name": _text(storey.Name),
                "global_id": _text(getattr(storey, "GlobalId", "")),
                "elevation_raw": elevation_value,
                "elevation_m": (
                    round(elevation_value * length_scale, 4)
                    if elevation_value is not None and length_scale
                    else None
                ),
            }
        )
    storey_rows.sort(key=lambda item: (item["elevation_m"] is None, item["elevation_m"] or 0.0))

    material_rows = []
    for material in ifc_file.by_type("IfcMaterial"):
        densities = _density_entries(material)
        material_rows.append(
            {
                "name": _text(material.Name),
                "global_id": _text(getattr(material, "GlobalId", "")),
                "densities": densities,
            }
        )
    material_rows.sort(key=lambda item: item["name"].lower())

    elements = []
    element_types: Dict[str, int] = {}
    missing_global_ids = 0
    spatial_count = 0
    for product in ifc_file.by_type("IfcProduct"):
        global_id = _text(getattr(product, "GlobalId", ""))
        is_spatial = product.is_a("IfcSpatialStructureElement") or product.is_a("IfcSpatialElement")
        if is_spatial:
            spatial_count += 1
            continue
        if not global_id:
            missing_global_ids += 1
            continue
        ifc_type = product.is_a()
        element_types[ifc_type] = element_types.get(ifc_type, 0) + 1
        if len(elements) < 20000:
            elements.append(
                {
                    "express_id": int(product.id()),
                    "global_id": global_id,
                    "ifc_type": ifc_type,
                    "name": _text(getattr(product, "Name", "")),
                    "object_type": _text(getattr(product, "ObjectType", "")),
                    "predefined_type": _text(getattr(product, "PredefinedType", "")),
                    "tag": _text(getattr(product, "Tag", "")),
                    "storey": _storey_for(product),
                    "material": _material_name(product),
                }
            )
    elements.sort(key=lambda item: item["express_id"])

    warnings: List[str] = []
    if missing_global_ids:
        warnings.append(
            "%d IfcProduct instances have no GlobalId and are excluded from the element index."
            % missing_global_ids
        )
    for material in material_rows:
        for density in material["densities"]:
            value = density["value"]
            if value > 30000.0:
                warnings.append(
                    "Unusual material density for '%s': %s %s = %g (no correction applied)."
                    % (material["name"], density["property_set"], density["property"], value)
                )
            elif value < 100.0:
                warnings.append(
                    "Very low material density for '%s': %s %s = %g (no correction applied)."
                    % (material["name"], density["property_set"], density["property"], value)
                )
    if not storey_rows:
        warnings.append("No IfcBuildingStorey entities were found; storey drift cannot be estimated.")
    if not material_rows:
        warnings.append("No IfcMaterial entities were found; material properties are unavailable.")

    missing_data = [
        "Damping ratio and damping model are not defined in the IFC.",
        "No ground-motion record is attached to the IFC.",
        "No reinforcement, member section, connection, or diaphragm design data is available for the IFC-derived model.",
        "Element-level IFC-to-analysis mapping is not verified; the verified workflow maps at material-group level only.",
        "No design-code acceptance criteria or performance limits are defined.",
        "No soil-structure interaction or foundation flexibility properties are defined.",
    ]
    if not storey_rows:
        missing_data.append("Storey elevations are missing, so storey drift is unavailable.")
    if not material_rows:
        missing_data.append("Material densities and moduli are missing, so the model cannot be converted.")

    global_id_sample = [
        {
            "global_id": item["global_id"],
            "ifc_type": item["ifc_type"],
            "name": item["name"],
        }
        for item in elements[:25]
    ]

    return {
        "schema": schema,
        "project_name": _first_name(ifc_file, "IfcProject"),
        "site_name": _first_name(ifc_file, "IfcSite"),
        "building_name": _first_name(ifc_file, "IfcBuilding"),
        "length_unit_scale_m": length_scale,
        "spatial_element_count": spatial_count,
        "element_count": len(elements),
        "indexed_element_count": len(elements),
        "element_types": dict(sorted(element_types.items(), key=lambda kv: (-kv[1], kv[0]))),
        "storeys": storey_rows,
        "materials": material_rows,
        "global_id_sample": global_id_sample,
        "elements": elements,
        "warnings": warnings,
        "missing_data": missing_data,
        "extraction_note": (
            "Metadata is extracted read-only from the uploaded IFC. No engineering "
            "property is inferred, corrected, or invented."
        ),
    }


def get_element_detail(ifc_path: Path, express_id: int) -> dict:
    """Return full IFC properties for a single element."""

    try:
        ifc_file = ifcopenshell.open(str(ifc_path))
    except Exception as exc:
        raise IfcExtractionError("ifcopenshell could not parse the IFC file: %s" % exc)

    try:
        element = ifc_file.by_id(int(express_id))
    except Exception:
        element = None
    if element is None:
        raise KeyError("Element %s was not found in the IFC file." % express_id)

    psets = _get_psets(element)
    quantities = _get_quantities(element)

    property_groups = [
        {
            "name": name,
            "properties": [
                {"name": prop_name, "value": prop_value}
                for prop_name, prop_value in sorted(values.items())
            ],
        }
        for name, values in sorted(psets.items())
    ]
    quantity_groups = [
        {
            "name": name,
            "properties": [
                {"name": prop_name, "value": prop_value}
                for prop_name, prop_value in sorted(values.items())
            ],
        }
        for name, values in sorted(quantities.items())
    ]

    element_type = None
    try:
        element_type = ifc_element.get_type(element)
    except Exception:
        element_type = None

    return {
        "express_id": int(element.id()),
        "global_id": _text(getattr(element, "GlobalId", "")),
        "ifc_type": element.is_a(),
        "name": _text(getattr(element, "Name", "")),
        "description": _text(getattr(element, "Description", "")),
        "object_type": _text(getattr(element, "ObjectType", "")),
        "tag": _text(getattr(element, "Tag", "")),
        "predefined_type": _text(getattr(element, "PredefinedType", "")),
        "storey": _storey_for(element),
        "material": _material_name(element),
        "type_name": _text(getattr(element_type, "Name", "")) if element_type is not None else "",
        "property_groups": property_groups,
        "quantity_groups": quantity_groups,
        "note": (
            "Properties are read directly from the IFC. Missing properties are not "
            "inferred. This element is not mapped one-to-one to analysis results."
        ),
    }
