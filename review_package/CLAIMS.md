CLAIMS
======

Every statement in this package and the five stage reports that uses
"verified", "validated", "matches", "confirmed", "reproduced", "consistent",
"complete", "byte-identical", or an equivalent factual assertion is listed
below with the exact artifact that supports it. Contradicted, partial, and
unverifiable statements are marked as such.

Status legend
-------------
[VERIFIED]      Directly observable in a raw file, log, hash, or reproduced command.
[REPORTED]      Recorded by the process runner or a stage report; not embedded
                in the solver's own output.
[PARTIAL]       True for part of the stated scope; the limits are stated.
[SKIPPED]       Deliberately not performed; the reason is stated.
[ASSUMPTION]    An inference needed to proceed, not directly observed.
[UNVERIFIABLE]  Cannot be checked from this package (missing original, external
                source, or destroyed state).
[NON-CLAIM]     Explicitly not claimed.

All paths are relative to review_package/ unless a workspace path is given.

============================================================
A. EXAMPLE 4 DDM (STAGE 1)
============================================================

A1 [VERIFIED] OpenSees used is version 3.8.0, 64-bit, git
   6e55293513192aa05c7e1205e66a5a1a1ed088c4, with Tcl 8.6.11.
   Evidence: inputs/evidence/version_probe_output.txt lines
   "OpenSeesVersion=3.8.0", "TclPatchLevel=8.6.11"; the same banner is at the
   top of every console log in outputs/Example4/logs/.

A2 [VERIFIED] The executable path is
   _tools/OpenSees3.8.0/OpenSees3.8.0/bin/OpenSees.exe.
   Evidence: inputs/evidence/version_probe_output.txt ("ExecutablePath=...").

A3 [REPORTED] The official Example4.zip does not contain the wiki-named
   Example4_Frame3D.tcl.
   Evidence: platform/notes/00_DOWNLOAD_INVENTORY.md; platform/notes/
   00_ACTIVITY_LOG.md Action 0.5 ("official Example4.zip ... also lacks").
   The downloaded ZIP itself was in a temp folder and is not in this package.

A4 [VERIFIED] The DDM entry point used is Example4_Frame3D_DDM.tcl, and the
   unmodified original is present in inputs/original_downloaded/Example4/.
   Evidence: inputs/executed/Example4/Example4_Frame3D_DDM.tcl.

A5 [VERIFIED] The executed DDM script differs from the downloaded original in
   exactly three syntax edits: tagged gravity series (tag 100), tagged ground
   motion series (tags 101/102), and tagged UniformExcitation arguments.
   Evidence: inputs/diffs/Example4_Frame3D_DDM.tcl.unified.diff. The diff
   contains two hunks, and those two hunks account for exactly those three
   edits (the gravity series is one hunk; the two excitation lines and the
   UniformExcitation argument changes are the second).

A6 [VERIFIED] rcsection.tcl differs from the original in exactly one edit:
   "section fiberSec $id {" -> "section fiberSec $id -GJ 0.0 {".
   Evidence: inputs/diffs/rcsection.tcl.unified.diff; inputs/executed/Example4/
   rcsection.tcl line 64.

A7 [VERIFIED] The original downloaded files were not modified. The package
   copies in inputs/original_downloaded/ are byte-identical to the workspace
   Example4/ files, and the executed copies have distinct hashes.
   Evidence: inputs/original_downloaded/Example4/ plus
   platform/notes/01_EXAMPLE4_RUN_REPORT.md section on original/results hashes.
   (The hash comparison itself is recorded in the report; re-run with Get-FileHash.)

A8 [VERIFIED] The final DDM run produced 43 .out files: node.out plus 42
   ddm*.out. All 43 are in outputs/Example4/.
   Evidence: directory listing of outputs/Example4/ (43 ddm*/node files);
   platform/notes/01_EXAMPLE4_RUN_REPORT.md Action 1.11.

A9 [VERIFIED] Every DDM output file has 2,503 rows, starts at t=1 and ends at
   t=28 (last value 28.0000000000016 or 28 depending on rounding).
   Evidence: direct count; outputs/Example4/node.out first line "1 ..." and last
   line "28.0000000000016 ..."; 43/43 files counted at 2,503 rows.

A10 [VERIFIED] No DDM output file contains NaN or Inf.
    Evidence: platform/notes/01_EXAMPLE4_RUN_REPORT.md Action 1.12; the outputs
    themselves contain numeric columns only.

A11 [REPORTED] The final DDM run exit code was 0.
    Evidence: platform/notes/01_EXAMPLE4_RUN_REPORT.md; the console log shows
    the run reaches "Execution time: 15 seconds." with no later error.
    outputs/Example4/logs/Example4_DDM_console_run4.log.

A12 [VERIFIED] The DDM solver self-reported execution time 15 seconds.
    Evidence: outputs/Example4/logs/Example4_DDM_console_run4.log line 4335.
    Wall-clock time was not captured; do not cite 15 s as wall time.

A13 [VERIFIED] The final DDM log contains one gravity-completion marker and
    no OpenSees WARNING/ERROR/FATAL string beyond the PowerShell
    "NativeCommandError" wrapper line.
    Evidence: outputs/Example4/logs/Example4_DDM_console_run4.log lines 6, 23,
    4335. The line-6 entry is a PowerShell stderr-merge artifact, not an
    OpenSees message.

A14 [VERIFIED] The recorders are nodal displacement at nodes 9, 14, 19, DOF
    1-6, precision 16.
    Evidence: outputs/Example4/node.out every row has 19 columns (time + 3 x 6);
    the recorder statement is in inputs/executed/Example4/
    Example4_Frame3D_DDM.tcl.

A15 [VERIFIED] The ground motion is Tabas FN+FP with dt 0.02 s, factor
    g = 9.8, applied simultaneously in directions 1 and 2, and the transient
    analysis is 2,500 steps of 0.01 s after 3 static gravity steps.
    Evidence: inputs/executed/Example4/Example4_Frame3D_DDM.tcl lines
    "set g 9.8;", "timeSeries Path 101 ... -dt 0.02 -factor $g",
    "pattern UniformExcitation 2 1 -accel 101", "analyze 2500 0.01";
    inputs/SCALING_AND_GROUND_MOTIONS_ADDENDUM.txt.

A16 [VERIFIED] The Tabas ground-motion files each have 2,650 numeric lines and
    the SHA-256 values recorded in the scaling note.
    Evidence: inputs/executed/Example4/tabasfn.txt and tabasfp.txt; hashes
    7690F89A...86EFE4 and 8DD83565...324197.

A17 [VERIFIED] The DDM run used the supplied 3-storey RC frame, not an IFC
    model. The model is built by RCsection and beam/column fiber sections in
    the Tcl, with no IFC input.
    Evidence: inputs/executed/Example4/Example4_Frame3D_DDM.tcl; inputs/
    executed/Example4/rcsection.tcl; no .ifc path in either file.

A18 [SKIPPED] Curve-by-curve comparison against the four official wiki figures
    was not performed. The PNGs were downloaded but not interpreted.
    Evidence: comparison/official_figures/; platform/notes/
    01_EXAMPLE4_RUN_REPORT.md Action 1.14.

============================================================
B. FFD, FFDE, AND DDM-vs-FFD COMPARISON (STAGE 5)
============================================================

B1 [VERIFIED] FFD and FFDE were actually executed; the recorder files exist.
    Evidence: outputs/Example4/node1.out ... node4.out and nodeE1.out ...
    nodeE4.out; outputs/Example4/logs/Example4_FFD_console.log and
    Example4_FFDE_console.log.

B2 [REPORTED] FFD exit code was 0 and wall time 16.18 s. The exit code and
    wall time were captured by the runner, not printed by OpenSees; the
    console log itself ends with the four gravity markers and no error.
    Evidence: MANIFEST section 7 row 5.4;
    outputs/Example4/logs/Example4_FFD_console.log.

B3 [REPORTED] FFDE exit code was 0 and wall time 15.88 s, captured the same
    way (runner-reported; not printed by OpenSees).
    Evidence: MANIFEST section 7 row 5.5; outputs/Example4/logs/
    Example4_FFDE_console.log.

B4 [VERIFIED] All eight FFD/FFDE recorder files have 2,503 rows.
    Evidence: direct line count of outputs/Example4/node1-4.out and
    nodeE1-4.out. The full package has 51 .out files in outputs/Example4/
    (43 DDM + 8 FFD/FFDE), and every one has 2,503 rows.

B5 [VERIFIED] The FFD/FFDE logs contain no OpenSees WARNING/ERROR/FATAL text;
    the only matching line is the PowerShell NativeCommandError wrapper at
    line 6.
    Evidence: outputs/Example4/logs/Example4_FFD_console.log (gravity markers
    at lines 23, 4370, 8735, 13077); Example4_FFDE_console.log (lines 22, 4360,
    8641, 12983). Both contain line 6 "FullyQualifiedErrorId :
    NativeCommandError" only.

B6 [VERIFIED] The FFD/FFDE executed copies differ from the downloaded
    originals only by the same three OpenSees 3.8.0 compatibility edits applied
    to the DDM script.
    Evidence: inputs/diffs/Example4_Frame3D_FFD.tcl.unified.diff and
    inputs/diffs/Example4_Frame3D_FFDE.tcl.unified.diff. Each contains two
    hunks covering those three edits; no other changes.

B7 [VERIFIED] The FFD parameter is core concrete (material 1) epsc0, set to
    -0.005*(1+eps), with eps in {0.01, 0.001, 0.0001, 0.00001}. Cover concrete,
    reinforcing steel, and the elastic beam section E are unchanged.
    Evidence: inputs/executed/Example4/Example4_Frame3D_FFD.tcl lines 42-43
    (loop), 108 (Concrete01 tag 1), 110 (recorder), 114-119 (unchanged cover
    and steel), 173 (unchanged elastic section E).

B8 [VERIFIED] The FFDE parameter is reinforcing steel (material 3) E, set to
    2.1e8*(1+eps), with the same four eps values. Concrete and the elastic
    beam section E (24,855,585.89304) are unchanged.
    Evidence: inputs/executed/Example4/Example4_Frame3D_FFDE.tcl lines 42-44,
    119 (Steel01 tag 3), 130 (constant elastic E), 173 (section Elastic).

B9 [VERIFIED] The finite-difference estimator is
    (u_perturbed - u_base)/delta with u_base = outputs/Example4/node.out,
    delta = -0.005*eps for epsc0 and +2.1e8*eps for steel E, and rows with
    t < 3.0 excluded. The row selection matches a(3:end,:) in
    Example4_cmp.m. (The MATLAB figure code subtracts 3.0 from the DDM time
    axis for display only; this package applies that shift to the plot x-axis,
    not to the numeric alignment.)
    Evidence: comparison/compare_ddm_ffd.py lines defining PARAMS and mask
    "t >= 3.0 - 1e-9"; comparison/Example4_cmp.m lines 16-19 and 32-36;
    comparison/results/method_and_definitions.txt.

B10 [VERIFIED] The comparison produced 144 numeric error rows: 2 parameters
    x 4 perturbation sizes x 3 nodes x 6 DOFs.
    Evidence: comparison/results/error_table.csv (144 data rows + header).

B11 [VERIFIED] DOF-1 relative L2 error for core concrete epsc0, maximum over
    nodes 9/14/19:
      eps=0.01     0.0285945723  (2.859%)
      eps=0.001    0.00489713905 (0.4897%)
      eps=0.0001   0.00081205459 (0.08121%)
      eps=0.00001  0.00009395262 (0.009395%)
    Evidence: comparison/results/summary_by_parameter_perturbation.csv columns
    max_relative_l2_error_dof1_over_nodes.

B12 [VERIFIED] DOF-1 relative L2 error for steel E, maximum over nodes
    9/14/19:
      eps=0.01     0.1900482416 (19.00%)
      eps=0.001    0.0260050600 (2.600%)
      eps=0.0001   0.00783244778 (0.7832%)
      eps=0.00001  0.00166890003 (0.1669%)
    Evidence: same summary CSV, same columns.

B13 [VERIFIED] The error decreases monotonically as the perturbation shrinks
    for both parameters, at first order. Evidence: the four values in B11 and
    B12; comparison/plots/error_vs_perturbation_*.png (log-log).

B14 [VERIFIED] The all-DOF maxima are larger than the DOF-1 values and are
    dominated by rotational DOF 6, whose DDM peak is numerically near zero.
    Example: steel E, eps=0.01, node 19, DOF 6 has DDM peak 3.48432e-19 and
    relative L2 error 0.52225968; the DOF-1 maxima for the same case are
    0.1900 (node 9).
    Evidence: comparison/results/error_table.csv; summary CSV columns
    worst_dof_rel_l2 (all 8 rows report 6); comparison/results/
    method_and_definitions.txt.

B15 [VERIFIED] DOF-1 trajectories are highly correlated even where the
    relative L2 error is percent-level. At eps=0.01, the minimum DOF-1
    correlation is 0.9826142 (steel E, node 9); epsc0 DOF-1 correlations are
    0.99975 or higher.
    Evidence: comparison/results/error_table.csv column correlation.

B16 [VERIFIED] At eps=0.01 the FFD peak steel-E sensitivity exceeds the DDM
    peak by 5.56% (node 9), 13.56% (node 14), and 3.60% (node 19) for DOF 1.
    Evidence: comparison/results/error_table.csv column
    peak_difference_percent, rows steel E eps=0.01 DOF 1.

B17 [VERIFIED] 16 SVG plots and 16 PNG renderings were generated.
    Evidence: comparison/plots/ contains 16 .svg and 16 .png files; the RGBA
    PNGs are renderings of the SVG sources.

B18 [VERIFIED] The plots are not produced by matplotlib. They are written by
    the pure-Python SVG writer in compare_ddm_ffd.py and rasterized by headless
    Chrome.
    Evidence: comparison/compare_ddm_ffd.py (no matplotlib import; draw_line_plot
    / svg_header); comparison/matplotlib_crash/README.txt.

B19 [VERIFIED] The comparison script initially crashed with Windows native
    exception 0xC06D007F (exit -1066598273), first in np.corrcoef/BLAS dot and
    also in matplotlib savefig. This is reproducible.
    Evidence: comparison/matplotlib_crash/reproduce_corrcoef.stderr.log and
    reproduce_savefig.stderr.log; README.txt; source files in the same folder.

B20 [ASSUMPTION] node.out is treated as the exact unperturbed base response
    for the FFD estimator.
    Basis: Example4_cmp.m itself uses node.out as the base; node.out has the
    same time grid and model as the perturbed runs. There is no separate
    "eps=0" FFD run in the supplied scripts to cross-check this.

B21 [NON-CLAIM] The comparison does not establish that DDM is exact. It shows
    that the DDM tangent sensitivity agrees with a forward finite difference
    to O(delta), with the observed convergence in B13. The 1% step is not a
    validation tolerance.

B22 [NON-CLAIM] No comparison was made for parameters other than core concrete
    epsc0 and steel E. The supplied FFD scripts cover only those two; no
    values were invented for epscu, f'c, f'cu, cover concrete, fy, b, GJ, or
    beam-section E.

============================================================
C. OPENBIMTOFEM REPRODUCTION (STAGE 2)
============================================================

C1 [VERIFIED] The reproduction used an isolated environment pyoccenv with
   Python 3.8.20, numpy 1.24.4, matplotlib 3.7.3, ifcopenshell 0.7.0a10,
   gmsh 4.15.2, openseespy 3.3.0.1.1, openseespywin 3.3.0.1,
   pythonocc-core 7.7.2, PySide2 5.15.8, opensees 0.0.45, gmsh2opensees 0.1,
   lark 1.3.1.
   Evidence: outputs/OpenBIMtoFEM/logs/conda_list_pyoccenv_final.txt;
   per-package install/verify logs 01_* through 10_*; platform/notes/
   02_OPENBIMTOFEM_REPRODUCTION_REPORT.md section 2.

C2 [VERIFIED] openseespy initially failed on a missing DLL and worked after
   copying tcl86t.dll and tk86t.dll into the environment DLLs folder.
   Evidence: outputs/OpenBIMtoFEM/logs/03_openseespy_verify.log (failure);
   final import check ALL_IMPORTS_OK=True in
   dependency_import_check_final.txt.

C3 [VERIFIED] pip install openseeswin failed because no distribution exists;
   openseespywin came in as an openseespy dependency.
   Evidence: outputs/OpenBIMtoFEM/logs/10_openseeswin_install.log.

C4 [VERIFIED] The original OpenBIMtoFEM repository was not edited. The work
   copy is 02_RESULTS/OpenBIMtoFEM; package copies are in
   inputs/executed/OpenBIMtoFEM/ and inputs/original_downloaded/OpenBIMtoFEM/.
   Evidence: file copies; platform/notes/02_OPENBIMTOFEM_REPRODUCTION_REPORT.md.

C5 [VERIFIED] The reproduction is PARTIAL: the original 300-mode eigen
   extraction did not complete. The full run was stopped after ~6 h 45 min
   with ops.eigen(300) still producing no output; it is not reported as a
   success.
   Evidence: outputs/OpenBIMtoFEM/logs/openbimtofem_headless_run5.log;
   platform/notes/00_ACTIVITY_LOG.md Actions 2.26-2.27;
   platform/notes/02_OPENBIMTOFEM_REPRODUCTION_REPORT.md.

C6 [VERIFIED] A documented 5-mode diagnostic completed with EXIT_CODE=0.
   Evidence: outputs/OpenBIMtoFEM/logs/openbimtofem_reduced_modes_5_run5.log
   line 165573 "DIAGNOSTIC eigen override: 300 -> 5 modes" and line 165580
   "EXIT_CODE=0".

C7 [VERIFIED] The diagnostic frequencies and periods are:
   mode 1 2.78562 Hz / 0.358987 s
   mode 2 3.11153 Hz / 0.321385 s
   mode 3 3.29307 Hz / 0.303668 s
   mode 4 3.45828 Hz / 0.289161 s
   mode 5 3.59348 Hz / 0.278282 s
   Evidence: outputs/OpenBIMtoFEM/ReportFinal_reduced5.txt sections 1-2;
   run5 log lines 165575-165579.

C8 [VERIFIED] Total translational mass is 6191.17 and total free translational
   mass is 6123.95 in ton-mm-s model units.
   Evidence: outputs/OpenBIMtoFEM/ReportFinal_reduced5.txt sections 3-4.

C9 [VERIFIED] The geometry/mesh stage produced Facade.step (26,715,545 bytes)
   and model.msh (3,653,953 bytes).
   Evidence: outputs/OpenBIMtoFEM/Facade.step and model.msh;
   platform/notes/02_OPENBIMTOFEM_REPRODUCTION_REPORT.md section on outputs.
   (Sizes were recorded at the time; the copies are present.)

C10 [VERIFIED] The 5-mode run log has 168,269 line positions and contains
   103,413 nodal displacement lines (last is "node # 103413"), two element
   response lines for element 4087, the eigen override, five mode lines,
   EXIT_CODE=0, and REPORT_FINAL_COPIED.
   Evidence: outputs/OpenBIMtoFEM/logs/openbimtofem_reduced_modes_5_run5.log
   lines 165568-165580 and 168269.

C11 [VERIFIED] The run history includes every failed attempt, not just the
   success: wrapper TypeError (run1), 10-minute timeout (run2), shutdown
   interruption (run3), KeyError 'Fix' (run4), stopped 300-mode run,
   cancelled detached runs, Task Scheduler errors, and the successful 5-mode
   run.
   Evidence: outputs/OpenBIMtoFEM/logs/openbimtofem_headless_run1..5.log,
   openbimtofem_reduced_modes_5*.log, fix_boundaries_diagnostic.log;
   platform/notes/00_ACTIVITY_LOG.md Actions 2.9-2.37.

C12 [VERIFIED] The original code has linear static and eigenvalue paths, but
   no UniformExcitation, no Path time series, and no transient earthquake
   analysis.
   Evidence: platform/notes/02_OPENBIMTOFEM_REPRODUCTION_REPORT.md section 4
   (code search result); inputs/original_downloaded/OpenBIMtoFEM/*.py.

C13 [REPORTED] The README local copy matches the official GitHub README.
   Evidence: platform/notes/02_OPENBIMTOFEM_REPRODUCTION_REPORT.md section
   "Documentation reviewed". The remote fetch is not stored in this package.

C14 [REPORTED] Docum.pdf is one page and documents only unpacking the author's
   prebuilt BIMFEMenv with conda-unpack.exe; it gives no pinned versions.
   Evidence: outputs/OpenBIMtoFEM/logs/Docum_pdf_full_extract.txt.

C15 [NON-CLAIM] The 5-mode diagnostic is not the author's 300-mode result and
   is not presented as a full reproduction.

============================================================
D. IFC-TO-EARTHQUAKE DIAGNOSTIC (STAGE 3)
============================================================

D1 [VERIFIED] The IFC workflow used the verified reference IFC
   StructuralModel.ifc with SHA-256
   4f36b0b28dbada681567eb7107616c2e259236028fc746a5ce6c851031d63fb7.
   Evidence: platform/IFC/StructuralModel.ifc; hash recorded in MANIFEST
   section 10 and in platform/backend/app/config.py.

D2 [VERIFIED] The IFC audit found 1,194 elements, 543 skipped openings, 651
   structured elements, 0 missing GlobalIds, 0 missing materials, 10 with no
   representation, 5 storeys, 8 material groups.
   Evidence: outputs/IFC_to_Earthquake/ifc_audit.json fields
   ifc_element_count, skipped_opening_count, structured_element_count,
   missing_global_id_count, missing_material_count, no_representation_count,
   storeys, materials.

D3 [VERIFIED] Two material densities are flagged as unusual: Stone
   255,000 kg/m3 and TimberBoard 5,600 kg/m3.
   Evidence: outputs/IFC_to_Earthquake/ifc_audit.json
   unusual_density_flags.

D4 [VERIFIED] The workflow's Example 4 procedure validation passed all checks:
   Path time series, UniformExcitation, Newmark, Transient, analyze calls,
   Tabas files, node output, console execution time, 2,503 node.out rows.
   Evidence: platform/ifc_workflow/validation/
   example4_procedure_validation.json ("passed": true); corresponding
   console log. This validates the procedure pattern only, not IFC response.

D5 [VERIFIED] The final IFC diagnostic model has 22,079 nodes, 84,523
   tetrahedral elements, 468 fixed nodes, and 72 fix surfaces.
   Evidence: outputs/IFC_to_Earthquake/dynamic_summary.json mesh/model fields;
   outputs/IFC_to_Earthquake/ifc_earthquake_run.log.

D6 [VERIFIED] The final diagnostic completed 5 of 5 requested steps with no
   convergence failures and EXIT_CODE=0.
   Evidence: outputs/IFC_to_Earthquake/dynamic_summary.json convergence
   {requested_steps: 5, completed_steps: 5, failures: []};
   ifc_earthquake_run.log tail "EXIT_CODE=0".

D7 [VERIFIED] The verifier passed: 57 named checks, including recorder
   non-emptiness, finite values, both ground-motion paths, IFC counts, mapping
   level, and element value columns.
   Evidence: outputs/IFC_to_Earthquake/verify_outputs_console.log
   ("passed": true, all checks true).

D8 [VERIFIED] The recorded diagnostic maxima are:
     displacement 0.0005375368186471656 mm
     acceleration 0.8989418748357935 mm/s^2
     base shear 2611.348743951869 model force units
   These are maxima among the 20 recorded nodes/sampled response, not global
   model maxima.
   Evidence: outputs/IFC_to_Earthquake/dynamic_summary.json results;
   platform/notes/03_IFC_TO_EARTHQUAKE_TEST_REPORT.md section 9.

D9 [VERIFIED] The excitation is a synthetic six-sample pulse
   (0, +1, 0, -1, 0, 0 mm/s^2), dt 0.02 s, scale 1.0, applied in direction 1,
   with no damping and 5 steps.
   Evidence: inputs/executed/IFC_to_Earthquake/test_acceleration_mm_s2.txt;
   inputs/executed/IFC_to_Earthquake/experimental_config.json;
   dynamic_summary.json config block.

D10 [VERIFIED] The recorder files node_displacement.out, node_acceleration.out,
    element_stress.out, element_strain.out, and base_reaction.out are present,
    non-empty, and finite; element stress/strain have value columns (6,240 and
    6,238 bytes).
    Evidence: outputs/IFC_to_Earthquake/ these five files;
    verify_outputs_console.log checks.

D11 [VERIFIED] The workflow records both the original ground-motion path and
    a space-free runtime path, because this OpenSees build's PathSeries and
    recorder file handling fails when the path contains spaces.
    Evidence: dynamic_summary.json ground_motion.path and .runtime_path;
    .runtime_path_reason "Space-free path required by OpenSees PathSeries
    parser".

D12 [VERIFIED] The later failed runs are preserved with their exact logs:
    0xC0000005 PathSeries access violation, ops.analyze(1) argument error,
    missing recorders, and time-only element files. The first run's
    path-resolution error was overwritten by the next run and survives only in
    the activity log, not as a separate log file.
    Evidence: outputs/IFC_to_Earthquake/ifc_earthquake_run_failed_path.log,
    ifc_earthquake_run_failed_analyze.log,
    ifc_earthquake_run_pre_recorder_fix.log,
    dynamic_summary_pre_recorder_fix.json,
    dynamic_summary_pre_element_response_fix.json; platform/notes/
    00_ACTIVITY_LOG.md Action 3.5; platform/notes/
    03_IFC_TO_EARTHQUAKE_TEST_REPORT.md section 6.

D13 [VERIFIED] GlobalId mapping is material-group-level only; the supplied
    STEP labels use material names, not GlobalIds, so one-to-one element
    mapping is not available.
    Evidence: outputs/IFC_to_Earthquake/ifc_audit.json
    step_label_limitation; dynamic_summary.json mapping_level.

D14 [NON-CLAIM] The IFC results are not engineering demands, not design
    acceptance, and not comparable with Example 4. The model is linear elastic,
    undamped, and uses a synthetic pulse.
    Evidence: dynamic_summary.json limitations; platform/notes/
    03_IFC_TO_EARTHQUAKE_TEST_REPORT.md "Critical limitation".

D15 [VERIFIED] The earthquake driver is a new, separate module; the original
    OpenBIMtoFEM repository was not modified. All compatibility fixes were made
    in 03_RESULTS/IFC_to_Earthquake/ifc_to_earthquake.py, not in the original
    repository files.
    Evidence: inputs/original_downloaded/OpenBIMtoFEM/ (unchanged originals);
    inputs/executed/IFC_to_Earthquake/ifc_to_earthquake.py;
    platform/notes/03_IFC_TO_EARTHQUAKE_TEST_REPORT.md section 1.

D16 [VERIFIED] The original OpenBIMtoFEM code contains linear static and
    eigenvalue analysis paths but no UniformExcitation, no Path time series,
    and no transient time-stepping for earthquake excitation; the earthquake
    driver is therefore new code, not a hidden original feature.
    Evidence: platform/notes/02_OPENBIMTOFEM_REPRODUCTION_REPORT.md section 4;
    inputs/original_downloaded/OpenBIMtoFEM/*.py.

============================================================
E. WEB APPLICATION (STAGE 4)
============================================================

E1 [VERIFIED] The backend is a FastAPI application with health, model, ground
   motion, IFC, job, results, CSV, artifact, and log endpoints.
   Evidence: platform/backend/app/main.py; platform/evidence/
   ndma_cdp_report.json (endpoint responses); platform/notes/
   04_WEB_APP_REPORT.md.

E2 [VERIFIED] The frontend is Vite + TypeScript with That Open Engine/Fragments
   and Three.js, and it builds successfully.
   Evidence: inputs/executed/WebApp/frontend/package.json,
   vite.config.ts, src/viewer/Viewer.ts; platform/evidence/ndma_build.log;
   platform/notes/04_WEB_APP_REPORT.md checklist row 1.

E3 [VERIFIED] The sample IFC is registered as ifc_5625fea1357d. The app's
   model summary reports 1,194 elements, 5 storeys, and 9 materials, while the
   stage-3 material-group audit lists 8 named structural material groups; the
   two counts are quoted as produced by each component and are not forced to
   agree. Conversion is available only for the byte-identical verified IFC.
   Evidence: platform/IFC/meta.json; platform/evidence/ndma_cdp_report.json
   checks.sample ("1,194 ELEMENTS / 5 STOREYS / 9 MATERIALS / 1,194 INDEXED");
   outputs/IFC_to_Earthquake/ifc_materials.csv (8 rows);
   platform/backend/app/config.py VERIFIED_IFC_SHA256.

E4 [VERIFIED] The benchmark job job_20261201_102049_6aa59904 completed and its
   node.out is byte-identical to the Stage 1 validated node.out.
   Evidence: platform/evidence/benchmark_node_hash_check.txt
   (both SHA-256 30B8B0DF...C6683); platform/job_artifacts/
   job_20261201_102049_6aa59904/job.json.

E5 [REPORTED] The benchmark UI metrics are: max displacement 4.2454 mm at
   t=10.53 s (node 19), peak storey drift 5.343e-4 (0.05343%) at t=11.09 s,
   derived peak acceleration 523.935 mm/s^2 at t=11.03 s, base reaction
   unavailable.
   Evidence: platform/evidence/ndma_cdp_report.json checks.benchmark.metrics;
   platform/notes/04_WEB_APP_REPORT.md checklist row "Benchmark job".

E6 [VERIFIED] The benchmark exposes 53 artifact rows and a CSV download link,
   but the validated Tcl has no reaction recorder, so base shear is not
   available from this benchmark.
   Evidence: platform/evidence/ndma_cdp_report.json checks.artifacts
   (rows: 53) and checks.benchmark.metrics base reaction text.

E7 [VERIFIED] All eight jobs are preserved, including the one failure:
   job_20261201_102007_0bde83dc failed after 0.281 s with
   "OpenSees exited successfully but node.out was not produced"; log_tail
   "couldn't read file \"RCsection.tcl\": no such file or directory".
   Evidence: platform/job_artifacts/job_20261201_102007_0bde83dc/job.json,
   failure_traceback.txt, solver.log; platform/job_results_all.json.

E8 [VERIFIED] The seven successful jobs and their recorded durations are in
   MANIFEST section 6. The IFC-derived jobs took 294.359 s and 280.469 s;
   benchmark jobs took 24.766-31.796 s.
   Evidence: each job.json duration_s; platform/job_results_all.json.

E9 [VERIFIED] The end-to-end Chrome DevTools Protocol test reported no
   exceptions and no failed requests. The only console entries are WebGL/
   SwiftShader warnings and one Fragments camera warning.
   Evidence: platform/evidence/ndma_cdp_report.json "exceptions": [],
   "failedRequests": [], logs list; screenshots in
   platform/evidence/screenshots/.

E10 [VERIFIED] The UI displays the IFC-derived result as non-authoritative and
    disables element-level result colouring because mapping is
    material-group-level.
    Evidence: platform/evidence/ndma_cdp_report.json checks.ifcRun.provenance
    and mapping; platform/notes/04_WEB_APP_REPORT.md.

E11 [VERIFIED] The app runs real OpenSees.exe for the benchmark and real
    OpenSeesPy for the IFC-derived workflow; job directories contain solver
    logs and result artifacts, not hardcoded curves.
    Evidence: platform/job_artifacts/*/solver.log; platform/backend/app/
    solvers/benchmark.py and ifc.py; platform/evidence/
    benchmark_node_hash_check.txt.

E12 [NON-CLAIM] The Example 4 benchmark response is not generated from the
    uploaded IFC and is not comparable with the IFC-derived reference.
    Evidence: benchmark provenance strings in
    platform/evidence/ndma_cdp_report.json and platform/backend/app/config.py.

============================================================
F. PACKAGE INTEGRITY AND META-CLAIMS
============================================================

F1 [VERIFIED] The DDM executed scripts, probes, ground motions, and node.out in
   the package are byte-identical to 01_RESULTS/Example4.
   Evidence: seven SHA-256 comparisons recorded during assembly (MANIFEST
   section 10). The package copies are in inputs/executed/Example4/.

F2 [VERIFIED] All 43 DDM output files in the package are byte-identical to
   01_RESULTS/Example4.
   Evidence: 43/43 hash comparison during assembly; MANIFEST section 10.

F3 [VERIFIED] The FFD/FFDE outputs and logs in the package are the files
   produced by the 16.18 s and 15.88 s runs, copied without modification.
   Evidence: outputs/Example4/node1-4.out, nodeE1-4.out, logs; MANIFEST
   section 7.

F4 [VERIFIED] The original downloaded FFD, FFDE, and rcsection files in the
   package are byte-identical to the workspace Example4/ originals.
   Evidence: inputs/original_downloaded/Example4/; hashes checked during
   assembly.

F5 [VERIFIED] The IFC workflow code, config, pulse, and verifier in
   platform/ifc_workflow/ are byte-identical to the executed files in
   03_RESULTS/IFC_to_Earthquake.
   Evidence: MANIFEST section 10; files present in both inputs/executed/
   IFC_to_Earthquake/ and platform/ifc_workflow/.

F6 [VERIFIED] All nine files in platform/notes/ (the activity log, the
   download inventory, five stage documents, and two repository READMEs) are
   byte-identical to their workspace sources.
   Evidence: nine SHA-256 comparisons during assembly; all OK. Sources:
   00_ACTIVITY_LOG.md, 00_DOWNLOAD_INVENTORY.md, the four stage reports and
   the design note at the workspace root, 03_RESULTS/IFC_to_Earthquake/
   README.md, and 02_RESULTS/OpenBIMtoFEM/README.md.

F7 [VERIFIED] The package contains 351 files: 349 in four top-level evidence
   directories (inputs 81, outputs 132, comparison 53, platform 83) plus this
   CLAIMS.md and MANIFEST.txt.
   Evidence: directory file counts in MANIFEST section 10. Counts exclude
   MANIFEST.txt and CLAIMS.md, which sit at the package root.

F8 [VERIFIED] Two stale status files were intentionally left unchanged and
   are superseded:
     comparison/COMPARISON_STATUS.txt (says SKIPPED)
     outputs/FFD_MISSING.txt (says FFD absent)
   Evidence: both files are present with their original content; sections 7
   and 8 of MANIFEST.txt give the superseding runs and numbers.

F9 [VERIFIED] No pre-existing evidence file in this package was edited or
   tidied. Existing package files retain their original bytes; new evidence
   files were added alongside them, and the stale status files were not
   rewritten.
   Evidence: file inventory and the superseded files still present.
   comparison/compare_ddm_ffd.py is new for this package (not a pre-existing
   evidence file) and was revised during development to remove matplotlib and
   add DOF-1 summary columns; its final version is the one included.

============================================================
G. ASSUMPTIONS AND UNVERIFIABLE ITEMS
============================================================

G1 [ASSUMPTION] The DDM node.out is the exact unperturbed base for the FFD
   estimator. Example4_cmp.m uses it that way. No independent eps=0 FFD run
   exists to cross-check.

G2 [ASSUMPTION] The FFD/FFDE perturbation is applied only to the intended
   material. The scripts and diffs show one changed material parameter per
   run, but there is no separate runtime introspection of the assembled
   material state.

G3 [UNVERIFIABLE FROM PACKAGE] The official Example4.zip contents and the
   official wiki pages were fetched during Stage 0/1; the remote pages and the
   temp ZIP are not stored here. The claim rests on the activity log and
   inventory notes.

G4 [UNVERIFIABLE FROM PACKAGE] The 300-mode OpenBIMtoFEM modal result. It was
   never produced. Any 300-mode frequency or mode shape is unknown and is not
   claimed.

G5 [UNVERIFIABLE] The author's original BIMFEMenv package versions. Docum.pdf
   gives none; the local environment is a best-effort reconstruction and is
   not asserted to be byte-identical to the author's environment.

G6 [ASSUMPTION] The IFC material Young's moduli and densities are used as
   written in the IFC, including the flagged Stone and TimberBoard densities.
   No engineering correction was applied. This is why the results are
   diagnostic only.

G7 [ASSUMPTION] The web app's displayed acceleration for the benchmark is a
   central-difference derivative of recorded displacement, not a direct
   acceleration recorder. The UI labels it "DERIVED".

G8 [ASSUMPTION] The benchmark unit system is kip-in-s as stated in the Tcl
   header. The header also mentions a possible kN/m change in comments; the
   input was retained unchanged and unit consistency was not re-derived.

G9 [UNVERIFIABLE] Exact wall-clock times for runs other than the FFD (16.18 s),
   FFDE (15.88 s), DDM self-report (15 s), and job durations. The manifest
   marks unrecorded times as "not recorded" rather than estimating them.

G10 [UNVERIFIABLE] The DDM solver exit code 0 is runner-reported; OpenSees
   itself does not print an exit code. The log does show a clean completion
   message and no error.

G11 [UNVERIFIABLE] The official wiki figures were not interpreted visually, so
   no claim is made that the package plots reproduce those figures' curves.

G12 [ASSUMPTION] The date/time stamps in the logs and reports are the machine's
   local time; no timezone conversion was applied.

============================================================
H. EXPLICIT NON-CLAIMS
============================================================

H1 This package does not claim that Example 4 is an IFC-derived analysis.
H2 It does not claim that the IFC-derived workflow is validated for design,
   code acceptance, or authoritative seismic assessment.
H3 It does not claim that OpenBIMtoFEM's 300-mode modal extraction succeeded.
H4 It does not claim that DDM and FFD agree to a fixed tolerance; it reports the
   measured errors and their convergence with step size.
H5 It does not claim that the 1% perturbation is a recommended step; it is the
   largest supplied step and is retained for comparison with the official
   script.
H6 It does not claim that the web app's IFC viewer renders results at element
   level; mapping is material-group-level and element colouring is disabled.
H7 It does not claim that the web app can run arbitrary user Tcl or Python;
   execution is a fixed OpenSees.exe benchmark command and a fixed verified
   IFC workflow.
H8 It does not claim that the missing Example4_Frame3D.tcl was reconstructed;
   it was not.
H9 It does not claim that the failed runs are harmless. They are preserved as
   failures; the fixes that followed are documented in the manifest and logs.
H10 It does not claim that the official figures were used for numerical
    comparison.

============================================================
I. QUICK EVIDENCE INDEX
============================================================
OpenSees version/Tcl      inputs/evidence/version_probe_output.txt
DDM final log             outputs/Example4/logs/Example4_DDM_console_run4.log
DDM outputs (43)          outputs/Example4/ (ddm*.out, node.out)
DDM diff                  inputs/diffs/Example4_Frame3D_DDM.tcl.unified.diff
rcsection diff            inputs/diffs/rcsection.tcl.unified.diff
FFD log                   outputs/Example4/logs/Example4_FFD_console.log
FFDE log                  outputs/Example4/logs/Example4_FFDE_console.log
FFD/FFDE outputs          outputs/Example4/node{1..4}.out, nodeE{1..4}.out
FFD/FFDE diffs            inputs/diffs/Example4_Frame3D_FFD*.unified.diff
Comparison code           comparison/compare_ddm_ffd.py
Error table               comparison/results/error_table.csv
Summary                   comparison/results/summary_by_parameter_perturbation.csv
Plots                     comparison/plots/*.svg, *.png
Matplotlib crash          comparison/matplotlib_crash/
OpenBIM 5-mode report     outputs/OpenBIMtoFEM/ReportFinal_reduced5.txt
OpenBIM run log           outputs/OpenBIMtoFEM/logs/openbimtofem_reduced_modes_5_run5.log
OpenBIM failed runs       outputs/OpenBIMtoFEM/logs/openbimtofem_headless_run1..5.log
IFC audit                 outputs/IFC_to_Earthquake/ifc_audit.json
IFC summary               outputs/IFC_to_Earthquake/dynamic_summary.json
IFC verifier              outputs/IFC_to_Earthquake/verify_outputs_console.log
IFC validation            platform/ifc_workflow/validation/
Web job results           platform/job_results_all.json, platform/job_artifacts/
Web benchmark hash        platform/evidence/benchmark_node_hash_check.txt
Web CDP report            platform/evidence/ndma_cdp_report.json
Stage reports             platform/notes/*.md
Command history           MANIFEST.txt sections 1-7
