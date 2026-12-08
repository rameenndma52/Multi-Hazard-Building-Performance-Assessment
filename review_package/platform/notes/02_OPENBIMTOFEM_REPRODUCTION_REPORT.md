# OpenBIMtoFEM Reproduction Report — Finalized (Partial Reproduction with Documented Modal Limitation)

Status: finalized. The geometry/mesh/static/modal procedure is verified. The original 300-mode modal extraction was not completed; a documented 5-mode diagnostic was used instead and is explicitly non-authoritative.

## Scope

- Reproduce the OpenBIMtoFEM workflow from the downloaded repository without modifying the original repository files.
- Use a results copy at `02_RESULTS\OpenBIMtoFEM\`.
- Use an isolated Conda environment `pyoccenv` (Python 3.8.20). Do not install into the system/main Python environment.
- Record compatibility changes made only in the results copy.

## Documentation reviewed

- Official README fetched from `https://github.com/mlaura1996/OpenBIMtoFEM/blob/main/README.md`; it matches the local `README.md` (27 lines, 1.06 KB).
- `Docum.pdf` extracted in full with `pypdf 6.15.0`: `logs\Docum_pdf_full_extract.txt`. It has **one page** and documents only how to obtain/unpack the author's prebuilt `BIMFEMenv` Google Drive environment with `conda-unpack.exe` from Command Prompt. It gives no pinned package versions.
- The README documents `conda create -n pyoccenv python=3.8`, then `conda activate pyoccenv`, and an **unversioned** package list: `lark`, `gmsh`, `openseespy`, `ifcopenshell`, `gmsh2opensees`, `opensees`, `openseeswin`, `pythonocc-core`, `pyside2`.
- Therefore there are **no exact author-specified versions** to reproduce; the versions below are versions actually resolved and verified in this environment.

## Environment

- Conda executable: `_tools\Miniconda\Scripts\conda.exe`.
- Environment: `_tools\Miniconda\envs\pyoccenv\`.
- Python: 3.8.20 (conda-forge).
- Conda: 26.9.4; pip: 24.3.1.
- Final snapshot: `02_RESULTS\OpenBIMtoFEM\logs\conda_list_pyoccenv_final.txt`.
- Final import check: `02_RESULTS\OpenBIMtoFEM\logs\dependency_import_check_final.txt` (`ALL_IMPORTS_OK=True`, exit code 0).

Installed/verified packages relevant to the workflow:

| Package | Version |
| --- | --- |
| lark | 1.3.1 |
| gmsh | 4.15.2 |
| gmsh-interop | 2024.1 |
| gmsh2opensees | 0.1 |
| ifcopenshell | v0.7.0a10 (conda-forge build) |
| matplotlib | 3.7.3 |
| numpy | 1.24.4 |
| occt | 7.7.2 |
| opensees | 0.0.45 |
| openseespy | 3.3.0.1.1 |
| openseespywin | 3.3.0.1 |
| pygmsh | 7.1.17 |
| PySide2 | 5.15.8 |
| pythonocc-core | 7.7.2 |

Notes:

- `ifcopenshell` PyPI has no Python 3.8 wheel; it was installed from conda-forge.
- `pip install openseeswin` failed with `No matching distribution found for openseeswin`; `openseespywin` was installed automatically as an `openseespy` dependency.
- `openseespy` initially failed to load `tcl86t.dll`; `tcl86t.dll` and `tk86t.dll` were copied from the environment `Library\bin` folder to the environment `DLLs` folder. `ops.wipe()` then worked.
- Conda warns that the environment path contains spaces; installs and imports have worked.

### Installation commands used

All commands were run against the isolated environment via `_tools\Miniconda\Scripts\conda.exe`; nothing was installed into the main Python environment. Command forms used, one package at a time:

```powershell
conda create -n pyoccenv python=3.8 -c conda-forge -y
conda run -n pyoccenv python -m pip install lark
conda run -n pyoccenv python -m pip install gmsh
conda run -n pyoccenv python -m pip install openseespy
conda install -n pyoccenv -c conda-forge ifcopenshell
conda install -n pyoccenv -c conda-forge "ifcopenshell=0.7.0a10"
conda run -n pyoccenv python -m pip install "git+https://github.com/jaabell/gmsh2opensees.git"
conda install -n pyoccenv -c conda-forge pythonocc-core
conda install -n pyoccenv -c conda-forge matplotlib numpy
conda install -n pyoccenv -c conda-forge pyside2
conda run -n pyoccenv python -m pip install opensees
conda run -n pyoccenv python -m pip install openseeswin   # failed; no distribution
```

Verification after each install was captured under `02_RESULTS\OpenBIMtoFEM\logs\` as `NN_*_verify.log`. `openseespy` was unpinned but pip resolved to `3.3.0.1.1` for Python 3.8; `openseespywin 3.3.0.1` was installed as a dependency.

## Results copy

- Original repository `OpenBIMtoFEM-main\OpenBIMtoFEM-main\` is untouched.
- Working copy: `02_RESULTS\OpenBIMtoFEM\`.
- New compatibility driver: `02_RESULTS\OpenBIMtoFEM\run_openbimtofem_headless.py`.

The driver applies only runtime compatibility shims and then executes the original `Code.py` from the results copy:

1. `matplotlib.use("Agg", force=True)` to avoid a GUI backend.
2. `gmsh.fltk.run` replaced with a no-op; Gmsh GUI event loops are inspection steps, not analysis inputs.
3. Meshing helper calls are forced to `runGmsh=False` by wrapping the functions in `ifc2ops_meshing`.
4. A fallback is present for `ifcopenshell.geom.create_shape`: if a BRep string is returned instead of an OCC TopoDS shape, it is converted with `breptools.ReadFromString`. In the installed build, `create_shape` already returns a TopoDS compound, so the fallback is not exercised.
5. If absent, `USE_PYTHON_OPENCASCADE` is provided as an accepted sentinel so the original `settings.set(...)` call does not fail.
6. `meshing.fix_boundaries` is replaced at runtime with equivalent logic that calls `getBoundary(..., oriented=True, recursive=False)`; Gmsh 4.15 otherwise returns unsigned boundary tags and the original code creates no `Fix` group.

No engineering parameters, material properties, mesh sizes, analysis types, or solver settings were changed.

## Expected working directory and input

- The author's `Code.py` opens `StructuralModel.ifc` by relative path, so the expected working directory is the directory containing that IFC and all five Python modules.
- Original working directory: `OpenBIMtoFEM-main\OpenBIMtoFEM-main\`.
- Results-copy working directory used here: `02_RESULTS\OpenBIMtoFEM\`.
- Input IFC: `StructuralModel.ifc`, 2,971,074 bytes. It contains 1,194 `IfcElement` entities, 1,184 with representations.
- `Connections.py` is not imported or called by `Code.py`. `ModularCodeV1\Example1.py` is a separate older example that imports a missing `Resources` module and `./Models/TestWall.ifc`; it was inspected but not used. `import openseespy.py` is only a one-line version probe.

## Exact script execution sequence

`Code.py` executes top to bottom:

1. `ifcopenshell.open("StructuralModel.ifc")` and `by_type('IfcElement')`.
2. `model.exportProperties(ifcFile, elements)` — collects material name/density/Young's modulus/Poisson ratio into 8 dictionaries.
3. `model.STEPwriter(elements, data, "Facade")` — creates `Facade.step`.
4. `meshing.mesh_physical_groups(stepfile, data, True)` — initializes Gmsh, opens the STEP file, fragments volumes, creates 8 material physical groups, writes `model.msh`.
5. `meshing.fix_boundaries(MyModel)` — finds footing boundary surfaces and adds a `Fix` surface physical group.
6. `meshing.meshing(Fixed, True)` — generates and optimizes the 3-D tetrahedral mesh and removes duplicate nodes.
7. `analysis.Create4NodesTetraedron(Meshed, data)` — builds the OpenSees model (`-ndm 3 -ndf 3`), linear materials from IFC properties, `FourNodeTetrahedron` elements, and `XYZ` constraints on `Fix` nodes.
8. `analysis.StaticAnalysis(opsModel[0], opsModel[2], Meshed)` — one linear static self-weight step; prints nodal displacements.
9. `analysis.EigenValue(opsModel[0], Meshed)` — `ops.eigen(300)`, writes `ReportFinal.txt`, prints frequencies/periods, and creates Gmsh mode views.

## Analysis capability investigation

Search of the original repository Python files (excluding helper scripts created here) found:

| Capability | Supported? | Evidence |
| --- | --- | --- |
| Linear static | **Yes** | `StaticAnalysis()` is called by `Code.py`; uses `ops.timeSeries('Constant')`, `ops.pattern('Plain')`, `ops.eleLoad(..., '-selfWeight', ...)`, `ops.analysis("Static")`, `ops.analyze(1)`, `ops.algorithm("Linear")`. |
| Nonlinear static | **Functions exist, not used by `Code.py`** | `NonLinearStaticAnalysis()` and `ParallelStaticNonLinearAnalysis()` use `ops.analysis("Static")`, `Newton`, `integrator("LoadControl", 1/Nsteps)`, `ops.analyze(1)` in a loop. `Code.py` does not call them. |
| Eigenvalue/modal | **Yes** | `EigenValue()` is called by `Code.py`; `Nmodes = 300`, `lamda = ops.eigen(Nmodes)`, `ops.modalProperties('-print', '-file', 'ReportFinal.txt')`. |
| Transient dynamic time history | **No actual time integration** | `EigenValue()` configures `ops.integrator("Newmark", 0.5, 0.25)` and `ops.analysis("Transient")` for modal setup, but never calls `ops.analyze()` after that configuration. The only `ops.analyze()` calls are inside Static analysis functions. |
| Earthquake ground-motion excitation | **No** | No `UniformExcitation`, no `timeSeries('Path'...)`/`Path` ground-motion series, and no acceleration record file in the repository. |

Conclusion: the supplied workflow is an IFC-to-FEM linear-static + modal-analysis workflow. It does **not** implement earthquake time-history analysis; that must be added during later adaptation.

## Run attempts

- `logs\openbimtofem_headless_run1.log`: failed with `TypeError: mesh_physical_groups() got multiple values for argument 'runGmsh'`. Cause: the first wrapper added a keyword while `Code.py` passed `True` positionally. Fixed in the driver by replacing the third positional argument with `False`.
- `logs\openbimtofem_headless_run2.log`: STEP export and mesh generation completed; the shell call hit its 10-minute timeout before analysis completed. Outputs present at that point: `Facade.step` (26,715,545 bytes) and `model.msh` (3,653,953 bytes).
- `logs\openbimtofem_headless_run3.log`: interrupted by the planned computer shutdown after STEP export and mesh generation; no `EXIT_CODE` line and no `ReportFinal.txt`.
- `logs\openbimtofem_headless_run4.log`: resumed unbuffered run; STEP export, physical groups, and mesh generation completed, but the run ended with `EXIT_CODE=1` at `Create4NodesTetraedron()` because no `Fix` physical group existed.
- `logs\fix_boundaries_diagnostic.log`: confirmed Gmsh 4.15 `get_boundary()` defaults to `oriented=False`; using `oriented=True` finds 72 downward-normal footing boundary surfaces.
- `logs\openbimtofem_headless_run5.log`: rerun with the runtime `fix_boundaries` compatibility replacement. Geometry, mesh, 103k-node static analysis and element response completed; the original 300-mode eigen call then ran CPU-saturated for ~6 h 45 min without output and was stopped by user decision (`EXIT_CODE=-1`).
- `logs\openbimtofem_reduced_modes_5.log`: first diagnostic-only rerun with `OPENBIMTOFEM_NMODES=5`; cancelled by a server restart before completion, with no `EXIT_CODE` or `ReportFinal.txt`.
- `logs\openbimtofem_reduced_modes_5_run2.log`: detached diagnostic-only rerun with `OPENBIMTOFEM_NMODES=5`; the detached process ended before completion, with no `EXIT_CODE` and no `ReportFinal.txt`.
- `logs\openbimtofem_reduced_modes_5_run3.log`: Task Scheduler diagnostic-only rerun with `OPENBIMTOFEM_NMODES=5`; the wrapper exited with code 1 before writing `EXIT_CODE` because PowerShell error handling swallowed native stderr.
- `logs\openbimtofem_reduced_modes_5_run4.log`: corrected Task Scheduler rerun with separate stdout/stderr capture; Python could not open the driver because the path with spaces was not quoted.
- `logs\openbimtofem_reduced_modes_5_run5.log`: completed Task Scheduler diagnostic with quoted driver path and `OPENBIMTOFEM_NMODES=5`. It finished with `EXIT_CODE=0`, produced 103,413 nodal displacement lines, 5 eigen modes, and `ReportFinal.txt`, which was copied to `ReportFinal_reduced5.txt`. This is explicitly non-authoritative and does not replace the original 300-mode request.

## Expected workflow outputs

- `Facade.step` — STEP geometry exported from IFC elements.
- `model.msh` — Gmsh model/physical-group file.
- `ReportFinal.txt` — OpenSees modal properties report.
- Console lines with static nodal displacements and eigen-mode values (`mode=`, `omega=`, `f=`, `T=`): 5 modes were obtained in the diagnostic; the original 300 modes were not completed.

## Verification

`verify_openbimtofem_outputs.py` was run against `logs\openbimtofem_reduced_modes_5_run5.log`. Results:

- `Facade.step`: present, 26,715,545 bytes.
- `model.msh`: present, 3,653,953 bytes.
- `ReportFinal_reduced5.txt`: present, 5,948 bytes.
- `EXIT_CODE_LINE`: `EXIT_CODE=0`.
- `TRACEBACK_COUNT`: 0.
- `DRIVER_ACTIVE_COUNT`: 1.
- `LAMBDA_LINE_COUNT`: 1.
- `MODE_LINE_COUNT`: 5.
- `NODE_DISPLACEMENT_LINE_COUNT`: 103,413.
- First node displacement: `node # 1 disp=[-0.00259456133544437, 0.00697650172336744, -0.07055047320904444]`.
- Last node displacement: `node # 103413 disp=[-1.070342529188187, -0.7178954288066397, -3.4992856821709273]`.

Reduced diagnostic modal values from `ReportFinal_reduced5.txt`:

| Mode | Lambda | Omega (rad/s) | Frequency (Hz) | Period (s) |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 306.339 | 17.5025 | 2.78562 | 0.358987 |
| 2 | 382.216 | 19.5503 | 3.11153 | 0.321385 |
| 3 | 428.115 | 20.6909 | 3.29307 | 0.303668 |
| 4 | 472.150 | 21.7290 | 3.45828 | 0.289161 |
| 5 | 509.789 | 22.5785 | 3.59348 | 0.278282 |

`ReportFinal_reduced5.txt` also reports total translational mass `MX = MY = MZ = 6191.17` and free translational mass `MX = MY = MZ = 6123.95` in the model's ton–mm–s unit system. The large rotational mass entries are consistent with translational mass multiplied by squared millimetre coordinates and are not physical rotational inertia values for a beam/diaphragm model.

The authoritative 300-mode modal extraction was not completed within the available runtime. Static analysis and element response were completed successfully in `openbimtofem_headless_run5.log`, and the reduced 5-mode diagnostic confirms that the modal path, `ops.modalProperties`, and report writing work. These five modes must not be presented as the original 300-mode result.

## Resumption note

The shutdown-interrupted run3 was checked on 2026-11-26. No Python process survived, `ReportFinal.txt` was absent, and the run3 log ended at mesh duplicate-node removal. A full rerun was launched with unbuffered output as run4.

## Final reproduction conclusion

The OpenBIMtoFEM workflow was reproduced in the results copy without modifying the original repository:

- IFC extraction and material-property export: verified.
- STEP geometry export: verified.
- Gmsh physical groups and tetrahedral mesh: verified.
- Runtime compatibility fixes: documented and limited to the results copy/driver.
- Linear static self-weight analysis with 103,413 nodal displacement records: verified.
- Modal path and `ReportFinal.txt` generation: verified with 5 diagnostic modes.
- Original 300-mode eigen extraction: not completed; documented limitation.
- Earthquake time-history analysis: not supported by the original code and not claimed.

## Progression decision

The reproduction status is now documented. Proceed only to review of `03_IFC_TO_EARTHQUAKE_DESIGN.md`; do not implement the IFC-to-earthquake experimental module until that design is reviewed and approved. Any later report must state that the modal verification used 5 diagnostic modes, not the original 300 modes.
