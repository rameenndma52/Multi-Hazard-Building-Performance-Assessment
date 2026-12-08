# Start the FastAPI backend with the isolated pyoccenv interpreter.
$ErrorActionPreference = "Stop"
$py = Join-Path $PSScriptRoot "..\..\_tools\Miniconda\envs\pyoccenv\python.exe"
if (-not (Test-Path -LiteralPath $py)) {
    throw "Python environment not found: $py"
}
Set-Location -LiteralPath $PSScriptRoot
& $py -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
