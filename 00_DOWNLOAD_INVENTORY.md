# 00 — Download Inventory (Stage 0)

**Date:** 2026-11-25  
**Project root:** `C:\Rameen\Multi-Hazard Building Performance Assessment`  
**Status:** Inventory complete. **No original files were modified. No packages were installed.**

> **Evidence convention:** **[VERIFIED]** = directly observed on disk, in the source text, or in the official wiki page. **[ASSUMPTION]** = inference that has not been executed/confirmed.

---

## 1. Top-level structure (verified)

```
C:\Rameen\Multi-Hazard Building Performance Assessment\
├── Example4\                 (7 files, no subfolders)
├── Example5\                 (8 files, no subfolders)
├── OpenBIMtoFEM-main\
│   └── OpenBIMtoFEM-main\    (10 files)
│       └── ModularCodeV1\    (2 files)
├── 00_ACTIVITY_LOG.md        (created by this investigation)
└── 00_DOWNLOAD_INVENTORY.md  (this report)
```

Downloaded source archives are also present in `C:\Users\PC\Downloads`:
`Example4.zip` (30,493 B), `Example5.zip` (196,067 B), `OpenBIMtoFEM-main.zip` (4,708,844 B).

The contents of `Example4.zip` and `Example5.zip` were read without extracting and match the on-disk `Example4\` and `Example5\` folders exactly (file names and byte sizes). Extraction is therefore complete for those two archives.

---

## 2. Example 4 — 3-D RC frame (verified)

**Folder:** `C:\Rameen\Multi-Hazard Building Performance Assessment\Example4`

| Actual file name | Size (bytes) | Full path |
|---|---:|---|
| `Example4_Frame3D_DDM.tcl` | 28,485 | `C:\Rameen\Multi-Hazard Building Performance Assessment\Example4\Example4_Frame3D_DDM.tcl` |
| `Example4_Frame3D_FFD.tcl` | 9,972 | `C:\Rameen\Multi-Hazard Building Performance Assessment\Example4\Example4_Frame3D_FFD.tcl` |
| `Example4_Frame3D_FFDE.tcl` | 9,973 | `C:\Rameen\Multi-Hazard Building Performance Assessment\Example4\Example4_Frame3D_FFDE.tcl` |
| `rcsection.tcl` | 3,821 | `C:\Rameen\Multi-Hazard Building Performance Assessment\Example4\rcsection.tcl` |
| `tabasfn.txt` | 35,450 | `C:\Rameen\Multi-Hazard Building Performance Assessment\Example4\tabasfn.txt` |
| `tabasfp.txt` | 35,450 | `C:\Rameen\Multi-Hazard Building Performance Assessment\Example4\tabasfp.txt` |
| `Example4_cmp.m` | 2,573 | `C:\Rameen\Multi-Hazard Building Performance Assessment\Example4\Example4_cmp.m` |

### 2.1 Name discrepancies versus the requested list (verified)

| Requested | Actual on disk | Consequence |
|---|---|---|
| `Example4_Frame3D.tcl` | **NOT PRESENT** | The file named as the main script on the official wiki is missing from the downloaded archive. |
| `RCsection.tcl` | `rcsection.tcl` (lowercase `r`) | Scripts `source RCsection.tcl`; works on case-insensitive Windows NTFS, would fail on Linux. |
| `tabasFN.txt` | `tabasfn.txt` (lowercase) | `Path -filePath tabasFN.txt`; works on Windows NTFS, would fail on Linux. |
| `tabasFP.txt` | `tabasfp.txt` (lowercase) | Same as above. |

A fresh copy of the official `Example4.zip` was downloaded from `https://opensees.berkeley.edu/wiki/images/0/08/Example4.zip` into a temporary directory for comparison. It contains exactly the seven files listed above — **`Example4_Frame3D.tcl` is absent from the official archive itself**, not just from the local extraction. This is a verified fact, not a download error.

### 2.2 Official documentation (verified)

Official page: https://opensees.berkeley.edu/wiki/index.php/Example_4:_3-D_RC_frame_subjected_to_earthquake_base_excitation

The wiki states:

> "To run this example, the user needs to run `Example4_Frame3D.tcl` in OpenSees to perform FE response and response sensitivity analysis. To verify the DDM results using forward finite difference analysis, the user needs to run `Example4_Frame3D_FFD.tcl`. Finally, the user needs to run in Matlab the file `Example4_cmp.m` to visualize the results."

The wiki does **not** document an OpenSees version, an operating-system requirement, or package versions. Reference: Gu, Barbato & Conte (2009), *Journal of Engineering Mechanics* 135(12):1427–1438.

### 2.3 Script roles and dependencies (verified from source text)

| Script | Role observed in source | Files it reads | Outputs it writes |
|---|---|---|---|
| `Example4_Frame3D_DDM.tcl` | 3-D frame FE response + direct-differentiation sensitivity (DDM); 14 sensitivity recorders | `RCsection.tcl`, `tabasFN.txt`, `tabasFP.txt` | `node.out`, `ddm*.out` (14 tag families × nodes 9/14/19) |
| `Example4_Frame3D_FFD.tcl` | Forward finite-difference verification of core-concrete `epsc0` sensitivity; loops over 4 perturbations | `RCsection.tcl`, `tabasFN.txt`, `tabasFP.txt` | `node1.out` … `node4.out` |
| `Example4_Frame3D_FFDE.tcl` | FFD verification of steel modulus `E` sensitivity; loops over 4 perturbations | `RCsection.tcl`, `tabasFN.txt`, `tabasFP.txt` | `nodeE1.out` … `nodeE4.out` |
| `rcsection.tcl` | Defines `proc RCsection` (fiber section: core, cover, rebar layers) | — | — |
| `tabasfn.txt` / `tabasfp.txt` | 1978 Tabas earthquake fault-normal / fault-parallel acceleration records; 2,650 numeric lines each | — | — |
| `Example4_cmp.m` | MATLAB post-processing comparing DDM and FFD curves | `node.out`, `node1..4.out`, `nodeE1..4.out`, `ddmCore9epsco.out`, `ddmCore14epsco.out`, `ddmSteel9E.out` | Figures 1–3 |

**Entry points (verified):** the wiki-designated entry point is `Example4_Frame3D.tcl` (missing). The executable main scripts actually supplied are `Example4_Frame3D_DDM.tcl`, `Example4_Frame3D_FFD.tcl`, and `Example4_Frame3D_FFDE.tcl`.

**OpenSees commands required (verified in source):** `model BasicBuilder`, `node`, `fix`, `rigidDiaphragm`, `uniaxialMaterial Concrete01/Steel01/Elastic`, `section fiberSec/Aggregator/Elastic`, `element dispBeamColumnWithSensitivity`, `geomTransf Linear`, `mass`, `pattern Plain`, `pattern UniformExcitation`, `timeSeries Path` (via inline `Path` string), `recorder Node` with `sensitivity`, `addToParameter`, `sensitivityAlgorithm -computeAtEachStep`, `constraints Transformation`, `test EnergyIncr`, `integrator LoadControl/Newmark`, `algorithm Newton`, `system BandGeneral`, `numberer RCM`, `analysis Static/Transient`, `wipeAnalysis`.

**Files required for Example 4 to execute (verified):**
1. One main Tcl file (the missing `Example4_Frame3D.tcl` per wiki, or one of the three variants present).
2. `rcsection.tcl` in the **same working directory** (source uses a bare relative name).
3. `tabasfn.txt` and `tabasfp.txt` in the **same working directory** (referenced with upper-case names).
4. An OpenSees executable built with the sensitivity-analysis commands listed above.
5. `Example4_cmp.m` only for the optional MATLAB comparison plots.

### 2.4 Model/time-step facts read from the scripts (verified)

- Header comment: "Units: kips, in, sec" (scripts) — **[ASSUMPTION]** the numeric values appear to have been converted toward SI-like magnitudes (e.g. `h = 3.6576`, likely metres; `g = 9.8` m/s²), but the header still says kips/in/s. **This inconsistency exists in the original and must not be silently changed.**
- Story height `h = 3.6576`, bay widths `bx = by = 6.096`, column width `d = 0.4572`.
- Gravity: 3 static steps (`analyze 3`) with `LoadControl 1 1 1 1`.
- Transient: `analyze 2500 0.01` → **2,500 steps of 0.01 s = 25.0 s of response**, Newmark `0.55 / 0.275625`.
- Ground motion: `Path -filePath tabasFN.txt -dt 0.02 -factor $g` and same for `tabasFP.txt` where `g = 9.8`. **Ground-motion time step = 0.02 s**, factor 9.8.
- Each record has 2,650 samples → **[VERIFIED]** 52.98 s of recorded motion, longer than the 25 s analysed.
- FFD loops: `Example4_Frame3D_FFD.tcl` perturbs core `epsc0` by 0.01/0.001/0.0001/0.00001; `Example4_Frame3D_FFDE.tcl` perturbs steel `E` by the same factors — four complete model rebuilds and analyses per script.

---

## 3. Example 5 — dam-reservoir-foundation benchmark (verified, kept separate)

**Folder:** `C:\Rameen\Multi-Hazard Building Performance Assessment\Example5`

| Actual file name | Size (bytes) | Full path |
|---|---:|---|
| `model_sgk_df_damp_ddm.tcl` | 465,475 | `C:\Rameen\Multi-Hazard Building Performance Assessment\Example5\model_sgk_df_damp_ddm.tcl` |
| `model_sgk_df_damp_ffd.tcl` | 463,359 | `C:\Rameen\Multi-Hazard Building Performance Assessment\Example5\model_sgk_df_damp_ffd.tcl` |
| `model_sgk_res_damp_ddm.tcl` | 121,254 | `C:\Rameen\Multi-Hazard Building Performance Assessment\Example5\model_sgk_res_damp_ddm.tcl` |
| `model_sgk_res_damp_ffd.tcl` | 121,008 | `C:\Rameen\Multi-Hazard Building Performance Assessment\Example5\model_sgk_res_damp_ffd.tcl` |
| `elcentro.txt` | 34,306 | `C:\Rameen\Multi-Hazard Building Performance Assessment\Example5\elcentro.txt` |
| `test_ddm.tcl` | 500 | `C:\Rameen\Multi-Hazard Building Performance Assessment\Example5\test_ddm.tcl` |
| `test_ffd.tcl` | 593 | `C:\Rameen\Multi-Hazard Building Performance Assessment\Example5\test_ffd.tcl` |
| `plt.m` | 1,087 | `C:\Rameen\Multi-Hazard Building Performance Assessment\Example5\plt.m` |

**Entry points (verified from source):** `test_ddm.tcl` and `test_ffd.tcl`.

**Dependency chain (verified from `source` statements):**

```
test_ddm.tcl  -> source model_sgk_df_damp_ddm.tcl  -> source model_sgk_res_damp_ddm.tcl
test_ffd.tcl  -> source model_sgk_df_damp_ffd.tcl  -> source model_sgk_res_damp_ffd.tcl
```

Both large models use `timeSeries Path 1 -dt 0.01 -filePath elcentro.txt -factor 1.0` (verified). Drivers run `analyze 1000 0.01`, Newmark `0.5/0.25`. `test_ffd.tcl` loops 5 perturbations (0.1 → 0.00001) and writes `dispG1..dispG5`-based recorder files. `plt.m` is the MATLAB comparison script.

**Files required for Example 5 to execute:** the relevant driver (`test_ddm.tcl` or `test_ffd.tcl`), both corresponding `model_sgk_*` files, `elcentro.txt`, all in the working directory, plus an OpenSees build with the dam/reservoir and sensitivity commands. `plt.m` is optional post-processing.

**No files from Example 5 are required for the building model.** It remains isolated.

---

## 4. OpenBIMtoFEM (verified)

**Actual repository root:** `C:\Rameen\Multi-Hazard Building Performance Assessment\OpenBIMtoFEM-main\OpenBIMtoFEM-main`  
(note the doubled folder level; the working directory for `Code.py` must be this inner folder because it opens `"StructuralModel.ifc"` by bare relative path).

| Actual file name | Size (bytes) | Full path (relative to inner root) |
|---|---:|---|
| `README.md` | 1,082 | `README.md` |
| `Docum.pdf` | 4,013,200 | `Docum.pdf` |
| `StructuralModel.ifc` | 2,971,074 | `StructuralModel.ifc` |
| `Code.py` | 873 | `Code.py` |
| `Connections.py` | 11,366 | `Connections.py` |
| `ifc2ops_meshing.py` | 5,036 | `ifc2ops_meshing.py` |
| `ifc2ops_analysis.py` | 10,487 | `ifc2ops_analysis.py` |
| `ifc2ops_model_export_geometry.py` | 8,136 | `ifc2ops_model_export_geometry.py` |
| `import openseespy.py` | 57 | `import openseespy.py` |
| `LICENSE` | 1,081 | `LICENSE` |
| `ModularCodeV1\Example1.py` | 363 | `ModularCodeV1\Example1.py` |
| `ModularCodeV1\File.step` | 33,987 | `ModularCodeV1\File.step` |

All user-listed files were found. Extra files: `import openseespy.py` (a 3-line version check), `LICENSE`, and the `ModularCodeV1` folder.

### 4.1 Documentation and versions (verified)

**README.md** (read in full) documents:

```
conda create -n pyoccenv python=3.8
conda activate pyoccenv
pip install lark
pip install gmsh
pip install openseespy
pip install ifcopenshell
install gmsh2opensees  https://github.com/jaabell/gmsh2opensees/tree/main
pip install opensees
pip install openseeswin
conda install -c conda-forge pythonocc-core
conda install -c conda-forge pyside2
```

- **Documented Python version: 3.8** (environment name `pyoccenv`). No version numbers are pinned for any package.
- Citation: Leonardi, Granja, Oliveira & Azenha, *Computers & Structures* 297 (2024) 107321.

**Docum.pdf** (1 page; text extracted locally with the `pypdf` module already present in QGIS's Python — no installation) documents an **alternative** route:

- Download a prebuilt environment folder from a Google Drive link (`https://drive.google.com/file/d/1d0lyfhedWvLInvVSpKB6ye9Cvo1G-anW/view?usp=sharing`).
- Unpack the `.tar.gz`, then in **Command Prompt** (explicitly *not* Anaconda Prompt or PowerShell):
  ```
  cd BIMFEMenv
  .\Scripts\activate.bat
  .\Scripts\conda-unpack.exe
  python
  ```
- No package versions are listed in the PDF either.

### 4.2 Execution sequence (verified from `Code.py`)

1. `import ifcopenshell`, `ifc2ops_model_export_geometry`, `ifc2ops_meshing`, `ifc2ops_analysis`, `gmsh2opensees`, `openseespy.opensees`
2. `ifcopenshell.open("StructuralModel.ifc")` → `by_type('IfcElement')`
3. `model.exportProperties(...)` → material dictionaries
4. `model.STEPwriter(elements, data, 'Facade')` → writes **`Facade.step`**
5. `meshing.mesh_physical_groups(stepfile, data, True)` → writes **`model.msh`**, opens Gmsh FLTK GUI
6. `meshing.fix_boundaries(...)` → adds "Fix" physical group
7. `meshing.meshing(..., True)` → 3-D mesh generation, opens Gmsh GUI
8. `analysis.Create4NodesTetraedron(...)` → builds OpenSees model (`FourNodeTetrahedron`, `nDMaterial ElasticIsotropic`/`ASDConcrete3D`, self-weight body forces, `fix_nodes`)
9. `analysis.StaticAnalysis(...)` → 1-step linear static, prints node displacements, Gmsh views
10. `analysis.EigenValue(...)` → `ops.eigen(300)`, `ops.modalProperties('-print','-file','ReportFinal.txt')`, visualises modes and calls `gmsh.finalize()`

`Connections.py` is imported by nothing in `Code.py` — it is a helper library (beam/wall connection utilities). `ModularCodeV1\Example1.py` imports `Resources` and `./Models/TestWall.ifc`, neither of which is present — **[VERIFIED]** that legacy example is not runnable as downloaded.

**Files required to run OpenBIMtoFEM:** `Code.py`, the four `ifc2ops_*.py`/`Connections.py` modules, `StructuralModel.ifc`, and the documented Python/Conda environment with IfcOpenShell, PythonOCC (`OCC.Core`), Gmsh, gmsh2opensees, OpenSeesPy, NumPy, matplotlib, lark, PySide2.

**Analysis types supported by the code (verified):**
- **Linear static:** yes — `StaticAnalysis()` uses `timeSeries Constant`, `algorithm Linear`, `analysis Static`, `analyze(1)`.
- **Nonlinear static:** implemented but **not called by `Code.py`** — `NonLinearStaticAnalysis()` (10 steps, `Newton`, `EnergyIncr`, `ASDConcrete3D`) and `ParallelStaticNonLinearAnalysis()` (Mumps/parallel).
- **Eigenvalue/modal:** yes — `EigenValue()` calls `ops.eigen(300)`; note `ops.analysis("Transient")` + Newmark are configured immediately before it but **no transient `analyze()` is performed**.
- **Transient dynamic / earthquake UniformExcitation / Path ground motion:** **no**. A keyword search of every `.py` file found no `UniformExcitation`, no `ops.timeSeries('Path', ...)`, no `ops.pattern('UniformExcitation', ...)`, and no transient `ops.analyze()` call. The only `Newmark`/`Transient` occurrences are in `EigenValue()` configuration.

> Therefore the repository **does not** implement earthquake ground-motion excitation. It must be extended in a documented local copy/wrapper later; the original files must not be rewritten.

---

## 5. Software availability on this machine (verified)

| Item | Finding |
|---|---|
| OpenSees executable | **Not installed.** `where.exe OpenSees`, `Get-Command OpenSees`, a full recursive search of `C:\` for `OpenSees.exe`, and registry uninstall keys all returned nothing. No version can be reported. |
| OpenSeesPy | Not found in `C:\Users\PC` or `C:\Program Files`. |
| Python | No real Python on PATH. `python` resolves only to the Microsoft Store alias `C:\Users\PC\AppData\Local\Microsoft\WindowsApps\python.exe` (prints "Python was not found"). A standalone Python 3.12.14 exists inside QGIS at `C:\Program Files\QGIS 3.44.14\apps\Python312\python.exe` (and `...\bin\python.exe`) but is an application-embedded interpreter, not a general environment. |
| Conda / Anaconda / Miniconda | **Not installed.** `conda` unrecognised; no install directories at common locations; no registry entries. |
| `py` launcher | Not installed. |
| Gmsh / IfcOpenShell / PythonOCC / gmsh2opensees | Not found as installed packages; only installed inside a future environment (not created yet). |
| MATLAB | Not checked (only `Example4_cmp.m` / `plt.m` need it; not required for OpenSees execution). |

**Documented version requirements:** Python **3.8** for `pyoccenv` (README). Everything else: unpinned. Example 4/5 wiki pages document no OpenSees version.

---

## 6. Missing dependencies / files — consolidated

1. **`Example4_Frame3D.tcl` is missing** from both the local and official Example4 archives (verified by downloading the official ZIP to a temp folder for comparison). This blocks running the exact wiki-named script.
2. **OpenSees executable is missing** — blocks Stage 1 execution entirely.
3. **Conda is missing** — blocks creation of `pyoccenv` in Stage 2.
4. **Python 3.8 is missing** (only a Store alias and an embedded QGIS 3.12 are present).
5. All OpenBIMtoFEM Python dependencies are uninstalled (intentionally; Stage 2 will install them one at a time).
6. `ModularCodeV1\Resources` module and `.\Models\TestWall.ifc` are missing, so `ModularCodeV1\Example1.py` cannot run as downloaded.
7. MATLAB is not confirmed installed; needed only for the two `.m` comparison scripts.

---

## 7. Compatibility risks (verified facts + labelled assumptions)

| Risk | Evidence / status |
|---|---|
| Case-sensitive file references (`RCsection.tcl`, `tabasFN.txt`, `tabasFP.txt`) versus lowercase on-disk names | **[VERIFIED]** Fine on Windows NTFS; would fail on Linux/WSL. |
| Missing `Example4_Frame3D.tcl` | **[VERIFIED]** Official wiki names it; official ZIP does not contain it. |
| Sensitivity commands (`dispBeamColumnWithSensitivity`, `addToParameter`, `sensitivityAlgorithm`, `velSensitivity`/`accSensitivity` recorders) require a compatible OpenSees build | **[ASSUMPTION]** Needs verification once OpenSees is available; modern standard builds may or may not include these. |
| Unit-system inconsistency in Example 4 script header ("kips, in, sec") versus numeric values (`g=9.8`, SI-like geometry) | **[VERIFIED]** Present in the original; must not be altered to hide errors. |
| Ground motion duration (2,650 × 0.02 s ≈ 52.98 s) exceeds analysed duration (25 s) | **[VERIFIED]** From record length and `analyze 2500 0.01`; original behaviour, not an error. |
| Old IfcOpenShell API `settings.USE_PYTHON_OPENCASCADE` used in `ifc2ops_model_export_geometry.py` | **[VERIFIED]** Present in source. **[ASSUMPTION]** This option was removed in newer IfcOpenShell releases; Python 3.8 + era-matched IfcOpenShell will likely be required. |
| `OCC.Core` imports require PythonOCC built for exactly Python 3.8 on Windows | **[VERIFIED]** Imports present; **[ASSUMPTION]** version/ABI matching will be critical. |
| README lists both `pip install opensees` and `pip install openseeswin` plus `openseespy` | **[VERIFIED]** Potential name-conflict/duplicate-package risk; install one at a time and verify imports rather than installing all blindly. |
| `gmsh2opensees` installed from GitHub `main` branch (unpinned) | **[VERIFIED]** API drift is an **[ASSUMPTION]**; pin a commit if reproduction requires it. |
| `EigenValue()` calls `gmsh.fltk.run()` and `gmsh.finalize()`, and `mesh_physical_groups`/`meshing` also open FLTK GUIs with `True` flags | **[VERIFIED]** Headless execution will need a documented local wrapper later; original code unchanged. |
| `Code.py` uses hard-coded relative paths and overwrites `Facade.step`, `model.msh`, `ReportFinal.txt` in the working directory | **[VERIFIED]** Run from the inner repository folder, ideally into a results copy to preserve originals. |

---

## 8. Progression decision

Per the user's STOP condition, Stage 1 (Example 4 run) **cannot proceed yet**: the OpenSees executable is absent and the wiki-named main Tcl script is absent from the official archive. Stage 2 (OpenBIMtoFEM) must not begin until Stage 1 is resolved. No installation was performed in Stage 0, as instructed.
