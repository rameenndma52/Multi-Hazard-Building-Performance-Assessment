# IFC-to-OpenSees Earthquake Workflow — Design Report (Draft for Review)

Status: **design only**. No experimental earthquake module has been implemented and no Prompt 3 test conclusions are claimed. Prompt 2 reproduction must be finalized before implementation.

## 1. What the existing OpenBIMtoFEM model actually contains

### Element types extracted

`Code.py` calls `ifcopenshell.open("StructuralModel.ifc")` and `by_type('IfcElement')`. `STEPwriter()` skips only `IfcOpeningElement`; it does **not** limit extraction to structural classes.

Inspected IFC counts:

| IFC class | Count |
| --- | ---: |
| IfcOpeningElement | 543 (skipped by STEP writer) |
| IfcBeam | 284 |
| IfcWall | 154 |
| IfcDoor | 74 |
| IfcWindow | 23 |
| IfcFooting | 56 |
| IfcSlab | 41 |
| IfcColumn | 19 |
| Total IfcElement | 1,194 |

All 1,194 elements have `GlobalId`. Five `IfcBuildingStorey` objects exist: Level 1 (0 mm), Level 2 (4000 mm), Level 3 (8000 mm), Level 4 (11000 mm), Level 5 (12200 mm). These provide a possible storey-drift definition.

### Element formulation

The workflow produces **solid continuum tetrahedra**, not beam-column elements:

- Gmsh fragments and meshes the imported STEP solids.
- `Create4NodesTetraedron()` creates `FourNodeTetrahedron` elements in OpenSees.
- Model is built with `-ndm 3 -ndf 3`; nodes have translational DOFs only.
- Therefore there are no rotational DOFs, no section forces, and no beam-column fibre-section response in the IFC-derived model.

### Material assignment

`exportProperties()` collects one dictionary per unique material set with:

- `MaterialName`
- `YoungModulus` (Pa in IFC, converted by `*1e-6` to MPa = N/mm²)
- `MassDensity` (kg/m³, converted by `*1e-12` to ton/mm³)
- `PoissonRatio`
- optional `CompressiveStrength` (converted to MPa)

Eight material groups are used: `StructuralMasonry4`, `StructuralMasonry5`, `StructuralMasonry6`, `Stone`, `MasonryFooting`, `StructuralTimber`, `TimberBoard`, `ConcreteRoof`. An `<Unnamed>` IFC material appears in the file but does not pass the YoungModulus filter.

No reinforcement, rebar layout, connection stiffness, joint models, or section properties are extracted.

### Node connectivity

Connectivity is derived from Gmsh physical groups:

- `g2o.get_elements_and_nodes_in_physical_group(name, gmshmodel)` maps a physical-group name to `(dim, tag)`, gets entities, then `mesh.getElements(dim, entity)`.
- `g2o.add_nodes_to_ops()` calls `ops.node(tag, x, y, z)` using Gmsh node tags and coordinates.
- Duplicate nodes are removed by `Gmsh` (`mesh.remove_duplicate_nodes()`) and by `add_nodes_to_ops(..., remove_duplicates=True)`.
- Element connectivity is passed directly as Gmsh node tags to `ops.element('FourNodeTetrahedron', ...)`.

There is currently **no persistent map** from analytical node/element tags to IFC `GlobalId`; such a map must be added in the new workflow.

### Supports and boundary conditions

`fix_boundaries()` looks for a physical group whose name contains `Footing`, takes its volume boundary surfaces, selects surfaces with downward normal, and creates a `Fix` surface physical group. `Create4NodesTetraedron()` then calls `g2o.fix_nodes(nodeTags2, 'XYZ')`.

Important compatibility note: Gmsh 4.15 `get_boundary()` defaults to `oriented=False`; the author's logic requires signed/oriented tags. The reproduction driver replaces this function at runtime with equivalent logic using `oriented=True`.

### Mass assignment

Mass is represented indirectly through density:

- `ops.nDMaterial('ElasticIsotropic', tag, E, nu, rho)` with `rho = MassDensity * 1e-12` ton/mm³.
- `ops.element('FourNodeTetrahedron', ..., solidMaterialTag, 0, 0, rho*g)` supplies body force with `g = 9810 mm/s²`.
- No explicit `ops.mass` commands are used.

The unit system is therefore intended to be ton–mm–s. This must be verified before dynamic analysis; IFC densities such as `Stone = 255000 kg/m³` and `TimberBoard = 5600 kg/m³` are unusual and must be reported, not silently corrected.

## 2. What the current analysis functions do

| Function | Called by `Code.py` | Analysis |
| --- | --- | --- |
| `StaticAnalysis()` | Yes | Constant time series, plain self-weight load, `Linear` algorithm, `Static`, one `analyze(1)` step. Prints nodal displacements. |
| `EigenValue()` | Yes | `Newmark 0.5/0.25` and `analysis("Transient")` are configured for modal setup, then `ops.eigen(300)` and `ops.modalProperties(..., 'ReportFinal.txt')`. No time integration is performed. |
| `NonLinearStaticAnalysis()` | No | `Linear` time series, self-weight, `LoadControl`, `Newton`, 10 static steps, strain post-processing. |
| `ParallelStaticNonLinearAnalysis()` | No | Parallel/Mumps variant, not used. |

No `UniformExcitation`, `Path` time series, ground-motion file, Rayleigh damping, or transient response recorder exists in the repository.

## 3. What can be reused

1. IFC material/property extraction logic (`exportProperties`) as a starting point, with validation added.
2. IFC geometry-to-STEP export and Gmsh physical-group meshing (`STEPwriter`, `mesh_physical_groups`, `meshing`).
3. Tetrahedral mesh-to-OpenSees conversion (`g2o` helper functions).
4. Fix-group creation logic, corrected for Gmsh 4.x orientation.
5. Linear static and eigenvalue functions as sanity checks.
6. The headless compatibility driver pattern from Prompt 2 (runtime shims, no original-file edits).

## 4. What must be developed

### A. IFC extraction layer

- Preserve `GlobalId` for every element.
- Preserve `IfcBuildingStorey` membership and elevation.
- Record IFC class, material associations, representation presence, and skipped elements.
- Flag missing reinforcement, section, connection, damping, and explicit mass data.
- Do not invent missing engineering properties.

### B. Analytical model preparation

- Build nodes/elements from the tetrahedral mesh.
- Emit a mapping table: `ifc_global_id -> gmsh实体 tags -> OpenSees node/element tags`.
- Verify every used node is defined exactly once and every tetra element has four valid nodes.
- Verify support nodes come from footing-bottom surfaces.
- Verify units: ton–mm–s; E in MPa, density in ton/mm³, acceleration in mm/s².
- Provide explicit mass-density reporting and optionally compare total mass from OpenSees `getNodalMass` against IFC volume×density.

### C. Dynamic analysis extension

- Accept a documented acceleration record file with columns `time, acceleration`.
- Record file path, units, `dt`, scale factor, number of points, and peak acceleration.
- Use tagged `timeSeries Path -dt ... -filePath ... -factor ...` and `pattern UniformExcitation` (as validated in Example 4).
- Configure `Newmark` transient integration, convergence test, algorithm, constraints, numberer, and solver.
- Add recorders for nodal displacement, velocity/acceleration, element stress/strain, and support reactions.
- Record convergence status per step.

### D. Results

- Displacement and acceleration time histories.
- Maximum displacement.
- Storey drift where storey definitions and node sets are available.
- Base reactions/base shear by summing reactions at properly identified fixed nodes.
- Element stress/strain supported by `FourNodeTetrahedron`.
- Convergence status.

## 5. Required assumptions and flags for engineering input

The following are **not available** in the supplied IFC workflow and must be flagged, not silently assumed:

- Reinforcement geometry and constitutive behavior.
- Beam/column section properties and fibre-section definitions.
- Connection/joint stiffness and diaphragm behavior.
- Damping model and ratios.
- Explicit floor mass/diaphragm mass representation.
- Verification that nonstructural IFC classes (doors/windows) should be structural solids.
- Confirmation of unusual density values from the author's IFC properties.

For the tetrahedral solid model, the only defensible starting material model is the IFC-derived linear elastic isotropy (plus optional `ASDConcrete3D` if compressive strength is present). It cannot represent reinforced-concrete frame plasticity, beam-column moments, or storey diaphragm behavior without additional engineering data.

## 6. Which analysis is valid for the chosen element formulation

- Valid for `FourNodeTetrahedron`: 3D translational displacement, acceleration, stress/strain, body-force response, modal frequencies of the idealised continuum, and base reactions at fixed surface nodes.
- Not valid without extension: rotational response, beam/column force or moment demand, fibre-section curvature, reinforcement stress/strain, and rigid diaphragm storey drift.
- Storey drift is only meaningful if analytical nodes can be assigned to `IfcBuildingStorey` levels with a documented averaging rule.

Example 4 is a 3-D RC frame with beam-column/fibre-section elements and Tabas excitation. It is **not** the same building as the IFC masonry/timber aggregate. It may validate the dynamic-analysis procedure (time series, excitation pattern, Newmark, recorders), but the numerical responses must not be compared as if the structures were equivalent.

## 7. Test plan

1. **Procedure validation — Example 4:** reuse the completed Example 4 DDM setup and confirm the dynamic driver reproduces its recorded displacement/sensitivity outputs before applying it to IFC data.
2. **IFC static sanity:** run the existing linear self-weight analysis, check finite displacements, reactions, and total mass.
3. **IFC modal sanity:** run the 300-mode eigenvalue analysis and check positive eigenvalues/frequencies.
4. **IFC dynamic test:** apply a documented acceleration record, run transient analysis, check convergence and finite time histories.
5. **Mapping verification:** confirm every analytical node/element used in the dynamic model maps back to an IFC `GlobalId` or is explicitly marked as a generated mesh entity.
6. **No cross-building response claim:** report IFC-derived results separately from Example 4.

## 8. Review gate

Implementation starts only after this design is reviewed and Prompt 2 is finalized. If essential engineering data is missing for a proposed model, the workflow must stop and flag the item for engineering input.
