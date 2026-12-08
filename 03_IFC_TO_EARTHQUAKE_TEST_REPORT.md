# IFC-to-OpenSees Earthquake Workflow — Test Report

Status: **implementation complete; diagnostic verification passed; results are explicitly non-authoritative.**

Date: 2026-11-30

## 1. Scope

This report covers the separate experimental package at:

`03_RESULTS\IFC_to_Earthquake\`

The original OpenBIMtoFEM repository and the original downloaded files were not modified. Work was performed in results copies and in the new experimental package.

The workflow does **not** claim that OpenBIMtoFEM supports earthquake time-history analysis. The original code was inspected and found to contain linear static and eigenvalue analysis paths, but no `UniformExcitation`, no `Path` ground-motion series, and no transient `ops.analyze()` time-stepping for earthquake excitation. The earthquake driver is a new, separate experimental module.

## 2. Critical limitation

The completed run is a **numerical procedure diagnostic only**. It must not be used as an engineering earthquake demand estimate because:

- The acceleration input is a synthetic six-point pulse with a peak of `1.0 mm/s²`, not a recorded earthquake.
- Damping is explicitly set to `"none"` because the IFC contains no damping ratio.
- The mesh uses a coarse diagnostic maximum size of `2500 mm`.
- The IFC-derived continuum uses linear-elastic `FourNodeTetrahedron` solids with `-ndm 3 -ndf 3`; it has no rotational DOFs, reinforcement, fibre sections, joints, connection stiffness, diaphragm, or explicit floor-mass model.
- Unusual IFC density values were flagged, not corrected.
- Mapping from analytical entities to IFC elements is material-group-level, not one-to-one.

Authoritative engineering results remain blocked until the user supplies the documented ground motion, damping model/ratio, structural-class confirmation, density confirmation, and any required reinforcement/connection/diaphragm data.

## 3. Implemented workflow

`03_RESULTS\IFC_to_Earthquake\ifc_to_earthquake.py` provides three CLI commands:

- `audit`: reads the IFC, writes material/element audit tables, and flags missing engineering data.
- `validate-example4`: checks that the dynamic procedure follows the completed Example 4 pattern.
- `run`: builds the IFC-derived tetrahedral OpenSees model, sets up `timeSeries Path` + `pattern UniformExcitation`, runs Newmark transient analysis, writes recorders and result tables, and records convergence.

The module writes both the original ground-motion path and the space-free runtime path used by OpenSees into `dynamic_summary.json`.

## 4. Procedure validation against Example 4

Validation output: `03_RESULTS\IFC_to_Earthquake\validation\example4_procedure_validation.json`

All checks passed:

| Check | Result |
| --- | --- |
| `timeSeries Path` present in Example 4 | Pass |
| `pattern UniformExcitation` present | Pass |
| `integrator Newmark` present | Pass |
| `analysis Transient` present | Pass |
| `analyze` calls present | Pass (2 calls) |
| Tabas acceleration files present | Pass |
| `node.out` present | Pass |
| Console log present | Pass |
| Console shows completed execution time | Pass |
| `node.out` row count | 2,503 |

This validates the **dynamic procedure pattern only**. Example 4 is a 3-D RC frame; the IFC model is a masonry/timber aggregate. Their numerical responses are not comparable and were not compared.

## 5. IFC audit

Output files:

- `03_RESULTS\IFC_to_Earthquake\ifc_audit.json`
- `03_RESULTS\IFC_to_Earthquake\outputs\ifc_elements.csv`
- `03_RESULTS\IFC_to_Earthquake\outputs\ifc_materials.csv`

Audit results:

- `IfcElement` count: 1,194.
- Openings skipped: 543.
- Structured elements retained: 651.
- Missing `GlobalId`: 0.
- Missing material: 0.
- Elements without representation: 10.
- Storeys: Level 1 = 0 mm, Level 2 = 4000 mm, Level 3 = 8000 mm, Level 4 = 11000 mm, Level 5 = 12200 mm.
- Material groups: 8.

Element classes retained:

| Class | Count |
| --- | ---: |
| `IfcWall` | 154 |
| `IfcDoor` | 74 |
| `IfcWindow` | 23 |
| `IfcFooting` | 56 |
| `IfcBeam` | 284 |
| `IfcColumn` | 19 |
| `IfcSlab` | 41 |

Flagged unusual densities:

| Material | IFC density (kg/m³) |
| --- | ---: |
| `Stone` | 255000 |
| `TimberBoard` | 5600 |

These values were preserved as IFC data and flagged; they were not silently corrected.

Missing engineering data recorded by the audit:

- reinforcement geometry and constitutive behaviour;
- beam/column section properties and fibre sections;
- connection and joint stiffness;
- diaphragm definition;
- damping model and damping ratios;
- explicit floor mass representation;
- verification that doors/windows should be structural solids.

## 6. Compatibility fixes and run attempts

All fixes were implemented in the experimental module, not in the original repositories.

| Attempt | Failure or issue | Fix |
| --- | --- | --- |
| 1 | Config paths using one `..` level resolved to a non-existent folder. | Added path resolution that checks package and workspace roots; config corrected to `../../02_RESULTS/...`. |
| 2 | `EXIT_CODE=-1073741819` (`0xC0000005`) after `PathSeries` could not open a path containing spaces. | Copy ground motion to space-free `C:\Users\PC\AppData\Local\Temp\ifc_to_earthquake_gm\acceleration.txt`; pass that runtime path to OpenSees. |
| 3 | Installed OpenSeesPy requires `ops.analyze(numIncr, deltaT)`; `ops.analyze(1)` raised `OpenSeesError`. | Changed call to `ops.analyze(1, dt)` and removed manual `ops.setTime()`. |
| 4 | Scalar CSVs repeated the final state instead of per-step values. | Snapshot response immediately after every successful step; base shear now sums reactions from all fixed nodes in the excitation direction. |
| 5 | Potential mapping CSV explosion from repeating hundreds of `GlobalId`s per row. | Compact mapping tables: one GlobalId-candidate row per material group, plus per-element and per-node material-group rows. |
| 6 | Recorder files were not created because recorder paths also contained spaces. | Write OpenSees recorders to a space-free temp directory, close with `ops.wipe()`, then copy back to `outputs`. |
| 7 | `element_stress.out` and `element_strain.out` contained only time values. | Changed `FourNodeTetrahedron` recorder responses from `stress`/`strain` to `stresses`/`strains`. |
| Final | Completed successfully. | `EXIT_CODE=0`; verifier passed. |

Failed-run logs were retained in `outputs\` as `ifc_earthquake_run_failed_path.log`, `ifc_earthquake_run_failed_analyze.log`, and `ifc_earthquake_run_pre_recorder_fix.log`.

## 7. Final diagnostic configuration

From `03_RESULTS\IFC_to_Earthquake\experimental_config.json` and `outputs\dynamic_summary.json`:

| Setting | Value |
| --- | --- |
| IFC | `../../02_RESULTS/OpenBIMtoFEM/StructuralModel.ifc` |
| STEP | `../../02_RESULTS/OpenBIMtoFEM/Facade.step` |
| Ground motion | `test_acceleration_mm_s2.txt` |
| Ground-motion units | `mm/s²` |
| Ground-motion rows | 6 |
| Ground-motion dt | 0.02 s |
| Recorded duration | 0.10 s |
| Peak acceleration | 1.0 mm/s² |
| Scale factor | 1.0 |
| Excitation direction | 1 (global X) |
| Analysis steps | 5 |
| Time step | 0.02 s |
| Damping | none |
| Integrator | Newmark, gamma 0.5, beta 0.25 |
| Algorithm | Linear |
| Solver | UmfPack |
| Test | NormDispIncr, tolerance 1e-6, 50 iterations |
| Mesh size max | 2500 mm |
| Element formulation | `FourNodeTetrahedron`, linear elastic isotropic |
| Unit system | ton–mm–s |

Ground-motion metadata records both paths:

- Original: `C:\Rameen\Multi-Hazard Building Performance Assessment\03_RESULTS\IFC_to_Earthquake\test_acceleration_mm_s2.txt`
- OpenSees runtime: `C:\Users\PC\AppData\Local\Temp\ifc_to_earthquake_gm\acceleration.txt`

## 8. Model and convergence

Final run log: `outputs\ifc_earthquake_run.log`

- `EXIT_CODE=0`
- Requested steps: 5
- Completed steps: 5
- Convergence failures: none
- Mesh nodes: 22,079
- Tetrahedral elements: 84,523
- Footing fix surfaces: 72
- Fixed nodes: 468
- Recorder samples: 20 nodes, 20 elements, 20 reaction nodes

## 9. Outputs and verified results

Verifier output: `outputs\verify_outputs_console.log`

`verify_ifc_earthquake_outputs.py` returned `passed: true` and `VERIFY_EXIT=0`. All checks passed, including no traceback, no `PathSeries` warning, convergence, both ground-motion paths, non-empty finite recorder files, finite scalar histories, mapping tables, IFC audit counts, and element stress/strain value columns.

### Recorders

Each recorder file contains five time-indexed rows:

- `outputs\node_displacement.out` — 20 sampled nodes × 3 DOFs.
- `outputs\node_acceleration.out` — 20 sampled nodes × 3 DOFs.
- `outputs\element_stress.out` — `stresses` response for 20 sampled tetrahedral elements.
- `outputs\element_strain.out` — `strains` response for 20 sampled tetrahedral elements.
- `outputs\base_reaction.out` — 20 sampled fixed nodes × 3 DOFs.

All checked values are finite.

### Diagnostic maxima

These are sampled diagnostic values, not global engineering demands:

| Quantity | Value |
| --- | ---: |
| Maximum displacement in sampled nodes | 0.0005375368186471656 mm |
| Maximum acceleration in sampled nodes | 0.8989418748357935 mm/s² |
| Maximum summed base shear in X | 2611.348743951869 (model force units) |

The displacement and acceleration maxima are computed over the first 25 OpenSees nodes, not all 22,079 mesh nodes. Base shear sums X-direction reactions from all 468 fixed nodes after each step.

### Per-step scalar histories

- `outputs\max_displacement_time_history.csv` — 5 data rows.
- `outputs\max_acceleration_time_history.csv` — 5 data rows.
- `outputs\base_shear_time_history.csv` — 5 data rows.

### Storey drift estimate

`outputs\storey_drift_estimate.csv` contains 20 rows: 5 time steps × 4 storey pairs.

The method is a **geometric approximation**, not a rigid-diaphragm drift calculation:

- nodes are binned by Z within 500 mm of each IFC storey elevation;
- up to 100 nodes per level are averaged;
- the selected-direction displacement difference is divided by the storey height.

Final-step X-direction drift ratios by level pair:

| Level pair | Drift ratio |
| --- | ---: |
| Level 1–Level 2 | -8.59240372259743e-08 |
| Level 2–Level 3 | -6.4419499047875e-08 |
| Level 3–Level 4 | -2.7710070911573768e-08 |
| Level 4–Level 5 | -2.0246646112344837e-08 |

These values are meaningless as code-compliance drift demands because the model has no diaphragm definition and the excitation is synthetic.

## 10. IFC GlobalId mapping

Mapping output files:

- `outputs\ifc_global_id_candidates.csv` — one row per material group with candidate IFC `GlobalId`s.
- `outputs\element_to_ifc_map.csv` — 84,523 analytical elements mapped to material groups with candidate counts.
- `outputs\node_to_ifc_material_map.csv` — 22,079 generated mesh nodes mapped to material groups, marked as generated mesh entities.
- `outputs\ifc_elements.csv` — all 651 structured IFC elements with `GlobalId`, class, material, storey, and representation flag.

The supplied STEP file labels solids by material name, not `GlobalId`. Therefore, one-to-one element-to-IFC-element mapping is not possible from the current STEP file. The workflow preserves all available `GlobalId`s as material-group candidate lists and explicitly marks analytical nodes/elements as generated mesh entities. One-to-one mapping would require regenerating the STEP file with `GlobalId` labels.

## 11. Limitations and engineering-input gate

The following are not resolved by the diagnostic run:

- damping model and ratio;
- documented recorded ground motion;
- scale factor and units for an engineering record;
- confirmation of which IFC classes should be treated as structural solids;
- confirmation or correction of `Stone = 255000 kg/m³` and `TimberBoard = 5600 kg/m³`;
- reinforcement, connection, joint, section, diaphragm, and explicit floor-mass definitions;
- one-to-one STEP-to-`GlobalId` mapping.

Additionally, Stage 2's authoritative 300-mode OpenBIMtoFEM modal extraction was not completed. The reduced 5-mode diagnostic used for Stage 2 is non-authoritative and does not affect or validate this earthquake workflow's engineering accuracy.

## 12. Conclusion

The separate experimental IFC-to-OpenSees earthquake workflow is implemented and technically verified for its intended diagnostic purpose:

- IFC audit and material extraction pass.
- Example 4 dynamic procedure validation passes.
- The IFC-derived tetrahedral model builds and runs transient analysis.
- All 5 synthetic steps converge.
- Nodal, reaction, stress, and strain recorders produce finite, time-indexed values.
- Mapping tables preserve available `GlobalId` information at material-group level.
- The final verifier passes.

The results are **not engineering earthquake demands**. Any authoritative run must first resolve the engineering-input gate listed above.
