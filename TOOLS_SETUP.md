# Tools / Environment Setup (for regenerating `_tools`)

This file documents how to recreate the local toolchain that was **not** pushed to GitHub.

## What is on GitHub vs local-only

**On GitHub (this repo):** project source, reports, results, scripts, web app code, IFC/workflow files, and environment reference files (`requirements-pyoccenv-full.txt`, `conda-pyoccenv-packages.txt`, `04_WEB_APP/backend/requirements.txt`).

**Local-only (not on GitHub):**
- `_tools/Miniconda/` (~9.9 GB) — local Miniconda + conda envs. Excluded because it is very large and contains binaries >100 MB.
- `04_WEB_APP/frontend/node_modules/` — npm dependencies (reproducible).
- `__pycache__/` — Python cache (reproducible).

If `_tools/` is deleted, the project code is still safe. You only need to recreate it to run the project again.

## What the project needs

- **Windows** (project was set up/tested on Windows)
- **Miniconda/Anaconda** (Python distribution)
- **Conda env:** `pyoccenv` (Python 3.8.20, win-64)
- **Node.js + npm** (for `04_WEB_APP/frontend`)

The app launcher is `start.bat` (repo root). It expects:
- `_tools\Miniconda\envs\pyoccenv\python.exe`
- backend deps from `04_WEB_APP\backend\requirements.txt`
- frontend deps from `04_WEB_APP\frontend\package.json` (`npm install`)

## Recreate the environment

### 1) Install Miniconda
Install Miniconda to:
`<repo>\_tools\Miniconda`

(Or install elsewhere and update paths in `start.bat`.)

### 2) Create the Python env (pyoccenv)

Recommended (matches original):
```bat
_tools\Miniconda\Scripts\conda.exe create -n pyoccenv python=3.8 -y
_tools\Miniconda\Scripts\conda.exe activate pyoccenv
```

Install core conda packages (used by this project/workflow):
```bat
conda install -n pyoccenv -c conda-forge python=3.8 ifcopenshell pythonocc-core gmsh numpy scipy matplotlib -y
```

Then install the exact pip packages (captured from the working env):
```bat
_tools\Miniconda\envs\pyoccenv\python.exe -m pip install -r requirements-pyoccenv-full.txt
```

Notes:
- `requirements-pyoccenv-full.txt` is a full `pip freeze` from the working `pyoccenv` (includes direct + transitive packages; some were conda-installed/local builds).
- `conda-pyoccenv-packages.txt` is the full conda package export (`conda list --export`) from the working env.
- Minimal backend runtime deps are also listed in `04_WEB_APP/backend/requirements.txt`.

### 3) Install frontend deps
```bat
cd 04_WEB_APP\frontend
npm install
```

### 4) Run
From repo root:
```bat
start.bat
```
- Backend: http://127.0.0.1:8000 (FastAPI/uvicorn)
- Frontend: http://127.0.0.1:5173 (Vite)

## Key packages (from working env)
- Python 3.8.20
- ifcopenshell 0.7.0a10
- openseespy 3.3.0.1.1 / opensees 0.0.45 / openseespywin 3.3.0.1
- gmsh 4.15.2
- pythonocc-core 7.7.2 (conda)
- fastapi 0.115.6 / uvicorn 0.32.1 / pydantic 2.10.4
- numpy / scipy / matplotlib / gmsh2opensees (git) / sees / xara / meshio / pyvista stack

For the exact, complete list use the exported files in this repo root:
- `requirements-pyoccenv-full.txt` (pip freeze)
- `conda-pyoccenv-packages.txt` (conda list --export)
