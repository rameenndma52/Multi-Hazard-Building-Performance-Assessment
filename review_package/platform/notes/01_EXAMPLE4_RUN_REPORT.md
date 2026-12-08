# 01 — Example 4 Run Report

**Date:** 2026-11-25  
**Project root:** `C:\Rameen\Multi-Hazard Building Performance Assessment`  
**Stage:** 1 — reproduce the supplied OpenSees Example 4 earthquake/sensitivity analysis  
**Status:** **COMPLETE.** The DDM analysis finished, exited with code 0, and produced all 43 expected recorder files.  
**Original downloaded files:** **not modified.**

> **Evidence convention:** **[VERIFIED]** = directly observed in a file, console log, or official page. **[REPORTED]** = recorded during execution by the process runner but not embedded in the OpenSees log itself. **[ASSUMPTION]** = inference, not directly confirmed.

---

## 1. Scope and entry-point decision

The official wiki names `Example4_Frame3D.tcl` as the main script, but that file is absent from both the local `Example4\` folder and a freshly downloaded official `Example4.zip`. This was verified in Stage 0 and recorded in `00_DOWNLOAD_INVENTORY.md`.

After being informed of this, the user selected **“Install OpenSees, run DDM”**. Therefore:

- **[VERIFIED]** Executable entry point used: `Example4_Frame3D_DDM.tcl`.
- **[VERIFIED]** It is the supplied script containing the full 3-D RC frame model, bidirectional Tabas excitation, and the 14 DDM sensitivity recorder families.
- **[VERIFIED]** The wiki-named `Example4_Frame3D.tcl` was **not** created or substituted with a fabricated file.

The original `Example4\` folder remains untouched. All executed or modified files are in `01_RESULTS\Example4\`.

---

## 2. Software installed and verified

| Item | Value |
|---|---|
| OpenSees archive | `https://opensees.berkeley.edu/OpenSees/code/OpenSees3.8.0-x64.exe.zip` |
| Downloaded archive | `C:\Users\PC\AppData\Local\Temp\opencode\OpenSees3.8.0-x64.exe.zip` |
| Archive size | 37,546,324 bytes **[VERIFIED]** |
| Archive SHA-256 | `5E37A5A95C645E31C7700CE6EC5B08C178BAEDC83241F7CBE10EF10CF6A4FB41` **[VERIFIED]** |
| Install location | `C:\Rameen\Multi-Hazard Building Performance Assessment\_tools\OpenSees3.8.0\` |
| Executable | `C:\Rameen\Multi-Hazard Building Performance Assessment\_tools\OpenSees3.8.0\OpenSees3.8.0\bin\OpenSees.exe` |
| Version banner | `Version 3.8.0 64-Bit (6e55293513192aa05c7e1205e66a5a1a1ed088c4)` **[VERIFIED]** |
| Embedded Tcl | `8.6.11` **[VERIFIED]** |

No packages were installed into a system Python environment. OpenSees was installed only under `_tools\`.

---

## 3. Execution setup

### 3.1 Working directory

```text
C:\Rameen\Multi-Hazard Building Performance Assessment\01_RESULTS\Example4
```

The following required inputs were copied into this results folder:

| File | Size (bytes) | Role |
|---|---:|---|
| `Example4_Frame3D_DDM.tcl` | 28,492 in results copy | Executed script (compatibility-fixed copy) |
| `rcsection.tcl` | 3,829 in results copy | Sourced RC fiber-section procedure (compatibility-fixed copy) |
| `tabasfn.txt` | 35,450 | Tabas fault-normal acceleration record |
| `tabasfp.txt` | 35,450 | Tabas fault-parallel acceleration record |

Original sizes remain 28,485 bytes and 3,821 bytes for the corresponding original Tcl files; those originals were not edited.

### 3.2 Command form

The final successful run used the OpenSees executable above with the results-copy DDM script as its input file, from the working directory above. Combined stdout/stderr was captured with PowerShell `Tee-Object`:

```powershell
& $exe $script 2>&1 | Tee-Object -FilePath 'Example4_DDM_console_run4.log'
```

- **Final console log:** `01_RESULTS\Example4\Example4_DDM_console_run4.log` (617,892 bytes; 4,335 lines; UTF-16 LE) **[VERIFIED]**
- **Process exit code:** `0` **[REPORTED by the execution runner]**

---

## 4. Minimum compatibility fixes applied

These changes were made **only** to the results working copies. No engineering parameters, geometry, material values, units, record scaling, time steps, algorithm settings, convergence tolerances, or recorder definitions were changed.

### 4.1 `rcsection.tcl`

Original:

```tcl
section fiberSec $id {
```

Results copy:

```tcl
section fiberSec $id -GJ 0.0 {
```

Reason: OpenSees 3.8.0 requires torsion information for a 3-D fiber section. The added `-GJ 0.0` supplies zero section torsion; the original `Aggregator` torsion definition still governs the assembled section. This addresses the observed error:

```text
WARNING - no torsion specified for 3D fiber section, use -GJ or -torsion
FiberSection3d: 1
```

### 4.2 `Example4_Frame3D_DDM.tcl` — gravity time series

Original inline series passed where a time-series tag was expected:

```tcl
pattern Plain 1 {Series -time {0.0 2.0 100000.0} -values {0.0 1.0 1.0} } {
```

Results copy:

```tcl
timeSeries Path 100 -time {0.0 2.0 100000.0} -values {0.0 1.0 1.0}
pattern Plain 1 100 {
```

Reason: OpenSees 3.8.0 rejected the inline series with `tag is not specified` / `expected integer but got "-time"`.

### 4.3 `Example4_Frame3D_DDM.tcl` — excitation series

Original variables held inline `Path ...` strings passed directly to `UniformExcitation`. Results copy defines tagged series first:

```tcl
timeSeries Path 101 -filePath tabasFN.txt -dt 0.02 -factor $g
timeSeries Path 102 -filePath tabasFP.txt -dt 0.02 -factor $g
pattern UniformExcitation 2 1 -accel 101
pattern UniformExcitation 3 2 -accel 102
```

Reason: OpenSees 3.8.0 rejected the inline series with `tag is not specified` / `expected integer but got "-filePath"`. The file paths, `-dt 0.02`, `-factor $g`, excitation directions, and pattern tags are unchanged.

Two small probe scripts, `syntax_probe.tcl` and `excitation_probe.tcl`, were created in the results folder only and used to confirm the modern tagged-series syntax before the final run.

### 4.4 Hash record of edited copies

| File | Size (bytes) | SHA-256 |
|---|---:|---|
| Original `Example4\Example4_Frame3D_DDM.tcl` | 28,485 | `4379B7F40195360A8C6069C25A07C6B7F409EDF0BDF9B70FA0A68F2152445E5A` |
| Results `Example4_Frame3D_DDM.tcl` | 28,492 | `112F1DB848B99728ECF87A0502BD7DF812115CB90E202E1DCB7F49C51527DDAB` |
| Original `Example4\rcsection.tcl` | 3,821 | `AFD1274EB29699C9817B03AAECAB2E7F67CE8A313CD2BF6BF47A3C0A3768A3F4` |
| Results `rcsection.tcl` | 3,829 | `683869E6E07DDCC1F56952D21BDBE168416CD00229DC47E93B4F55C105671906` |

---

## 5. Model and analysis settings actually executed

All values below were read from the executed results copy and are unchanged from the original script except for the syntax fixes in section 4.

| Setting | Value |
|---|---|
| Model | 3-D, three-story, one-bay RC frame with rigid diaphragms |
| Header unit comment | `Units: kips, in, sec` **[VERIFIED]** |
| Apparent numeric convention | SI-like (`g = 9.8`, geometry `3.6576`, `6.096`, `0.4572`) **[ASSUMPTION from source values]** |
| Story height / bay widths / column width | `h = 3.6576`, `bx = by = 6.096`, `d = 0.4572` |
| Gravity pattern | `pattern Plain 1`, ramped with tagged `Path` series from 0 to 1 by pseudo-time 2.0 |
| Gravity analysis | `analyze 3`, `LoadControl 1 1 1 1`, `algorithm Newton`, `test EnergyIncr` |
| Ground motion | `tabasFN.txt` in direction 1 and `tabasFP.txt` in direction 2 |
| Ground-motion series | `Path -dt 0.02 -factor 9.8` |
| Record length | 2,650 numeric samples per record = 52.98 s available **[VERIFIED]** |
| Transient analysis | `analyze 2500 0.01` = 25.0 s of dynamic response |
| Time integrator | Newmark `0.55 0.275625` |
| Sensitivity algorithm | `sensitivityAlgorithm -computeAtEachStep` |
| Recorder nodes | 9, 14, 19 |
| Recorder DOFs | 1–6 |
| Response recorder | `node.out`, `-time`, `-precision 16 disp` |
| Sensitivity recorders | 14 parameter families × 3 nodes = 42 files |

Because the three gravity steps advance pseudo-time from 1 to 3, the transient response is recorded from time 3.0 to 28.0 s. **[VERIFIED from recorder time columns]**

---

## 6. Run history

| Run | Log | Outcome |
|---|---|---|
| 1 | `Example4_DDM_console.log` | Stopped at section creation: missing torsion for 3-D fiber section. |
| 2 | `Example4_DDM_console_run2.log` | Stopped at gravity pattern: inline `Series` no longer accepted as a pattern time-series argument. |
| 3 | `Example4_DDM_console_run3.log` | Stopped at excitation: inline `Path` strings no longer accepted directly by `UniformExcitation`. |
| 4 | `Example4_DDM_console_run4.log` | **Completed.** Gravity marker, full transient analysis, and execution-time marker present; exit code 0. |

All failed-run logs were retained for audit. The final log is the authoritative successful run capture.

### 6.1 Completion evidence in the final log

The following lines are present in `Example4_DDM_console_run4.log`:

```text
Version 3.8.0 64-Bit (6e55293513192aa05c7e1205e66a5a1a1ed088c4)
soil gravity nonlinear analysis completed ...
Execution time: 15 seconds.
```

Additional verification:

| Check | Result |
|---|---|
| OpenSees `WARNING` lines | 0 **[VERIFIED]** |
| OpenSees `ERROR` / `FATAL` lines | 0 **[VERIFIED]** |
| Convergence-failure lines | 0 **[VERIFIED]** |
| `tag is not specified` / `no torsion specified` in final log | 0 **[VERIFIED]** |
| `NativeCommandError` wrapper lines | 1 at log start; PowerShell wrapper caused by merging stderr, **not** an OpenSees analysis failure **[VERIFIED]** |
| `CTestEnergyIncr::test()` diagnostic lines | Many; normal iteration diagnostics, not failures **[VERIFIED]** |

---

## 7. Output verification

### 7.1 File count and integrity

- **[VERIFIED]** 43 `.out` files generated in `01_RESULTS\Example4\`.
- **[VERIFIED]** Total size of `.out` files: 4,975,056 bytes.
- **[VERIFIED]** Every `.out` file has **2,503 rows**: 3 gravity-step rows + 2,500 transient-step rows.
- **[VERIFIED]** Every `.out` file starts at recorder time `1` and ends at recorder time `28`.
- **[VERIFIED]** No `NaN` or `Inf` strings were found in any `.out` file.

### 7.2 Expected families present

| Response file | Sensitivity families (each at nodes 9, 14, 19) |
|---|---|
| `node.out` | nodal displacements (not a sensitivity family) |
| `ddmCore9/14/19epsco.out` | core concrete `epsc0` |
| `ddmCore9/14/19fc.out` | core concrete `fc` |
| `ddmCore9/14/19epscu.out` | core concrete `epscu` |
| `ddmCore9/14/19fcu.out` | core concrete `fcu` |
| `ddmCover9/14/19epsco.out` | cover concrete `epsc0` |
| `ddmCover9/14/19fc.out` | cover concrete `fc` |
| `ddmCover9/14/19epscu.out` | cover concrete `epscu` |
| `ddmCover9/14/19fcu.out` | cover concrete `fcu` |
| `ddmSteel9/14/19fy.out` | steel `fy` |
| `ddmSteel9/14/19E.out` | steel `E` |
| `ddmSteel9/14/19b.out` | steel `b` |
| `ddm9/14/19GJ.out` | section torsion `GJ` |
| `ddm9/14/19BeamE.out` | beam `E` |
| `ddm9/14/19BeamG.out` | beam `G` |

This matches the 14 sensitivity tags (`1`–`14`) in the executed Tcl script.

### 7.3 `node.out` endpoint samples

First gravity row:

```text
1 -6.33680679028313e-21 4.168665117005191e-21 ...
```

Last transient row:

```text
28.0000000000016 -0.001725947869675975 0.01202033804073685 ...
```

These are numeric, finite, and consistent with the expected time span. **[VERIFIED]**

---

## 8. Comparison with official documentation and figures

Official page: <https://opensees.berkeley.edu/wiki/index.php/Example_4:_3-D_RC_frame_subjected_to_earthquake_base_excitation>

The page describes:

1. **Figure 1** — the 3-D one-bay three-story RC frame and input ground motion.
2. **Figure 2** — moment–curvature hysteresis at Section 1.
3. **Figures 3–4** — validation of DDM results against forward finite-difference (FFD) analysis for normalized sensitivity of first-story drift in the x-direction to core concrete strength `fc`.

Comparison status:

- **[VERIFIED]** The executed model type, bidirectional 1978 Tabas excitation, node set, DDM sensitivities, record length, and analysis duration follow the supplied Example 4 source files described by the wiki.
- **[VERIFIED]** The official figures were downloaded to `C:\Users\PC\AppData\Local\Temp\opencode\official_fig1.png` … `official_fig4.png` for reference only. No project file was changed by this.
- **[LIMITATION]** This environment cannot visually inspect image contents, so no pixel-level or curve-by-curve claim is made against Figures 2–4.
- **[VERIFIED]** `Example4_cmp.m` requires `node.out`, `node1.out`…`node4.out`, `nodeE1.out`…`nodeE4.out`, `ddmCore9epsco.out`, `ddmCore14epsco.out`, and `ddmSteel9E.out`. The DDM-side files are present. The FFD-side `node*.out` / `nodeE*.out` files are **not** present because `Example4_Frame3D_FFD.tcl` and `Example4_Frame3D_FFDE.tcl` were not run in Stage 1. Therefore the official DDM-vs-FFD validation plots cannot be reproduced yet.
- **[VERIFIED]** The wiki-recommended main script remains unavailable; this is a source-archive defect, not a local extraction error.

---

## 9. Unresolved issues and caveats

1. **Main script name:** `Example4_Frame3D.tcl` is missing from both local and official archives. The supplied DDM variant was used with user approval.
2. **Units label:** the source header says `kips, in, sec`, while numeric values use `g = 9.8` and SI-like dimensions. This inconsistency was preserved, not corrected.
3. **Compatibility edits:** three modern-OpenSees syntax fixes were necessary. They are syntax-only and documented above.
4. **FFD verification not run:** DDM outputs are complete, but the finite-difference cross-check and MATLAB figures remain outside Stage 1.
5. **Console wrapper noise:** the PowerShell `NativeCommandError` block at the top of the log is caused by `2>&1` redirection from the native executable; OpenSees itself reported no warning/error and exited successfully.
6. **Figure inspection:** no visual comparison with official PNG figures is claimed because the available file reader cannot decode image content in this session.

---

## 10. Progression decision

The user's STOP condition was:

> STOP if the original analysis does not complete or if required output files are missing. Do not begin IFC conversion or web development yet.

**Decision:** The condition is resolved. The DDM analysis completed, the exit code is 0, and all 43 expected recorder files are present and numerically valid. Stage 1 is closed.

No IFC conversion, OpenBIMtoFEM execution, or web development was performed during Stage 1.
