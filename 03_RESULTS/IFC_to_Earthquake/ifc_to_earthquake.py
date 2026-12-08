"""Experimental IFC-to-OpenSees earthquake preparation workflow.

This module is deliberately separate from OpenBIMtoFEM. It reuses the generated
STEP geometry and the installed gmsh2opensees helpers, but it does not modify
the original OpenBIMtoFEM repository.

The workflow is intentionally conservative:

* IFC GlobalIds are preserved in an audit table.
* Analytical elements are mapped to material physical groups; because the
  original STEP writer labels solids by material, the map to GlobalIds is
  group-level, not one-to-one.
* Missing engineering data is reported and is not silently assigned.
* Dynamic analysis requires a documented acceleration file and an explicit
  damping choice in the configuration.
"""

import argparse
import csv
import json
import math
import os
import re
import shutil
import sys
import tempfile
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
BASE = HERE.parent.parent
OPENBIM_RESULTS = BASE / "02_RESULTS" / "OpenBIMtoFEM"

if str(OPENBIM_RESULTS) not in sys.path:
    sys.path.insert(0, str(OPENBIM_RESULTS))

import gmsh  # noqa: E402
import ifcopenshell  # noqa: E402
import gmsh2opensees as g2o  # noqa: E402
import openseespy.opensees as ops  # noqa: E402


METHOD_NOTE = (
    "Experimental workflow. Material-group-level IFC mapping only. "
    "No reinforcement, section, connection or damping properties are inferred."
)


# ---------------------------------------------------------------------------
# IFC audit
# ---------------------------------------------------------------------------

def _material_name_from_element(element):
    """Return the material name attached directly or through an IFC type."""
    name = None

    for rel in getattr(element, "HasAssociations", []) or []:
        relating = getattr(rel, "RelatingMaterial", None)
        if relating is None:
            continue
        if hasattr(relating, "Name"):
            name = relating.Name
        elif relating.is_a() == "IfcMaterialLayerSet":
            for layer in relating.MaterialLayers:
                if layer.Material and layer.Material.Name:
                    name = layer.Material.Name
        elif relating.is_a() == "IfcMaterialProfileSet":
            for profile in getattr(relating, "MaterialProfiles", []) or []:
                if profile.Material and profile.Material.Name:
                    name = profile.Material.Name
        if name:
            return name

    for typed in getattr(element, "IsTypedBy", []) or []:
        element_type = getattr(typed, "RelatingType", None)
        if element_type is None:
            continue
        for rel in getattr(element_type, "HasAssociations", []) or []:
            relating = getattr(rel, "RelatingMaterial", None)
            if relating is None:
                continue
            if relating.is_a() == "IfcMaterialLayerSet":
                for layer in relating.MaterialLayers:
                    if layer.Material and layer.Material.Name:
                        return layer.Material.Name
            elif relating.is_a() == "IfcMaterialProfileSet":
                for profile in getattr(relating, "MaterialProfiles", []) or []:
                    if profile.Material and profile.Material.Name:
                        return profile.Material.Name

    return name


def _storey_for_element(ifc_file, element):
    for rel in getattr(element, "ContainedInStructure", []) or []:
        structure = getattr(rel, "RelatingStructure", None)
        if structure is not None and structure.is_a() == "IfcBuildingStorey":
            return structure
    return None


def _pset_properties(pset):
    """Extract name/value pairs from an IfcPropertySet using IFC tuple form."""
    pairs = {}
    try:
        property_tuples = [item for item in pset if isinstance(item, tuple)]
        if not property_tuples:
            return pairs
        for prop in property_tuples[0]:
            try:
                name = prop[0]
                value = prop[2][0]
            except Exception:
                continue
            pairs[name] = value
    except Exception:
        return pairs
    return pairs


def extract_materials(ifc_file):
    """Extract unique material dictionaries compatible with OpenBIMtoFEM."""
    unique = []
    seen = set()

    for material in ifc_file.by_type("IfcMaterial"):
        properties = {}
        for pset in getattr(material, "HasProperties", []) or []:
            if pset.Name not in ("Pset_MaterialCommon", "Pset_MaterialMechanical"):
                continue
            properties.update(_pset_properties(pset))

        required = ("YoungModulus", "MassDensity", "PoissonRatio")
        if not all(key in properties for key in required):
            continue

        data = {
            "MaterialName": material.Name,
            "YoungModulus": float(properties["YoungModulus"]),
            "MassDensity": float(properties["MassDensity"]),
            "PoissonRatio": float(properties["PoissonRatio"]),
        }
        if "CompressiveStrength" in properties:
            data["CompressiveStrength"] = float(properties["CompressiveStrength"])

        key = json.dumps(data, sort_keys=True)
        if key not in seen:
            seen.add(key)
            unique.append(data)

    return unique


def audit_ifc(ifc_path, out_dir):
    """Write IFC element and material audit tables."""
    out_dir.mkdir(parents=True, exist_ok=True)
    ifc_file = ifcopenshell.open(str(ifc_path))

    elements = ifc_file.by_type("IfcElement")
    materials = extract_materials(ifc_file)
    material_names = [item["MaterialName"] for item in materials]

    storeys = ifc_file.by_type("IfcBuildingStorey")
    storey_map = {}
    for storey in storeys:
        elevation = getattr(storey, "Elevation", None)
        storey_map[storey.Name] = float(elevation) if elevation is not None else None

    element_rows = []
    skipped_openings = 0
    missing_global_id = 0
    missing_material = 0
    no_representation = 0

    for element in elements:
        if element.is_a("IfcOpeningElement"):
            skipped_openings += 1
            continue

        global_id = getattr(element, "GlobalId", None)
        if not global_id:
            missing_global_id += 1

        material = _material_name_from_element(element)
        if not material:
            missing_material += 1

        storey = _storey_for_element(ifc_file, element)
        storey_name = storey.Name if storey is not None else ""
        elevation = storey_map.get(storey_name)

        if getattr(element, "Representation", None) is None:
            no_representation += 1

        element_rows.append({
            "GlobalId": global_id or "",
            "IfcClass": element.is_a(),
            "Name": getattr(element, "Name", "") or "",
            "ObjectType": getattr(element, "ObjectType", "") or "",
            "MaterialName": material or "",
            "MaterialInmeshableGroup": material in material_names,
            "Storey": storey_name,
            "StoreyElevation_mm": "" if elevation is None else elevation,
            "HasRepresentation": getattr(element, "Representation", None) is not None,
        })

    element_csv = out_dir / "ifc_elements.csv"
    with element_csv.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(element_rows[0].keys()))
        writer.writeheader()
        writer.writerows(element_rows)

    material_csv = out_dir / "ifc_materials.csv"
    with material_csv.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=[
            "MaterialName", "YoungModulus_Pa", "MassDensity_kg_m3",
            "PoissonRatio", "CompressiveStrength_Pa",
        ])
        writer.writeheader()
        for item in materials:
            writer.writerow({
                "MaterialName": item["MaterialName"],
                "YoungModulus_Pa": item["YoungModulus"],
                "MassDensity_kg_m3": item["MassDensity"],
                "PoissonRatio": item["PoissonRatio"],
                "CompressiveStrength_Pa": item.get("CompressiveStrength", ""),
            })

    class_counts = {}
    for row in element_rows:
        class_counts[row["IfcClass"]] = class_counts.get(row["IfcClass"], 0) + 1

    unusual_densities = [
        {"MaterialName": item["MaterialName"], "MassDensity_kg_m3": item["MassDensity"]}
        for item in materials
        if item["MassDensity"] > 3000.0 or item["MassDensity"] < 100.0
    ]

    audit = {
        "method_note": METHOD_NOTE,
        "ifc_file": str(ifc_path),
        "ifc_element_count": len(elements),
        "skipped_opening_count": skipped_openings,
        "structured_element_count": len(element_rows),
        "missing_global_id_count": missing_global_id,
        "missing_material_count": missing_material,
        "no_representation_count": no_representation,
        "class_counts": class_counts,
        "storeys": storey_map,
        "materials": materials,
        "unusual_density_flags": unusual_densities,
        "missing_engineering_data": [
            "reinforcement geometry and constitutive behaviour",
            "beam/column section properties and fibre sections",
            "connection and joint stiffness",
            "diaphragm definition",
            "damping model and damping ratios",
            "explicit floor mass representation",
            "verification that doors/windows should be structural solids",
        ],
        "step_label_limitation": (
            "The supplied STEP writer labels solids by material name, not by IFc GlobalId. "
            "Analytical elements can therefore be mapped to material groups and candidate "
            "GlobalIds, but not one-to-one to a single IFC element without regenerating "
            "the STEP file with GlobalId labels."
        ),
    }

    audit_path = out_dir / "ifc_audit.json"
    audit_path.write_text(json.dumps(audit, indent=2), encoding="utf-8")
    return audit, element_rows, materials


# ---------------------------------------------------------------------------
# Ground motion and configuration
# ---------------------------------------------------------------------------

def resolve_input_path(value):
    """Resolve a config path relative to the package or workspace root."""
    path = Path(value)
    if path.is_absolute():
        return path
    for root in (HERE, BASE):
        candidate = (root / path).resolve()
        if candidate.exists():
            return candidate
    return (HERE / path).resolve()


def load_config(config_path):
    config = json.loads(Path(config_path).read_text(encoding="utf-8"))

    required = [
        "ifc_file", "step_file", "ground_motion_file", "ground_motion_units",
        "ground_motion_dt_s", "ground_motion_factor", "excitation_direction",
        "nsteps", "time_step_s", "damping", "solver", "algorithm",
        "test", "newmark", "recorders", "mesh",
    ]
    missing = [key for key in required if key not in config]
    if missing:
        raise ValueError("Missing configuration keys: " + ", ".join(missing))

    if config["excitation_direction"] not in (1, 2, 3):
        raise ValueError("excitation_direction must be 1, 2 or 3")

    damping = config["damping"]
    if damping.get("model") not in ("none", "rayleigh"):
        raise ValueError("damping.model must be 'none' or 'rayleigh'")

    if damping["model"] == "rayleigh" and "alphaM" not in damping:
        raise ValueError("Rayleigh damping requires alphaM and at least one beta term")

    return config


def validate_ground_motion(path, expected_dt, tolerance=1e-6):
    data = np.loadtxt(str(path))
    if data.ndim != 2 or data.shape[1] != 2:
        raise ValueError("Ground motion file must have exactly two columns: time acceleration")

    time = data[:, 0]
    accel = data[:, 1]
    if len(time) < 2:
        raise ValueError("Ground motion file must contain at least two rows")

    deltas = np.diff(time)
    if np.any(deltas <= 0):
        raise ValueError("Ground motion time column must be strictly increasing")

    max_dt_error = float(np.max(np.abs(deltas - expected_dt)))
    if max_dt_error > tolerance:
        raise ValueError(
            "Ground motion dt does not match configuration: max error {0}".format(max_dt_error)
        )

    return {
        "rows": int(len(time)),
        "first_time": float(time[0]),
        "last_time": float(time[-1]),
        "dt_s": float(expected_dt),
        "max_dt_error_s": max_dt_error,
        "peak_acceleration": float(np.max(np.abs(accel))),
    }


# ---------------------------------------------------------------------------
# Gmsh mesh preparation
# ---------------------------------------------------------------------------

def prepare_gmsh_model(step_path, materials, mesh_config):
    gmsh.initialize()
    gmsh.option.setNumber("General.Terminal", 0)
    gmsh.option.setNumber("Mesh.MeshSizeMax", float(mesh_config["mesh_size_max"]))
    gmsh.option.setNumber("Mesh.AngleToleranceFacetOverlap", 0.001)
    gmsh.model.add("IFCearthquake")

    gmsh.open(str(step_path))
    gmsh.model.occ.fragment(gmsh.model.occ.getEntities(3), [])
    gmsh.model.occ.synchronize()

    volumes = gmsh.model.getEntities(3)
    volume_names = {
        tag: gmsh.model.getEntityName(3, tag) for _dim, tag in volumes
    }

    material_groups = {}
    for material in materials:
        name = material["MaterialName"]
        tags = [tag for tag, entity_name in volume_names.items() if name in entity_name]
        if not tags:
            raise RuntimeError("No STEP volumes found for material group: " + name)
        material_groups[name] = gmsh.model.addPhysicalGroup(3, tags, name=name)

    footing_tags = [
        tag for tag, entity_name in volume_names.items() if "Footing" in entity_name
    ]
    if not footing_tags:
        raise RuntimeError("No footing volumes found for Fix group creation")

    boundary = gmsh.model.getBoundary(
        [(3, tag) for tag in footing_tags], oriented=True, recursive=False
    )
    negative = [abs(tag) for _dim, tag in boundary if tag < 0]
    to_fix = []
    for surface in negative:
        normal = gmsh.model.getNormal(surface, [1, 0, 0, 1])
        if normal[2] == -1 and normal[5] == -1:
            to_fix.append(surface)

    if not to_fix:
        raise RuntimeError("No downward-normal footing surfaces found for Fix group")

    fix_group = gmsh.model.addPhysicalGroup(2, to_fix, name="Fix")
    gmsh.model.mesh.generate(3)
    gmsh.model.mesh.remove_duplicate_nodes()

    node_tags, coordinates, _ = gmsh.model.mesh.getNodes()
    coord_map = {}
    for index, tag in enumerate(node_tags):
        base = index * 3
        coord_map[int(tag)] = (
            float(coordinates[base]),
            float(coordinates[base + 1]),
            float(coordinates[base + 2]),
        )

    return {
        "material_groups": material_groups,
        "fix_group": fix_group,
        "fix_surfaces": to_fix,
        "node_coordinates": coord_map,
        "node_count": len(node_tags),
    }


# ---------------------------------------------------------------------------
# OpenSees model and transient analysis
# ---------------------------------------------------------------------------

def _flatten_node_groups(node_groups):
    return sorted({int(node) for group in node_groups for node in group})


def build_opensees_model(materials, mesh_info):
    ops.wipe()
    ops.model("basicBuilder", "-ndm", 3, "-ndf", 3)

    g = 9810.0  # mm/s^2, ton-mm-s system
    all_element_tags = []
    element_to_material = {}
    element_nodes = {}

    for tag, material in enumerate(materials, start=1):
        name = material["MaterialName"]
        young_modulus = float(material["YoungModulus"]) * 1e-6
        density = float(material["MassDensity"]) * 1e-12
        poisson = float(material["PoissonRatio"])

        ops.nDMaterial("ElasticIsotropic", tag, young_modulus, poisson, density)

        element_tags, node_groups, _element_name, _nnodes = (
            g2o.get_elements_and_nodes_in_physical_group(name, gmsh.model)
        )
        for node_group in node_groups:
            g2o.add_nodes_to_ops(node_group, gmsh.model, True)

        for element_tag, nodes in zip(element_tags, node_groups):
            element_node_tags = [int(n) for n in nodes]
            ops.element(
                "FourNodeTetrahedron", int(element_tag), *element_node_tags,
                tag, 0, 0, density * g,
            )
            element_to_material[int(element_tag)] = name
            element_nodes[int(element_tag)] = element_node_tags

        all_element_tags.extend([int(tag_value) for tag_value in element_tags])

    _fix_elements, fix_node_groups, _fix_name, _fix_nnodes = (
        g2o.get_elements_and_nodes_in_physical_group("Fix", gmsh.model)
    )
    for node_group in fix_node_groups:
        g2o.add_nodes_to_ops(node_group, gmsh.model, True)
    fixed_nodes = _flatten_node_groups(fix_node_groups)
    g2o.fix_nodes(fix_node_groups, "XYZ")

    return {
        "all_element_tags": sorted(set(all_element_tags)),
        "element_to_material": element_to_material,
        "element_nodes": element_nodes,
        "fixed_nodes": fixed_nodes,
        "node_tags": [int(tag) for tag in ops.getNodeTags()],
    }


def configure_dynamic_analysis(config, ground_motion_path, model_info):
    constraints = config.get("constraints", "Plain")
    numberer = config.get("numberer", "Plain")

    ops.constraints(constraints)
    ops.numberer(numberer)
    ops.system(config["solver"])

    damping = config["damping"]
    if damping["model"] == "rayleigh":
        args = [float(damping["alphaM"])]
        for key in ("betaKcurr", "betaKinit", "betaKcomm"):
            if key in damping:
                args.append(float(damping[key]))
        ops.rayleigh(*args)

    test = config["test"]
    ops.test(test["type"], float(test["tolerance"]), int(test["max_iterations"]))

    algorithm = config["algorithm"]
    if isinstance(algorithm, dict):
        ops.algorithm(algorithm["type"], *algorithm.get("args", []))
    else:
        ops.algorithm(algorithm)

    newmark = config["newmark"]
    ops.integrator("Newmark", float(newmark["gamma"]), float(newmark["beta"]))
    ops.analysis("Transient")

    ts_tag = 100
    pattern_tag = 1
    ops.timeSeries(
        "Path",
        ts_tag,
        "-dt",
        float(config["ground_motion_dt_s"]),
        "-filePath",
        str(ground_motion_path),
        "-factor",
        float(config["ground_motion_factor"]),
    )
    ops.pattern(
        "UniformExcitation",
        pattern_tag,
        int(config["excitation_direction"]),
        "-accel",
        ts_tag,
    )

    return {"time_series_tag": ts_tag, "pattern_tag": pattern_tag}


def add_recorders(config, out_dir, model_info):
    node_tags = model_info["node_tags"]
    element_tags = model_info["all_element_tags"]
    fixed_nodes = model_info["fixed_nodes"]

    selected_nodes = node_tags[: int(config["recorders"]["node_count"])]
    selected_elements = element_tags[: int(config["recorders"]["element_count"])]
    selected_fixed = fixed_nodes[: int(config["recorders"]["reaction_node_count"])]

    paths = {
        "displacement": out_dir / "node_displacement.out",
        "acceleration": out_dir / "node_acceleration.out",
        "stress": out_dir / "element_stress.out",
        "strain": out_dir / "element_strain.out",
        "reaction": out_dir / "base_reaction.out",
    }

    # OpenSees recorder paths have the same space-token issue as PathSeries on
    # this Windows build. Write to a space-free temp folder, then copy back.
    runtime_dir = Path(tempfile.gettempdir()) / "ifc_to_earthquake_recorders"
    runtime_dir.mkdir(parents=True, exist_ok=True)
    runtime_paths = {
        key: runtime_dir / path.name for key, path in paths.items()
    }
    for path in list(paths.values()) + list(runtime_paths.values()):
        if path.exists():
            path.unlink()

    if selected_nodes:
        ops.recorder(
            "Node", "-file", str(runtime_paths["displacement"]), "-time",
            "-node", *selected_nodes, "-dof", 1, 2, 3, "disp",
        )
        ops.recorder(
            "Node", "-file", str(runtime_paths["acceleration"]), "-time",
            "-node", *selected_nodes, "-dof", 1, 2, 3, "accel",
        )

    if selected_elements:
        ops.recorder(
            "Element", "-file", str(runtime_paths["stress"]), "-time",
            "-ele", *selected_elements, "stresses",
        )
        ops.recorder(
            "Element", "-file", str(runtime_paths["strain"]), "-time",
            "-ele", *selected_elements, "strains",
        )

    if selected_fixed:
        ops.recorder(
            "Node", "-file", str(runtime_paths["reaction"]), "-time",
            "-node", *selected_fixed, "-dof", 1, 2, 3, "reaction",
        )

    mapping = {
        "recorded_nodes": selected_nodes,
        "recorded_elements": selected_elements,
        "recorded_reaction_nodes": selected_fixed,
        "paths": {key: str(value) for key, value in paths.items()},
        "runtime_paths": {key: str(value) for key, value in runtime_paths.items()},
    }
    return mapping


def finalize_recorders(recorder_info):
    """Copy flushed OpenSees recorder files from temp paths to the output folder."""
    copied = {}
    for key, final_value in recorder_info["paths"].items():
        final_path = Path(final_value)
        runtime_path = Path(recorder_info["runtime_paths"][key])
        if runtime_path.is_file():
            shutil.copyfile(str(runtime_path), str(final_path))
            copied[key] = {
                "path": str(final_path),
                "bytes": int(final_path.stat().st_size),
            }
        else:
            if final_path.exists():
                final_path.unlink()
            copied[key] = {
                "path": str(final_path),
                "bytes": 0,
                "missing": True,
            }
    return copied


def _safe_float(value):
    try:
        return float(value)
    except Exception:
        return None


def collect_step_response(model_info, mesh_info, storeys, step, dt, direction):
    """Sample the OpenSees state immediately after a successful analysis step."""
    time_value = _safe_float(ops.getTime())
    if time_value is None:
        time_value = float(step) * float(dt)

    node_tags = model_info["node_tags"]
    sample_nodes = node_tags[: min(25, len(node_tags))]
    max_disp = 0.0
    max_accel = 0.0
    for node in sample_nodes:
        disp = np.array([_safe_float(value) or 0.0 for value in ops.nodeDisp(node)])
        accel = np.array([_safe_float(value) or 0.0 for value in ops.nodeAccel(node)])
        max_disp = max(max_disp, float(np.max(np.abs(disp))))
        max_accel = max(max_accel, float(np.max(np.abs(accel))))

    ops.reactions()
    base_shear = 0.0
    for node in model_info["fixed_nodes"]:
        base_shear += _safe_float(ops.nodeReaction(node, direction)) or 0.0

    drift_rows = []
    tolerance = 500.0
    node_coordinates = mesh_info["node_coordinates"]
    elevations = sorted(
        [(name, value) for name, value in storeys.items() if value is not None],
        key=lambda item: item[1],
    )
    for index in range(len(elevations) - 1):
        lower_name, lower_z = elevations[index]
        upper_name, upper_z = elevations[index + 1]
        lower_nodes = [
            node for node in node_tags
            if node in node_coordinates and abs(node_coordinates[node][2] - lower_z) <= tolerance
        ]
        upper_nodes = [
            node for node in node_tags
            if node in node_coordinates and abs(node_coordinates[node][2] - upper_z) <= tolerance
        ]
        lower_disp = [
            _safe_float(ops.nodeDisp(node, direction)) or 0.0
            for node in lower_nodes[:100]
        ]
        upper_disp = [
            _safe_float(ops.nodeDisp(node, direction)) or 0.0
            for node in upper_nodes[:100]
        ]
        if lower_disp and upper_disp:
            lower_avg = float(np.mean(lower_disp))
            upper_avg = float(np.mean(upper_disp))
            height = upper_z - lower_z
            drift_rows.append([
                lower_name, upper_name, float(height), lower_avg, upper_avg,
                (upper_avg - lower_avg) / height,
            ])

    return {
        "step": int(step),
        "time_s": float(time_value),
        "max_displacement": max_disp,
        "max_acceleration": max_accel,
        "base_shear": base_shear,
        "drift_rows": drift_rows,
    }


def write_time_histories(out_dir, snapshots, direction):
    """Write true per-step scalar histories from collected snapshots."""
    disp_rows = [
        [item["step"], item["time_s"], item["max_displacement"]]
        for item in snapshots
    ]
    accel_rows = [
        [item["step"], item["time_s"], item["max_acceleration"]]
        for item in snapshots
    ]
    shear_rows = [
        [item["step"], item["time_s"], item["base_shear"]]
        for item in snapshots
    ]
    drift_rows = []
    for item in snapshots:
        for drift in item["drift_rows"]:
            drift_rows.append([item["step"], item["time_s"], *drift])

    for name, rows in (
        ("max_displacement_time_history.csv", disp_rows),
        ("max_acceleration_time_history.csv", accel_rows),
        ("base_shear_time_history.csv", shear_rows),
    ):
        with (out_dir / name).open("w", newline="", encoding="utf-8") as handle:
            writer = csv.writer(handle)
            writer.writerow(["step", "time_s", "value"])
            writer.writerows(rows)

    with (out_dir / "storey_drift_estimate.csv").open(
        "w", newline="", encoding="utf-8"
    ) as handle:
        writer = csv.writer(handle)
        writer.writerow([
            "step", "time_s", "lower_storey", "upper_storey", "height_mm",
            "lower_avg_disp_selected_direction_mm",
            "upper_avg_disp_selected_direction_mm",
            "drift_ratio_selected_direction",
        ])
        writer.writerows(drift_rows)

    return {
        "max_displacement_sample_mm": max(
            [item["max_displacement"] for item in snapshots], default=0.0
        ),
        "max_acceleration_sample_mm_s2": max(
            [item["max_acceleration"] for item in snapshots], default=0.0
        ),
        "max_base_shear": max([item["base_shear"] for item in snapshots], default=0.0),
        "storey_drift_method": (
            "Direction {0}; geometric z-binning within 500 mm of IFC storey "
            "elevations; average displacement of up to 100 nodes per level; "
            "recorded after each successful analysis step.".format(direction)
        ),
    }


def write_mapping_tables(out_dir, model_info, element_rows, materials):
    material_to_gids = {}
    for row in element_rows:
        material_to_gids.setdefault(row["MaterialName"], []).append(row["GlobalId"])

    candidate_path = out_dir / "ifc_global_id_candidates.csv"
    with candidate_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["MaterialGroup", "CandidateGlobalIdCount", "CandidateGlobalIds"])
        for group in sorted(material_to_gids):
            gids = material_to_gids[group]
            writer.writerow([group, len(gids), " ".join(gids)])

    element_map_path = out_dir / "element_to_ifc_map.csv"
    with element_map_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["OpenSeesElementTag", "MaterialGroup", "CandidateGlobalIdCount"])
        for tag in model_info["all_element_tags"]:
            material = model_info["element_to_material"].get(tag, "")
            writer.writerow([tag, material, len(material_to_gids.get(material, []))])

    node_to_groups = {}
    for tag in model_info["all_element_tags"]:
        material = model_info["element_to_material"].get(tag, "")
        for node in model_info["element_nodes"].get(tag, []):
            node_to_groups.setdefault(node, set()).add(material)

    node_map_path = out_dir / "node_to_ifc_material_map.csv"
    with node_map_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow([
            "OpenSeesNodeTag", "MaterialGroups", "GeneratedMeshEntity",
            "CandidateGlobalIdCount",
        ])
        for node in model_info["node_tags"]:
            groups = sorted(node_to_groups.get(node, set()))
            count = sum(len(material_to_gids.get(group, [])) for group in groups)
            writer.writerow([node, " ".join(groups), "yes", count])

    return {
        "global_id_candidates": str(candidate_path),
        "element_map": str(element_map_path),
        "node_map": str(node_map_path),
        "mapping_level": "material-group-level",
    }


def run_workflow(config_path, out_dir, mesh_override=None, nsteps_override=None):
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    config = load_config(config_path)
    if mesh_override is not None:
        config["mesh"]["mesh_size_max"] = float(mesh_override)
    if nsteps_override is not None:
        config["nsteps"] = int(nsteps_override)

    ground_motion_path = resolve_input_path(config["ground_motion_file"])
    if not ground_motion_path.is_file():
        raise FileNotFoundError(str(ground_motion_path))

    gm_info = validate_ground_motion(
        ground_motion_path, float(config["ground_motion_dt_s"])
    )
    gm_info["path"] = str(ground_motion_path)

    # OpenSees Tcl parsing strips spaces from a single filePath token on this
    # Windows build. Copy the validated record to a space-free runtime path.
    runtime_gm_dir = Path(tempfile.gettempdir()) / "ifc_to_earthquake_gm"
    runtime_gm_dir.mkdir(parents=True, exist_ok=True)
    runtime_gm_path = runtime_gm_dir / "acceleration.txt"
    shutil.copyfile(str(ground_motion_path), str(runtime_gm_path))
    gm_info["runtime_path"] = str(runtime_gm_path)
    gm_info["runtime_path_reason"] = "Space-free path required by OpenSees PathSeries parser"

    ifc_path = resolve_input_path(config["ifc_file"])
    step_path = resolve_input_path(config["step_file"])

    audit, element_rows, materials = audit_ifc(ifc_path, out_dir)
    mesh_info = prepare_gmsh_model(step_path, materials, config["mesh"])
    model_info = build_opensees_model(materials, mesh_info)

    pattern_info = configure_dynamic_analysis(config, runtime_gm_path, model_info)
    pattern_info["ground_motion_path_original"] = str(ground_motion_path)
    pattern_info["ground_motion_path_runtime"] = str(runtime_gm_path)
    recorder_info = add_recorders(config, out_dir, model_info)

    nsteps = int(config["nsteps"])
    dt = float(config["time_step_s"])
    direction = int(config["excitation_direction"])
    convergence = []
    snapshots = []
    completed = 0

    for step in range(nsteps):
        result = ops.analyze(1, dt)
        convergence.append({"step": step + 1, "result": int(result)})
        if int(result) != 0:
            break
        completed += 1
        snapshots.append(
            collect_step_response(
                model_info, mesh_info, audit["storeys"],
                completed, dt, direction,
            )
        )

    results = write_time_histories(out_dir, snapshots, direction)
    mapping = write_mapping_tables(out_dir, model_info, element_rows, materials)

    # Close recorder files before copying them out of the temp folder.
    ops.wipe()
    recorder_copy = finalize_recorders(recorder_info)

    summary = {
        "status": "completed" if completed == nsteps else "partial_or_failed",
        "method_note": METHOD_NOTE,
        "config": config,
        "ground_motion": gm_info,
        "mesh": {
            "mesh_size_max": config["mesh"]["mesh_size_max"],
            "node_count": mesh_info["node_count"],
            "fix_surface_count": len(mesh_info["fix_surfaces"]),
        },
        "model": {
            "element_count": len(model_info["all_element_tags"]),
            "node_count": len(model_info["node_tags"]),
            "fixed_node_count": len(model_info["fixed_nodes"]),
        },
        "dynamic_setup": {
            **pattern_info,
            "integrator": "Newmark {0} {1}".format(
                config["newmark"]["gamma"], config["newmark"]["beta"]
            ),
            "solver": config["solver"],
            "algorithm": config["algorithm"],
            "test": config["test"],
            "damping": config["damping"],
            "excitation_direction": config["excitation_direction"],
        },
        "recorders": {**recorder_info, "copied_files": recorder_copy},
        "mapping": mapping,
        "convergence": {
            "requested_steps": nsteps,
            "completed_steps": completed,
            "failures": [item for item in convergence if item["result"] != 0],
        },
        "results": results,
        "limitations": [
            "IFC-derived dynamic results are not comparable with Example 4.",
            "The model uses linear-elastic FourNodeTetrahedron solids only.",
            "No reinforcement, section, connection, diaphragm or damping properties were inferred from IFC.",
            "Mapping is material-group-level because the supplied STEP labels use material names.",
            "Damping setting is taken from the configuration, not from the IFC.",
        ],
    }

    summary_path = out_dir / "dynamic_summary.json"
    summary_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")

    gmsh.finalize()
    return summary


# ---------------------------------------------------------------------------
# Example 4 procedure validation
# ---------------------------------------------------------------------------

def validate_example4(example4_dir, out_dir):
    example4_dir = Path(example4_dir)
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    tcl_path = example4_dir / "Example4_Frame3D_DDM.tcl"
    text = tcl_path.read_text(encoding="utf-8", errors="replace")

    checks = {
        "path_time_series": bool(re.search(r"timeSeries\s+Path", text)),
        "uniform_excitation": bool(re.search(r"pattern\s+UniformExcitation", text)),
        "newmark": bool(re.search(r"integrator\s+Newmark", text)),
        "transient_analysis": bool(re.search(r"analysis\s+Transient", text)),
        "analyze_calls": len(re.findall(r"analyze\s+\d+", text)),
        "tabas_files": (example4_dir / "tabasfn.txt").is_file()
        and (example4_dir / "tabasfp.txt").is_file(),
        "node_output": (example4_dir / "node.out").is_file(),
        "console_log": (example4_dir / "Example4_DDM_console_run4.log").is_file(),
    }

    console = ""
    console_path = example4_dir / "Example4_DDM_console_run4.log"
    if console_path.is_file():
        try:
            console = console_path.read_text(encoding="utf-16", errors="replace")
        except UnicodeError:
            console = console_path.read_text(encoding="utf-8", errors="replace")
    checks["console_execution_time"] = "Execution time" in console

    node_rows = 0
    node_path = example4_dir / "node.out"
    if node_path.is_file():
        with node_path.open("r", encoding="utf-8", errors="replace") as handle:
            node_rows = sum(1 for _ in handle)
    checks["node_output_rows"] = node_rows

    result = {
        "purpose": (
            "Confirms that the dynamic procedure used by the experimental module "
            "follows the validated Example 4 pattern. It does not compare numerical "
            "responses between the RC frame and the IFC masonry/timber aggregate."
        ),
        "checks": checks,
        "passed": all([
            checks["path_time_series"],
            checks["uniform_excitation"],
            checks["newmark"],
            checks["transient_analysis"],
            checks["analyze_calls"] > 0,
            checks["tabas_files"],
            checks["node_output"],
            checks["console_execution_time"],
            checks["node_output_rows"] == 2503,
        ]),
    }

    path = out_dir / "example4_procedure_validation.json"
    path.write_text(json.dumps(result, indent=2), encoding="utf-8")
    return result


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    subparsers = parser.add_subparsers(dest="command")

    audit_parser = subparsers.add_parser("audit")
    audit_parser.add_argument("--ifc", default=str(HERE.parent.parent / "02_RESULTS" / "OpenBIMtoFEM" / "StructuralModel.ifc"))
    audit_parser.add_argument("--out", default=str(HERE))

    run_parser = subparsers.add_parser("run")
    run_parser.add_argument("--config", default=str(HERE / "experimental_config.json"))
    run_parser.add_argument("--out", default=str(HERE / "outputs"))
    run_parser.add_argument("--mesh-size-max", type=float, default=None)
    run_parser.add_argument("--nsteps", type=int, default=None)

    validate_parser = subparsers.add_parser("validate-example4")
    validate_parser.add_argument("--example4", default=str(HERE.parent.parent / "01_RESULTS" / "Example4"))
    validate_parser.add_argument("--out", default=str(HERE / "validation"))

    args = parser.parse_args()

    if args.command == "audit":
        audit, _rows, _materials = audit_ifc(Path(args.ifc), Path(args.out))
        print(json.dumps({
            "structured_element_count": audit["structured_element_count"],
            "material_count": len(audit["materials"]),
            "unusual_density_flags": audit["unusual_density_flags"],
        }, indent=2))
        return

    if args.command == "run":
        summary = run_workflow(args.config, args.out, args.mesh_size_max, args.nsteps)
        print(json.dumps({
            "status": summary["status"],
            "completed_steps": summary["convergence"]["completed_steps"],
            "requested_steps": summary["convergence"]["requested_steps"],
            "node_count": summary["model"]["node_count"],
            "element_count": summary["model"]["element_count"],
            "summary_path": str(Path(args.out) / "dynamic_summary.json"),
        }, indent=2))
        return

    if args.command == "validate-example4":
        result = validate_example4(args.example4, args.out)
        print(json.dumps(result, indent=2))
        return

    parser.print_help()


if __name__ == "__main__":
    main()
