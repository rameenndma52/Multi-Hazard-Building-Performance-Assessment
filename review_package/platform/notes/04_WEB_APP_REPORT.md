# 04_WEB_APP_REPORT.md

## Scope and compliance

This stage delivers a local, offline-capable BIM-integrated earthquake simulation web application in `04_WEB_APP/`. The implementation is real end-to-end: IFC upload/validation, IFC metadata extraction, a That Open Engine + Three.js 3D viewer, FastAPI backend, real OpenSees execution, and JSON/CSV result artifacts. No fake simulation, no hardcoded response curves, and no mock result payloads are used.

**Important provenance and limitation statement:**

- **Example 4 benchmark** is the validated 3D RC frame DDM model from Stage 1. It is executed unchanged through bundled OpenSees.exe. Its results are **not** generated from the uploaded IFC and are **not** comparable with the IFC-derived workflow.
- **IFC-derived reference workflow** is enabled only for the byte-identical verified reference IFC (`StructuralModel.ifc`, SHA-256 `4f36b0b28dbada681567eb7107616c2e259236028fc746a5ce6c851031d63fb7`). It uses the verified Stage 3 workflow and produces **diagnostic, non-authoritative** results. It must not be used for design, acceptance, or authoritative seismic assessment.
- **Element-level result colouring is disabled** for both workflows because verified element-level IFC-to-result mapping is not available. Selection highlighting by GlobalId is enabled; result colouring is not fabricated.
- The viewer shows **Original IFC** and **Analytical schematic** as separate modes, never simultaneously.

## Installation and run commands

### Backend (Windows, Python 3.8)

```powershell
cd "C:\Rameen\Multi-Hazard Building Performance Assessment\04_WEB_APP\backend"
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Pinned backend dependencies (`backend/requirements.txt`): FastAPI 0.115.6, Starlette 0.41.3, uvicorn 0.32.1, python-multipart 0.0.12, pydantic 2.10.4, ifcopenshell 0.7.0.230218, numpy 1.24.4, openseespy 3.5.1.9, scipy 1.10.1.

### Frontend build

PowerShell script execution is blocked on this machine; use `npm.cmd`.

```powershell
cd "C:\Rameen\Multi-Hazard Building Performance Assessment\04_WEB_APP\frontend"
& "C:\Program Files\nodejs\npm.cmd" install
& "C:\Program Files\nodejs\npm.cmd" run build
```

The built frontend is served by FastAPI from `04_WEB_APP/frontend/dist`. Vite dev mode is available with `npm.cmd run dev` and proxies `/api` to `127.0.0.1:8000`.

## Project structure

```text
04_WEB_APP/
  backend/
    app/
      config.py                 # Paths, registries, verified IFC hash, analytical geometry
      conversion.py             # IFC-to-analysis conversion gate (verified reference only)
      ifc_extractor.py          # IFC metadata extraction (separate from conversion/solver)
      jobs.py                   # Job lifecycle, background worker, artifact/results access
      main.py                   # FastAPI routes
      results.py                # Benchmark/IFC result parsing and downsampling
      schemas.py                # Pydantic request/response schemas
      storage.py                # Safe upload staging/storage and model records
      solvers/
        benchmark_solver.py     # Controlled OpenSees.exe benchmark subprocess
        ifc_solver.py           # Controlled OpenSeesPy IFC-derived subprocess
    requirements.txt
    run_backend.ps1
  frontend/
    index.html
    package.json
    tsconfig.json
    vite.config.ts
    public/wasm/                 # Local web-ifc wasm files (no CDN)
    src/
      api.ts                    # Typed backend client
      app.ts                    # App orchestration, polling, actions
      charts.ts                 # SVG chart rendering
      main.ts                   # Entry point
      state.ts                  # Store/state
      styles.css                # Dashboard styling
      types.ts                  # Shared API types
      panels/
        ModelPanel.ts
        PropertiesPanel.ts
        SimulationPanel.ts
        ResultsPanel.ts
      ui/
        dom.ts
        format.ts
      viewer/
        Viewer.ts               # That Open Engine/Three.js IFC + analytical schematic
    dist/                       # Production build served by backend
  runs/
    uploads/                    # Stored IFC uploads and extracted metadata
    jobs/                       # Per-job isolated run directories and artifacts
    outputs/                    # Reserved output area
```

## Backend API endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Backend health, capability checks, package versions, counts |
| GET | `/api/analysis-models` | Registered analysis models (benchmark + IFC-derived reference) |
| GET | `/api/ground-motions` | Registered ground motions; disabled entries include reasons |
| POST | `/api/ifc/upload` | Upload IFC with extension/MIME/size/signature validation |
| POST | `/api/ifc/sample` | Register bundled verified sample IFC |
| GET | `/api/ifc/models` | List uploaded/registered IFC models |
| GET | `/api/ifc/models/{model_id}` | IFC model detail and metadata |
| GET | `/api/ifc/models/{model_id}/elements` | Paginated IFC element index |
| GET | `/api/ifc/models/{model_id}/elements/{global_id}` | Element detail/properties by GlobalId |
| GET | `/api/ifc/models/{model_id}/file` | Original IFC file for viewer |
| POST | `/api/jobs` | Submit simulation job (validated model + enabled ground motion) |
| GET | `/api/jobs` | Recent jobs |
| GET | `/api/jobs/{job_id}` | Job status/details |
| GET | `/api/jobs/{job_id}/results` | Parsed results payload (JSON) |
| GET | `/api/jobs/{job_id}/results/csv` | Results CSV download |
| GET | `/api/jobs/{job_id}/artifacts` | Artifact listing |
| GET | `/api/jobs/{job_id}/artifacts/{name}` | Download artifact |
| GET | `/api/jobs/{job_id}/logs/{kind}` | Job/solver/traceback log |

## Execution and safety details

- **Upload safety**: IFC-only extension/content checks, size limit, IFC header/signature validation, staged upload then controlled storage under `runs/uploads/<model_id>/`.
- **IFC extraction**: Separate `ifc_extractor.py` service. Extracts schema, project/site/building/storeys, units, element counts/types, materials, property sets/quantities, GlobalIds/express IDs, and missing-data warnings. No solver logic in extraction.
- **Conversion gate**: `conversion.py` only enables IFC-derived analysis for the verified reference IFC SHA-256. Unverified IFCs receive a structured unavailable status; the app does not claim arbitrary IFC-to-FEM conversion.
- **Controlled execution**: Benchmark runs `OpenSees.exe` via subprocess in an isolated per-job directory with fixed command arguments; no user Tcl/script execution. IFC-derived workflow runs the verified Python workflow in a controlled subprocess. Jobs are serialized by a single background worker.
- **Output isolation**: Each job writes under `runs/jobs/<job_id>/` with manifest/status, solver log, artifacts, and parsed results.
- **Result integrity**: `results.py` reads real solver output files (`node.out`, `web_results.json`, recorder CSVs, etc.). Chart data is downsampled for display (<=1200 points) but full CSV/artifacts remain downloadable.
- **Viewer integrity**: Original IFC and analytical schematic are mutually exclusive modes. Element selection uses `FragmentsManager.raycast` + `getGuidsByLocalIds` and backend element detail by GlobalId. No result-to-element colouring is applied because mapping is unverified.

## Test results

### Automated/backend checks

| Check | Result | Evidence |
|---|---:|---|
| Frontend TypeScript + Vite build | PASS | `npm.cmd run build` exit 0; `04_WEB_APP/frontend/dist/index.html`, hashed JS/CSS, worker `.mjs`, `web-ifc.wasm`, `web-ifc-mt.wasm` present |
| Backend health/API | PASS | `/api/health`, `/api/analysis-models`, `/api/ground-motions`, `/api/ifc/models`, `/api/jobs` returned 200 |
| Verified sample registration | PASS | Model `ifc_5625fea1357d`, IFC4, 1,194 elements, 5 storeys, 9 materials, conversion available |
| Benchmark job (prior API validation) | PASS | `job_20261201_102049_6aa59904` completed; `node.out` byte-identical to Stage 1 benchmark; max displacement 4.245448 mm, peak drift 0.000534265 / 0.053426%, derived peak acceleration 523.93484 mm/s², base reactions unavailable |
| IFC-derived job (prior API validation) | PASS | `job_20261201_102146_1cbad152` completed in 294.359 s; 17 artifacts; results loaded after `web_results.json` fallback fix |
| Invalid model/ground-motion handling | PASS | API returns structured errors for disabled/unavailable combinations (validated during endpoint checks) |

### End-to-end browser CDP test

Automated Chrome DevTools Protocol test: `C:\Users\PC\AppData\Local\Temp\ndma_cdp_test.mjs`  
Report: `C:\Users\PC\AppData\Local\Temp\ndma_cdp_report.json`  
Screenshots: `ndma_cdp_after_sample.png`, `ndma_cdp_benchmark_results.png`, `ndma_cdp_analytical_benchmark.png`, `ndma_cdp_ifc_results.png` in `%TEMP%`.

| Browser check | Result | Evidence |
|---|---:|---|
| App loads, backend online, viewer ready | PASS | Title `Seismic Performance Studio · NDMA`; `Backend online`; `Viewer ready`; canvas present |
| Load verified sample IFC | PASS | `Verified sample` loaded `StructuralModel.ifc`; viewer status `IFC loaded`; 1,194 elements / 5 storeys / 9 materials / 1,194 indexed |
| IFC metadata and warnings | PASS | Conversion banner shows verified IFC-derived workflow available; 1 warning; 6 missing-data items reported |
| Element selection/properties | PASS | Selected `Basic Wall:StructuralMasonry4_50:313937` / `0cneyOu3fFBv9VTmum2iWA`; 3 property sets, 9 property rows |
| Benchmark run through UI | PASS | Job `job_20261201_105655_0f4a4276` completed; metrics show max displacement, peak drift, derived acceleration, base reaction unavailable |
| Charts/assumptions/artifacts/logs | PASS | 3 benchmark charts with 9 paths; assumptions/missing/limitations/use-restriction cards present; 53 artifacts listed; CSV link present; solver log loaded |
| Analytical view | PASS | Analytical mode active; schematic badge/hint displayed; canvas present; no result colouring |
| IFC-derived completed run in UI | PASS | Opened `job_20261201_102146_1cbad152`; non-authoritative metrics, material-group-level mapping, convergence, 4 IFC charts with 10 paths |
| Console/network fatal errors | PASS | No failed requests; no error toast; no viewer failure text. One earlier uncaught Fragments worker error (`Model not found: IFC · StructuralModel.ifc`) was reproduced, fixed by preserving Fragments modelId and calling `useCamera`, and is absent in the final CDP run. Remaining WebGL warnings are headless SwiftShader rendering noise. |

## Key fixes applied during Stage 4 verification

- **Viewer initialization order**: `SimpleCamera` creates controls on attachment and requires a renderer DOM element. `Viewer.ts` now assigns `SimpleRenderer` to the world before creating `SimpleCamera`.
- **Fragments model identity**: Renaming `model.object.name` to a display label broke worker lookups (`Model not found`). The loader-supplied modelId is preserved; display name is stored in `userData.displayName`; `model.useCamera(...)` is called after load.
- **IFC results availability**: `web_results.json` copied into `outputs/` and `jobs.py` gained a safe run-root fallback under `RUNS_DIR`.
- **TypeScript build fixes**: Added `id` to DOM element props, fixed state update typing, converted Fragment localId `Set` to array for highlight.

## Limitations and non-claims

- **Not an authoritative seismic assessment**. The IFC-derived workflow is diagnostic/experimental and depends on assumptions documented in Stage 3.
- **No arbitrary IFC-to-FEM conversion**. Only the verified reference IFC hash enables the IFC-derived workflow.
- **No element-level result mapping/colouring**. Benchmark has no IFC mapping; IFC-derived mapping is material-group-level and `element_level_verified=false`.
- **No fabricated missing data**. Base reactions are unavailable for Example 4 because the Tcl has no reaction recorder. Missing IFC engineering data is reported, not invented.
- **IFC-derived performance**: The verified 22,079-node diagnostic run takes several minutes; the UI polls and exposes logs/artifacts.
- **Full 300-mode OpenBIMtoFEM modal extraction** remains incomplete from Stage 2 and is outside this web-scope claim.
- **Headless browser warnings**: SwiftShader/WebGL ReadPixels and blit warnings were observed in headless Chrome; they did not cause UI failure in the final test.

## Pass checklist evidence (11 items)

| # | Checklist item | Status | Evidence |
|---:|---|---:|---|
| 1 | Frontend uses Vite + TypeScript + That Open Engine + Three.js; professional dashboard | PASS | `frontend/package.json`, `frontend/src/viewer/Viewer.ts`, `frontend/src/app.ts`, built `dist/` |
| 2 | Backend uses FastAPI + OpenSeesPy; separate IFC-to-FEM module; JSON/CSV results | PASS | `backend/app/main.py`, `backend/app/solvers/*`, `backend/app/conversion.py`, `/results` and `/results/csv` endpoints |
| 3 | No fake simulation/hardcoded/mock results | PASS | Real OpenSees.exe/OpenSeesPy runs; job artifacts and solver logs; benchmark byte-identical `node.out`; CDP ran real jobs |
| 4 | IFC upload, 3D viewer, element selection, IFC properties/GlobalIds, analysis/ground-motion selection, units/dt/scale display, missing-data display, Run Simulation, job status/errors, results | PASS | Model/Properties/Simulation/Results panels; CDP checks for sample load, element hero GlobalId, benchmark run, assumptions/missing cards |
| 5 | Backend validates/stores uploads safely, extracts IFC metadata separately, runs OpenSees in controlled worker process, isolates outputs per run, never executes arbitrary user scripts | PASS | `storage.py`, `ifc_extractor.py`, `jobs.py`, `benchmark_solver.py`, `ifc_solver.py`; fixed command/subprocess design |
| 6 | Results report required metrics/status/inputs/assumptions/missing data | PASS | Results payload includes displacement, drift, derived acceleration, base reaction availability/status, provenance, assumptions, missing data, limitations, artifacts |
| 7 | Viewer distinguishes original IFC from analytical model; highlights element results only when mapping verified; never fabricates stress/damage colours | PASS | Original/Analytical toggle; analytical schematic only; selection highlight only; mapping note states element colouring disabled |
| 8 | Modules separated: upload, IFC extraction, IFC-to-FEM conversion, OpenSees analysis, results processing, 3D viewer, results dashboard | PASS | Directory/module structure listed above |
| 9 | Does not claim Example 4 came from uploaded IFC | PASS | Analysis model/provenance strings, UI badges, report text, and benchmark result payload all state independence |
| 10 | `04_WEB_APP_REPORT.md` created with required content | PASS | This file |
| 11 | Components tested incrementally; activity log updated; evidence recorded | PASS | Build/API/CDP evidence above; `00_ACTIVITY_LOG.md` updated with Stage 4 entry |
