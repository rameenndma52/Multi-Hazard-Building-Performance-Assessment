@echo off
setlocal EnableExtensions
title NDMA Building Assessment - Portal Launcher

rem ---------------------------------------------------------------------------
rem One-click launcher for the NDMA BIM earthquake portal.
rem   Backend : FastAPI + uvicorn on http://127.0.0.1:8000
rem   Frontend: Vite dev server on http://127.0.0.1:5173
rem The launcher waits until both are ready, then opens the portal in the
rem default browser so the dashboard loads fully (sample model, health, jobs).
rem ---------------------------------------------------------------------------

set "ROOT=%~dp0"
set "BACKEND_DIR=%ROOT%04_WEB_APP\backend"
set "FRONTEND_DIR=%ROOT%04_WEB_APP\frontend"
set "PY=%ROOT%_tools\Miniconda\envs\pyoccenv\python.exe"
set "PORTAL_URL=http://127.0.0.1:5173/"
set "BACKEND_HEALTH=http://127.0.0.1:8000/api/health"

echo.
echo ============================================================
echo   NDMA Multi-Hazard Building Performance Assessment
echo ============================================================
echo.

rem --- Prerequisite checks ---------------------------------------------------
if not exist "%PY%" (
    echo [ERROR] Python environment not found:
    echo         %PY%
    echo         Restore _tools\Miniconda\envs\pyoccenv and try again.
    goto :fail
)

where npm.cmd >nul 2>&1
if errorlevel 1 (
    echo [ERROR] npm was not found on PATH. Install Node.js and try again.
    goto :fail
)

if not exist "%BACKEND_DIR%\app\main.py" (
    echo [ERROR] Backend sources not found in:
    echo         %BACKEND_DIR%
    goto :fail
)

if not exist "%FRONTEND_DIR%\package.json" (
    echo [ERROR] Frontend sources not found in:
    echo         %FRONTEND_DIR%
    goto :fail
)

rem --- Install dependencies only when they are missing ----------------------
"%PY%" -c "import fastapi, uvicorn" >nul 2>&1
if errorlevel 1 (
    echo [SETUP] Installing backend Python requirements...
    "%PY%" -m pip install -r "%BACKEND_DIR%\requirements.txt"
    if errorlevel 1 (
        echo [ERROR] Backend dependency installation failed.
        goto :fail
    )
)

if not exist "%FRONTEND_DIR%\node_modules" (
    echo [SETUP] Installing frontend npm packages...
    pushd "%FRONTEND_DIR%"
    call npm.cmd install
    if errorlevel 1 (
        popd
        echo [ERROR] Frontend dependency installation failed.
        goto :fail
    )
    popd
)

rem --- Start backend ---------------------------------------------------------
curl.exe -fsS --max-time 2 -o NUL "%BACKEND_HEALTH%" >nul 2>&1
if not errorlevel 1 (
    echo [SKIP]  Backend already responding on port 8000.
) else (
    echo [START] Backend  -^> http://127.0.0.1:8000
    rem Relative Python path keeps the command free of spaces; /D sets the cwd.
    start "NDMA Backend (FastAPI)" /D "%BACKEND_DIR%" cmd /k "..\..\_tools\Miniconda\envs\pyoccenv\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload"
)

rem --- Start frontend --------------------------------------------------------
curl.exe -fsS --max-time 2 -o NUL "%PORTAL_URL%" >nul 2>&1
if not errorlevel 1 (
    echo [SKIP]  Frontend already responding on port 5173.
) else (
    echo [START] Frontend -^> %PORTAL_URL%
    start "NDMA Frontend (Vite)" /D "%FRONTEND_DIR%" cmd /k "npm.cmd run dev"
)

rem --- Wait for backend ------------------------------------------------------
echo [WAIT]  Waiting for backend to become healthy...
set "TRIES=0"
:wait_backend
curl.exe -fsS --max-time 2 -o NUL "%BACKEND_HEALTH%" >nul 2>&1
if not errorlevel 1 goto backend_ready
set /a TRIES+=1
if %TRIES% GEQ 120 goto backend_timeout
ping -n 2 127.0.0.1 >nul
goto wait_backend

:backend_timeout
echo.
echo [ERROR] Backend did not become healthy within 120 seconds.
echo         Check the "NDMA Backend (FastAPI)" window for details.
goto :fail

:backend_ready
echo [OK]    Backend is healthy.

rem --- Wait for frontend -----------------------------------------------------
echo [WAIT]  Waiting for frontend to become available...
set "TRIES=0"
:wait_frontend
curl.exe -fsS --max-time 2 -o NUL "%PORTAL_URL%" >nul 2>&1
if not errorlevel 1 goto frontend_ready
set /a TRIES+=1
if %TRIES% GEQ 90 goto frontend_timeout
ping -n 2 127.0.0.1 >nul
goto wait_frontend

:frontend_timeout
echo.
echo [ERROR] Frontend did not start within 90 seconds.
echo         Check the "NDMA Frontend (Vite)" window for details.
goto :fail

:frontend_ready
echo [OK]    Frontend is available.

rem --- Open the portal -------------------------------------------------------
echo.
echo [OPEN]  %PORTAL_URL%
start "" "%PORTAL_URL%"
echo.
echo Portal is running. Close the two server windows to stop it.
echo This launcher window can be closed.
ping -n 6 127.0.0.1 >nul
exit /b 0

:fail
echo.
echo Startup failed.
pause
exit /b 1
