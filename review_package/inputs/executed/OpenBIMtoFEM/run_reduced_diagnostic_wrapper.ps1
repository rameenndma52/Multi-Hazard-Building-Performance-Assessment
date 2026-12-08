$ErrorActionPreference = "Continue"

$base = "C:\Rameen\Multi-Hazard Building Performance Assessment\02_RESULTS\OpenBIMtoFEM"
$py = "C:\Rameen\Multi-Hazard Building Performance Assessment\_tools\Miniconda\envs\pyoccenv\python.exe"
$driver = Join-Path $base "run_openbimtofem_headless.py"
$log = Join-Path $base "logs\openbimtofem_reduced_modes_5_run5.log"
$errLog = Join-Path $base "logs\openbimtofem_reduced_modes_5_run5.stderr.log"
$report = Join-Path $base "ReportFinal.txt"
$report5 = Join-Path $base "ReportFinal_reduced5.txt"

$env:OPENBIMTOFEM_NMODES = "5"

try {
    $proc = Start-Process -FilePath $py -ArgumentList @("-u", ('"' + $driver + '"')) -WorkingDirectory $base -NoNewWindow -Wait -PassThru -RedirectStandardOutput $log -RedirectStandardError $errLog
    $exitCode = $proc.ExitCode

    "EXIT_CODE=$exitCode" | Out-File -FilePath $log -Append -Encoding utf8

    if ((Test-Path -LiteralPath $errLog) -and ((Get-Item -LiteralPath $errLog).Length -gt 0)) {
        "STDERR_START" | Out-File -FilePath $log -Append -Encoding utf8
        Get-Content -LiteralPath $errLog | Out-File -FilePath $log -Append -Encoding utf8
        "STDERR_END" | Out-File -FilePath $log -Append -Encoding utf8
    }

    if (Test-Path -LiteralPath $report) {
        Copy-Item -LiteralPath $report -Destination $report5 -Force
        "REPORT_FINAL_COPIED=ReportFinal_reduced5.txt" | Out-File -FilePath $log -Append -Encoding utf8
    }
}
finally {
    Remove-Item Env:OPENBIMTOFEM_NMODES -ErrorAction SilentlyContinue
}

exit $exitCode
